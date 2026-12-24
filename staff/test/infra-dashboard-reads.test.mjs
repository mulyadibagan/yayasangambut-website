import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyFinanceUnchanged} from '../scripts/finance-integrity.mjs';
import {readBankNotes,bankReviewIndex,bankSummary} from '../src/finance-journal.mjs';

test('dashboard bank checks reuse notes once per request and start independent reads together',async()=>{
 let calls=0,opening=0;
 const env={DB:{prepare(sql){
  assert.match(sql,/^SELECT/i);
  if(sql.includes('journal_bank_note:')){
   calls++;
   return {all:async()=>({results:[]})};
  }
  return {bind(key){if(key==='journal_opening_active:2026')opening++;
   return {first:async()=>null,all:async()=>({results:[]})};}};
 }}};
 const history={rows:[],coverage:[{year:2026}]};
 for(let i=1;i<=2;i++){
  let release;
  const source=new Promise(resolve=>{release=resolve});
  const notes=readBankNotes(env);
  const result=bankSummary(env,history,source,undefined,notes);
  const index=await bankReviewIndex(env,history,await notes);
  assert.deepEqual(index,{});
  assert.equal(opening,i);
  release({entries:[]});
  await result;
  assert.equal(calls,i);
 }
});

test('deployment still stops on any delta without printing data or fingerprints',()=>{
 const row={name:'finance_settings',count:1,digest:'private-fingerprint'};
 for(const [a,b,label] of [[[row],[],'removed'],[[],[row],'added'],[[row],[{...row,count:2}],'row count'],[[row],[{...row,digest:'private-new'}],'content']]){
  assert.throws(()=>verifyFinanceUnchanged(a,b),err=>err.message.includes('finance_settings ('+label+')')&&!err.message.includes('private'));
 }
});
