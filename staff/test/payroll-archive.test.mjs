import test from 'node:test';
import assert from 'node:assert/strict';
import {matchCollective,archivedRequest} from '../src/payroll-archive.mjs';
const requests=[],bank=[];
for(const [id,bankId,date,check,total] of [
 ['6a0a98f5-aee0-48a6-8287-18c7e25cba8b','2026:129','2026-10-27','699034',34000000],
 ['ba06f134-bdc8-4492-a4d8-8b7483edf06a','2026:145','2026-11-30','699040',43000000]]){
 const posting={bankId,source:'JV-GAJI-ARSIP-'+bankId,posted:true,kind:'salary-archive',amount:total*100,date,debit:'511 · Beban gaji',credit:'1102 · Bank'};
 requests.push({id,total,period:date.slice(0,7),approvals:1,payments:0,posting:JSON.stringify(posting)});
 bank.push({id:bankId+':0',date,description:'CK '+check,debit:total*100,credit:0});
}
test('legacy salaries reference the same two posted withdrawals on repeated reads',()=>{
 const links=matchCollective(requests,bank);
 assert.equal(links.reduce((n,r)=>n+r.amount,0),77000000);
 assert.deepEqual(matchCollective(requests,bank),links);
 assert.ok(links.every(r=>archivedRequest(r.id)));
 assert.equal(archivedRequest('other'),false);
});
test('reject conflicting evidence, duplicate approvals, cancelled or unrelated requests and payment overlap',()=>{
 for(const changes of [{payments:1},{total:1},{period:'2026-12'},{approvals:2},{id:'other'},{posting:'{}'}])
  assert.deepEqual(matchCollective([{...requests[0],...changes}],bank),[]);
 for(const changes of [{description:'other'},{dateIssue:true},{debit:34},{credit:1}])
  assert.deepEqual(matchCollective(requests,[{...bank[0],...changes}]),[]);
 assert.deepEqual(matchCollective(requests,[bank[0],bank[0]]),[]);
 assert.deepEqual(matchCollective([...requests,...requests],bank),[]);
});
