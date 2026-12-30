import {test} from 'node:test';
import assert from 'node:assert/strict';
import {matchReceipts} from './project-receipts.mjs';
import {activitySummary} from './project-activity.mjs';

test('PJUM adds only evidence and preserves financial summary',()=>{
const args={project:{key:'X',balance:100},activities:[{code:'A',budget:500}],requests:[{id:'u',reports:[{submitted:true,id:'r',approved:true,amount:30000}]}],records:[{id:'r',workflowId:'w'}],workflows:[{id:'w',legacy_id:'u',actual:300,status:'closed',report:{items:[{receipt_no:'1',subtotal:300,description:'Bus',activity_code:'A'}]}}],queue:Object.fromEntries(['review','director','ready'].map(k=>[k,{items:[]}])) ,claimIds:new Set()};
const before=activitySummary(args),after=activitySummary({...args,withReceipts:true});
const proof=after.rows[0].proofs[0];assert.equal(proof.receipts.length,1);delete proof.receipts;delete proof.report;assert.deepEqual(before,after);

});
test('Receipt matching fails closed on repeated numbers, amount or code drift',()=>{
 const lines=['A','B'].map((activity_code,i)=>({activity_code,receipt_no:String(i+1),subtotal:10,description:'Travel'}));
 const groups=lines.map(l=>({code:l.activity_code,proof:{amount:1000}}));
 for(const change of [{receipt_no:'2'},{subtotal:9},{activity_code:'B'},{activity_code:''}]){
  assert(!matchReceipts(groups,[{...lines[0],...change},lines[1]]));
  assert(groups.every(g=>!g.proof.receipts));
 }
 assert(matchReceipts(groups,lines));
 assert.deepEqual(groups.map(g=>g.proof.receipts.length),[1,1]);
});
