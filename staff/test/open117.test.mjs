import test from 'node:test';
import assert from 'node:assert/strict';
import {openAdvances117,reconcile117} from '../src/finance-bank-import.mjs';
const year='2026',credit='117 · Uang muka kegiatan';
const request=(id,amount)=>({id,amount:amount*100,paid:true,number:id,date:'2026-11-25',reports:[],unaccounted:amount*100});
const row={...request('dayun',27200000),underReview:2156400000,unaccounted:563600000,reports:[{id:'p1',submitted:true,approved:false,workflowStatus:'pjum_submitted'}]};
const entry={date:'2026-12-01',requestId:'dayun',project:'A',credit,amount:2156400000};
const read=(rows,entries=[])=>openAdvances117({projects:[{id:'A',requests:rows}]},year,entries);
test('117 counts submitted UM once and leaves the register unchanged',()=>{
 const missing=[request('core',100000000),request('pen',45300000),request('coaching',25650000)];
 const data=[...missing,row],before=JSON.stringify(data);
 const open=read(data);
 assert.deepEqual(open,{unreported:17095000000,inProcess:2720000000,total:19815000000});
 assert.equal(JSON.stringify(data),before);
 const ledger=amount=>reconcile117(year,{year,rows:[{code:'117',d:amount,c:0}]},[],open.total).difference;
 assert.equal(ledger(198150000),0);assert.equal(ledger(198150001),1);
});
test('117 only clears linked posted amounts for the period, including split returns',()=>{
 for(const workflowStatus of ['pjum_submitted','pjum_checked','pjum_returned','settlement','closed']){
  const r={...row,reports:[{...row.reports[0],workflowStatus,approved:['settlement','closed'].includes(workflowStatus),status:workflowStatus==='pjum_returned'?'Perlu Revisi':''}]};
  assert.equal(read([r],[{...entry,date:'2027-01-01'},{...entry,requestId:'other'},{...entry,credit:'111 · Bank'}]).total,r.amount);
  assert.equal(read([r],[entry]).total,563600000);
  assert.equal(read([r],[entry,{...entry,amount:563600000}]).total,0);
  assert.equal(read([r],[{...entry,requestId:null,source:'JV-PJUM-p1',reports:[{id:'p1'}]}]).total,563600000);
 }
});
test('manual returns must identify the correct UM, duplicate rows are not silently counted',()=>{
 const r={...row,number:'02/YG/11/2026'};
 const refund={...entry,requestId:null,amount:563600000,stage:'Pengembalian sisa UM Coaching · UM 02/YG/11/2026'};
 assert.equal(read([r],[entry,refund]).total,0);
 assert.equal(read([row],[entry,refund]).total,563600000);
 assert.equal(read([r,r]),null);
 assert.equal(read([{...r,paid:false}]).total,0);
});
