import test from 'node:test';
import assert from 'node:assert/strict';
import {applyTransferReviews} from '../src/pd-receipt.mjs';
const e={source:'JV-test',amount:15000,bankId:'B',pkuKey:'P',date:'2026-01-05',reference:'123456789012'};
const proofs=new Map([[e.source,{e,url:'drive-test'}]]);
function fixture(){
 const row={date:e.date,reference:e.reference,source:e.source,status:'Cocok dengan jurnal',
  review:{checked:1,state:'pending',hits:[{url:'drive-test'},{url:'mail-test'}]}};
 return {checks:{BTR:0,PKU:0},rows:[
  {...structuredClone(row),account:'BTR',id:'B',pair:'PKU:P',outgoing:e.amount,incoming:0},
  {...structuredClone(row),account:'PKU',id:'PKU:P',pair:'B',incoming:e.amount,outgoing:0}
 ]};
}
test('One receipt, paired postings, independent statement status',()=>{
 const r=fixture();
 r.rows[0].review.statement=true;
 applyTransferReviews(r,proofs);
 const first=structuredClone(r);
 applyTransferReviews(r,proofs);
 assert.deepEqual(r,first);
 assert.deepEqual(r.rows.map(x=>x.review.state),['complete','waiting']);
 assert.ok(r.rows.every(x=>x.review.confirmed&&x.review.receipt&&!x.review.recheck));
});
test('Conflicts and incomplete transfers do not promote either side',()=>{
 for(const change of [r=>r.rows.pop(),r=>r.rows.push(r.rows[0]),r=>r.checks.PKU=1,r=>r.checks.BTR=null,
  r=>r.rows[1].reference='other',r=>r.rows[0].outgoing++,r=>r.rows[1].pair='other',
  r=>r.rows[0].review.issue='check',r=>r.rows[1].review.hits=[],r=>r.rows[0].review.errors=['failed'],
  r=>r.rows[0].review.hits[1].reading='Nominal berbeda',r=>r.rows[1].status='Periksa jurnal']){
  const r=fixture();change(r);
  const before=structuredClone(r);applyTransferReviews(r,proofs);assert.deepEqual(r,before);
 }
});
