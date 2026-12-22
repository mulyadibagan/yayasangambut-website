import test from 'node:test';
import assert from 'node:assert/strict';
import {integrateFinance} from '../src/finance-integration.mjs';
import {reviewReports} from '../src/finance-pjum-review.mjs';
import {coachingCorrection,coachingId} from '../src/advances.mjs';
import {receiptReviewKey} from '../src/pjum-evidence.mjs';
const file='1MOxrm9HXCgLdtGgxo7kdh9rjiTrUcZTY';
test('combined GL withdrawals: reference shares only, fail closed if evidence changes',()=>{
 const records=[{type:'UM',id:'UM-2025-016B',project:'FCP',title:'Mangrove Site Identification',amount:34300000,status:'Dicairkan'},
 {type:'UM',id:'UM-2025-A',documentNumber:'01/YG_Gen/04/25',project:'YG',title:'Servis Acer',amount:3108000,status:'Dicairkan'},
 {type:'PJUM',parentUmId:'UM-2025-A',id:'PJUM-A',project:'YG',amount:3108000,status:'Dilaporkan via Drive',documentUrl:'https://docs.google.com/spreadsheets/d/14kxpQbJMdJYDKUQeif2dQz-nJGIhRfgX/edit'}];
 const rows=[{id:'2025:88',date:'2025-09-11',project:'SPM 2025',debit:5561000000,credit:0,glReference:{file,label:'98 SPM/FCP'}},
 {id:'2025:31',project:'Kolibri',date:'2025-04-11',debit:8810800000,credit:0,glReference:{file,label:'41 Kolibri'}}];
 const run=()=>integrateFinance(records,[],{rows});
 const register=run();
 assert.equal(register.totals.cashOut,14371800000);
 const cash=Object.fromEntries(register.projects.map(p=>[p.id,p.cashOut]));
 assert.deepEqual(cash,{YG:310800000,Kolibri:8500000000,FCP:3430000000,SPM25:2131000000});
 assert.equal(run().totals.cashOut,14371800000);
 assert.equal(register.totals.outstanding,0);
 const review=reviewReports({register,entries:[],documents:new Map()});
 assert.equal(review.length,2);
 assert.ok(review.every(r=>r.auditSheet&&!r.line&&r.auditUrl.includes(file)));
 rows[0].debit++;rows[1].glReference.file='other';
 assert.equal(run().totals.pjumApproved,0);
});
test('correction restricted to original reporter, open version and exact receipt',()=>{
 const items=Array.from({length:22},(_,i)=>({subtotal:i===0?21293700:0}));
 items[17]={receipt_no:'18',subtotal:85000,date:'2026-12-01',description:'Ngopi di RM. Bukit Indah'};
 const report={total:21378700,items,receipt_reviews:[{index:17,status:'needs_fix',note:'Makan dan minum di RM Bukit Indah',key:receiptReviewKey(items[17])}]};
 const row={id:coachingId,creator:'a',status:'pjum_submitted',total:46350000,actual:report.total,payload:'{"project_id":"APRIL"}',report:JSON.stringify(report)};
 assert.equal(coachingCorrection(row,{id:'b'}),undefined);
 const fix=coachingCorrection(row,{id:'a'});
 assert.equal(fix.report.items[17].description,report.receipt_reviews[0].note);
 assert.equal(coachingCorrection({...row,report:JSON.stringify(fix.report)},{id:'a'}),undefined);
});
for(const [id,fund,paid,refund,amount,back] of [[coachingId,'APRIL',143,157,2137870000,2497130000],['3a225c65-206f-4082-9f85-0c5c73798c89','YG',144,158,2922041300,12138000]]){
 test(fund+' reuses existing payment and refund once after closure',()=>{
  const report={id:'PJUM-WORKFLOW-'+id,date:'2026-12-20',url:'/finance/advances?id='+id,approved:true,amount,workflowStatus:'closed'};
  const request={id:'UM-WORKFLOW-'+id,paid:true,number:'UM',amount:amount+back,approved:amount,refund:back,reports:[report]};
  const register={projects:[{id:fund,requests:[request]}]};
  const a='117 · Uang muka kegiatan',b='1102 · Bank';
  const entries=[{bankId:'2026:'+paid,amount:request.amount,date:'2026-11-25',debit:a,credit:b},{bankId:'2026:'+refund,amount:back,date:'2026-12-20',debit:b,credit:a}].map(x=>({...x,source:'JV-'+x.bankId,posted:true,project:fund,requestId:request.id}));
  const documents=new Map(entries.map(e=>[e,new Set(['proof'])]));
  const run=()=>reviewReports({register,entries,documents})[0]?.line;
  const line=run();
  assert.equal(line?.amount,amount);assert.equal(line.credit,a);assert.equal(line.debit,'5201 · Beban kegiatan program');
  report.workflowStatus='pjum_submitted';assert.equal(run(),undefined);
  report.workflowStatus='closed';entries[1].amount++;assert.equal(run(),undefined);
  entries[1].amount--;entries.push({...line,posted:true});assert.equal(run(),undefined);
 });
}
import {linkAcerComponent} from '../src/finance-integration.mjs';
import {pjumRegister} from '../public/pjum-register.js';
test('Drive Acer component is shown once without closing the combined UM',()=>{
 const fileId='14kxpQbJMdJYDKUQeif2dQz-nJGIhRfgX';
 const driveReport={id:'acer',project:'YG',fileId,number:'01/YG_Gen/04/25',amount:3108000,url:'https://docs.google.com/spreadsheets/d/'+fileId+'/edit'};
 const u={id:'combined',amount:8810800000,paid:true,reports:[],emailEvidence:{covered:85000000,remaining:0,driveReport}};
 const data={auditedAcer:true,projects:[{id:'Kolibri',requests:[u]}]};
 linkAcerComponent(data);linkAcerComponent(data);
 assert.equal(pjumRegister([],data).length,1);
 assert.equal(pjumRegister([],data)[0].group,'done');
 assert.equal(u.reports.length,0);
 const next={...data,acerReference:null};
 u.emailEvidence.covered--;
 linkAcerComponent(next);
 assert.equal(pjumRegister([],next)[0].group,'review');
});
