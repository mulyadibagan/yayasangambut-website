import test from 'node:test';
import assert from 'node:assert/strict';
import {cashControl,cashCSV} from '../finance-ui/cash-control.js';
const row=(id,amount)=>({id,amount:amount*100,date:'2026-12-21',description:'=SUM(1)',kind:'Mutasi'});
const p={key:'APRIL',opening:0,incoming:29518730000,outgoing:26356400000,balance:3162330000,matched:true,
 rows:[row('donor',270216000),row('refund',24971300),row('keluar',-263564000)]};
test('APRIL aggregate example, export is read only and escapes formulas',()=>{
 const before=structuredClone(p);
 assert.equal(cashControl(p).ready,true);
 assert.match(cashCSV(p,'2026-12-21'),/"'=SUM/);
 assert.deepEqual(p,before);
});
test('flag repeated references, missing amounts and unconfirmed allocation',()=>{
 for(const x of [{rows:[...p.rows,row('refund',0)]},{rows:[]},{funds:{review:true}},{matched:false},{balance:NaN},{balance:p.balance+1}]){
  assert.throws(()=>cashCSV({...p,...x},'2026-12-21'));
 }
});
test('independent transfers of equal amounts, internal transfers and closeout',()=>{
 const q={...p,incoming:200,outgoing:0,rows:[row('a',1),row('b',1)],internal:-10,closeout:190,balance:0};
 assert.equal(cashControl(q).ready,true);
});
import {activityCSV} from '../finance-ui/cash-control.js';
import {overlayProjects} from '../src/pku-ledger.mjs';
const asOf='2026-12-21';
const totals={budget:10000,reported:7000,review:1000,pending:2000,reserved:1500};
const draft={...totals,asOf,key:p.key,balance:p.balance,warnings:[],rows:[{...totals,code:'A',name:'=SUM(1)'}]};
test('activity draft splits approvals, excludes cash and preserves overrun',()=>{
 const csv=activityCSV(p,asOf,draft);
 assert.match(csv,/"TOTAL";"";"100,00";"60,00";"10,00";"20,00";"15,00";-5,00/);
 assert.match(csv,/"'=SUM/);
 assert.equal(csv,activityCSV(p,asOf,draft));
});
test('block stale, duplicated, mismatched and missing activity data',()=>{
 for(const change of [{asOf:'2026-12-20'},{key:'OTHER'},{balance:0},{reported:7001},{rows:[...draft.rows,...draft.rows]},{unavailable:true},{budget:null}]){
  assert.throws(()=>activityCSV(p,asOf,{...draft,...change}));
 }
});
test('new Pekanbaru debit updates combined cutoff once, older summary cannot export',()=>{
 const entry={source:'pk1',date:'2026-12-22',amount:100,pkuKey:'one',cashKey:p.key,posted:true};
 const reg=overlayProjects({asOf,projects:[structuredClone(p)]},[entry,entry]);
 const q=reg.projects[0];
 assert.equal(reg.asOf,entry.date);
 assert.equal(q.balance,p.balance-100);
 assert.throws(()=>activityCSV(q,reg.asOf,draft));
 assert.ok(activityCSV(q,reg.asOf,{...draft,asOf:reg.asOf,balance:q.balance}));
});
