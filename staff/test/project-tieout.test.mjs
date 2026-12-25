import test from 'node:test';
import assert from 'node:assert/strict';
import {activitySummary} from '../src/project-activity.mjs';
import {projectTieout,projectPostingWindow} from '../src/project-tieout.mjs';
const number='05/YG_SPMCLS/11/2026';
const request=(id,rid,amount,number)=>({id,amount,number,paid:true,reports:[{id:rid,number,submitted:true,approved:true,amount}]});
const input={project:{key:'SPMCLS',balance:0},requests:[request('UM-2026-BANK-001','PJUM-2026-EMAIL-021',327000000),request('UM05','PJUM05',8616000000,number)],
 activities:['1.1.3','2.1.1','2.1.2'].map(code=>({code,budget:80000000})),records:[],workflows:[],queue:{review:{items:[]},director:{items:[]},ready:{items:[]}},claimIds:new Set()};
test('SPMCLS: distribute existing reports once, preserve explicit mappings',()=>{
 const before=structuredClone(input);
 for(let i=0;i<2;i++){
  const d=activitySummary({...input,requests:[...input.requests,...input.requests]});
  assert.deepEqual(d.rows.map(r=>r.reported),[7716000000,900000000,327000000]);
  assert.equal(d.reported,8943000000);
 }
 assert.deepEqual(input,before);
 const d=activitySummary({...input,config:{reports:{PJUM05:{um:'UM05',parts:{'1.1.3':86160000}}}}});
 assert.equal(d.rows[1].reported,0);
});
test('unapproved or different project cannot inherit SPMCLS mapping',()=>{
 const copy=structuredClone(input);
 copy.requests[1].reports[0].approved=false;
 assert.equal(activitySummary(copy).review,8616000000);
 assert.equal(activitySummary({...input,project:{key:'CORE26',balance:0}}).rows.at(-1).code,'?');
});
test('direct expenses are a memo, advance and prepayment stay separate',()=>{
 const date='2026-12-21',project='SPMCLS';
 const line=(source,debit,amount)=>({source,debit,amount,credit:'1102 · Bank',date,project,posted:true});
 const lines=[line('a','117',8616000000),line('b','1141',327000000),line('c','5201',14293500000),
 line('JV-M-36ed9d20-e980-4f7a-b3e3-077d9dccfe1b','522',711500000),
 line('JV-M-2af1bdd6-cd43-4c35-ab74-1136d38a57c9','522',388500000),
 {...line('d','5201',100),posted:false},{...line('e','5201',200),project:'MAEARTH'}];
 const d={reported:23236500000,review:0};
 assert.deepEqual(projectTieout(lines,project,date,d),{advance:8616000000,prepaid:327000000,expense:15393500000,documents:23236500000,difference:7843000000,audit:1100000000});
 assert.equal(projectTieout(lines,project,date,{...d,unavailable:true}).difference,null);
});

import {directAudit,reportView,statement} from '../finance-ui/cash-control.js';
test('SPMCLS direct audit appears once in draft and final, no signoff with open advances',()=>{
 const key='SPMCLS',asOf='2026-12-21',audit=1100000000;
 const p={key,opening:0,incoming:0,outgoing:audit,balance:-audit,matched:true,rows:[{id:'x',date:asOf,amount:-audit}]};
 const totals={budget:1400000000,reported:0,pending:0,reserved:0,kpb:0,review:0};
 const d={key,asOf,balance:p.balance,...totals,rows:[{...totals,code:'2.1.3',name:'Audit'}],warnings:[],
  position:[0,0,0,0],tieout:{audit,advance:8616000000,prepaid:327000000},
  ledger:{bank:p.rows,accounts:[{name:'522 · Jasa',debit:audit,credit:0},{name:'1102 · Bank',debit:0,credit:audit}]}};
 const before=structuredClone(d);
 for(let i=0;i<2;i++){
  const draft=reportView('activity',p,asOf,d);
  assert.equal(draft.rows.at(-1).at(-1),'11000000,00');
  assert.equal(draft.rows[0][7],'3000000,00');
  assert.throws(()=>statement('donor',p,asOf,d),/saldo UM/);
 }
 assert.deepEqual(d,before);
 d.tieout.advance=0;
 assert.throws(()=>statement('donor',p,asOf,d),/dibayar di muka/);
 d.tieout.prepaid=0;
 assert.deepEqual(statement('donor',p,asOf,d).rows.at(-1).slice(-3),['11000000,00','11000000,00','3000000,00']);
 d.rows[0].reported=audit;
 assert.equal(directAudit(d),0);
});

test('posted PJUM after bank cutoff settles UM once without moving cash',()=>{
 const id='SPMCLS',date='2026-12-21',amount=8616000000;
 const um={project:id,date,posted:true,amount,source:'JV-M-1',debit:'117',credit:'1102'};
 const pj={...um,source:'JV-PJUM-1',date:'2026-12-22',debit:'5201',credit:'117'};
 const entries=[um,pj,{...pj,posted:false},{...pj,project:'other'},{...pj,credit:'1102'},
  {...pj,date:'2026-12-31'},{...pj,date:'2027-01-01'},{...um,date:pj.date}];
 for(let i=0;i<2;i++){
  const w=projectPostingWindow(entries,id,date,'2026-12-25');
  assert.equal(w.asOf,pj.date);
  assert.deepEqual(w.selected,[um,pj]);
  const result=projectTieout(w.selected,id,w.asOf,{reported:amount,review:0});
  assert.equal(result.advance,0);
  assert.equal(result.expense,amount);
  assert.equal(result.difference,0);
 }
 assert.equal(projectPostingWindow(entries,id,date,date).asOf,date);
});

import {retireSpmCards} from '../finance-ui/cash-control.js';
test('SPM archive cards superseded only for stale totals, reversible on switch',()=>{
 const cards=['Total budget proyek','Realisasi PJUM','Realisasi + klaim manajemen','UM belum dipertanggungjawabkan','Pengembalian sisa UM','Klaim/saving manajemen Mei–Agustus'].map(textContent=>({querySelector:()=>({textContent}),toggleAttribute(name,on){this.hidden=on}}));
 const root={querySelectorAll:()=>cards};
 retireSpmCards(root);retireSpmCards(root);
 assert.deepEqual(cards.map(c=>c.hidden),[false,true,true,true,false,false]);
 retireSpmCards(root,true);assert.ok(cards.every(c=>!c.hidden));
});
test('annual hosting only clears prepaid when posted after bank cutoff',()=>{
 const id='SPMCLS',amount=327000000;
 const original={date:'2026-02-01',project:id,amount,source:'JV-PJUM-H',debit:'1141',credit:'117',posted:true};
 const close={...original,date:'2026-12-31',source:'JV-ANNUAL-HOSTING-2026-2026',debit:'5201',credit:'1141',annualParent:original.source};
 const lines=[original,close,{...close,posted:false},{...close,credit:'1102'}];
 const run=day=>{const w=projectPostingWindow(lines,id,'2026-12-21',day);return projectTieout(w.selected,id,w.asOf,{reported:amount,review:0})};
 assert.equal(run('2026-12-25').prepaid,amount);
 assert.equal(run('2027-01-01').prepaid,0);
 assert.equal(run('2027-01-01').expense,amount);
});
