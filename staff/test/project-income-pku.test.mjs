import test from 'node:test';
import assert from 'node:assert/strict';
import {linkedIncome} from '../src/project-income-pku.mjs';
import {businessBank} from '../src/business-bank.mjs';
import {jpikId} from '../src/jpik-gci.mjs';
test('Project income counts one linked JPIK credit and excludes transfers and unlinked rows',()=>{
 const e={posted:true,source:'JV-test',date:'2026-12-30',kind:'jpik-termin-1',project:jpikId,cashKey:jpikId,debit:businessBank,pkuKey:'key',amount:500000000};
 const r={date:e.date,credit:5000000,debit:0,key:e.pkuKey,source:e.source};
 const got=linkedIncome([e,e],[r]);
 assert.equal(got.length,1);
 assert.equal(got[0].year,'2026');
 assert.equal(got[0].credit,500000000);
 for(const patch of [{posted:false},{internalTransfer:true},{amount:42},{kind:'donation'},{date:'2027-01-01'}])
   assert.deepEqual(linkedIncome([{...e,...patch}],[r]),[]);
 assert.deepEqual(linkedIncome([e],[r,r]),[]);
 assert.deepEqual(linkedIncome([e],[]),[]);
});