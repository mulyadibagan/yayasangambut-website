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
