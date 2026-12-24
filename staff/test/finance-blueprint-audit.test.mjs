import test from 'node:test';
import assert from 'node:assert/strict';
import {projectRegister} from '../src/project-register.mjs';
import {activitySummary} from '../src/project-activity.mjs';
import {activityCSV,cashCSV,cashControl} from '../finance-ui/cash-control.js';
import {availableCash} from '../scripts/finance-available-cash.mjs';
import {accountLedger} from '../src/finance-journal.mjs';
import {businessBank} from '../src/business-bank.mjs';
import {overlayProjects,businessDelta} from '../src/pku-ledger.mjs';

const date='2026-12-22';
const keys=['APRIL','PENABULU','SPMCLS','ARC3','PPCF','SPM25','BPDPKS','AK_CORE_2025','CORE26','RESTO','MAEARTH'];
function fixture(){
 const projects=keys.map(key=>({key,incoming:0,outgoing:0,balance:0}));
 return projectRegister({closing:{asOf:date,entries:[],projects}});
}
function input(project){
 const wf={id:'req',legacy_id:'parent',payload:{project_id:project.key,allocations:[{code:'A',amount:40}]}};
 const items=[{id:'req',kind:'UM',amount:40},{id:'bill',kind:'KPB',amount:3}];
 return {project,activities:[{code:'A',name:'Test',budget:100}],records:[],workflows:[wf],
  queue:{review:{items},director:{items:[...items]},ready:{items:[]}},requests:[],
  claimIds:new Set(['bill']),splitPaid:[]};
}
for(const project of fixture().projects)test(project.key+' — one UM across review, payment and PJUM, independent of KPB',()=>{
 const args=input(project),orig=structuredClone(project);
 const draft=()=>({...activitySummary(args),asOf:date});
 const pending=draft();
 assert.deepEqual([pending.pending,pending.claims,pending.projected,pending.extra],[4000,300,-4300,4300]);
 const parent={id:'parent',paid:true,reports:[]};
 args.requests.push(parent);
 const paid={id:'req',project:project.key,amount:40};
 args.splitPaid.push(paid,{...paid});
 const reserved=draft();
 assert.deepEqual([reserved.pending,reserved.reserved,reserved.projected],[0,4000,-300]);
 const report={id:'report',amount:3700,submitted:true,approved:false};
 parent.reports.push(report,report);
 args.config={historical:{A:37}};
 const review=draft();
 assert.deepEqual([review.reserved,review.reported,review.review,review.historical],[0,3700,3700,false]);
 report.approved=true;
 const approved=draft();
 assert.deepEqual([approved.reported,approved.review,approved.claims,approved.projected],[3700,0,300,-300]);
 const csv=activityCSV(project,date,approved);
 assert.equal(csv,activityCSV(project,date,draft()));
 assert.match(csv,/"TOTAL";"";"100,00";"37,00";"0,00";"0,00";"0,00";"63,00"/);
 assert.deepEqual(project,orig);
});
test('independent PKU receipts with equal amounts stay separate from internal transfers and drafts',()=>{
 const r=fixture(),p=r.projects.find(x=>x.key==='PPCF');
 const entry={source:'one',pkuKey:'pk1',posted:true,cashKey:p.key,date,amount:125,debit:'Expense',credit:businessBank};
 const posted=[entry,{...entry,source:'two',pkuKey:'pk2'}];
 const items=[...posted,{...entry,source:'three',pkuKey:'pk3',posted:false},{...entry,source:'four',pkuKey:'pk4',internalTransfer:true,cashKey:'YG'}];
 const before=structuredClone(items);
 overlayProjects(r,items);overlayProjects(r,items);
 assert.equal(p.rows.length,2);
 assert.equal(p.balance,-250);
 assert.equal(businessDelta(items,p.key),p.balance);
 assert.equal(accountLedger(posted).find(a=>a.name===businessBank).credit,-p.balance);
 assert.ok(cashControl(p).ready);
 assert.equal(cashCSV(p,date).split('\r\n').length,3);
 const cash=availableCash({generalSaving:10,salaryReserve:5},r.projects.map(x=>({balance:x.balance/100})));
 assert.deepEqual([cash.generalAvailable,cash.projectAdvance,cash.totalCash],[7.5,2.5,12.5]);
 assert.deepEqual(items,before);
});
