import test from 'node:test';
import assert from 'node:assert/strict';
import {arcCloseoutJournal,accountLedger} from '../src/finance-journal.mjs';

test('one stored ARC3 transfer produces a balanced pair without touching cash or a return',()=>{
 const move={id:'transfer-1',date:'2026-12-19',from:'ARC3',to:'YG',value:920.75};
 const closing={projects:[{key:'ARC3',closeoutToYG:move.value}],liveTransfers:[move,{...move},{...move,to:'STAFF'},{...move,from:'SPMCLS'}]};
 const original=structuredClone(closing);
 const refund={bankId:'return',amount:1000,project:'ARC3'};
 const result=arcCloseoutJournal(closing,[refund]);
 assert.deepEqual(arcCloseoutJournal(closing,[refund]),result);
 assert.deepEqual(closing,original);
 assert.equal(result.entries.length,1);
 const [e]=result.entries;
 assert.equal(e.amount,92075);
 assert.equal(e.date,move.date);
 assert.equal(e.bankId,undefined);
 assert.deepEqual(accountLedger(result.entries).map(a=>[a.name,a.debit,a.credit]),[
  ['Dana internal · ARC3',92075,0],['Dana internal · Saving Umum YG',0,92075]]);
 assert.equal(arcCloseoutJournal(closing,[e]).entries.length,0);
 for(const extra of [{...move,id:'duplicate'},{...move,value:3}]){
  const conflict=arcCloseoutJournal({...closing,liveTransfers:[move,extra]});
  assert.equal(conflict.entries.length,0);
  assert.ok(conflict.warning);
 }
 assert.equal(arcCloseoutJournal({...closing,projects:[]}).entries.length,0);
 assert.equal(arcCloseoutJournal(null).entries.length,0);
});
