import test from 'node:test';
import assert from 'node:assert/strict';
import {businessDonation,businessBank} from '../src/business-bank.mjs';
import {accountLedger} from '../src/finance-journal.mjs';
import {donationReport} from '../src/donation-ledger.mjs';
const account='1080000009894';
const payload={reference:'9876543210123',amount:10000000,date:'2026-12-22',donor:'Example',allocations:[{kind:'general',amount:10000000}]};
const post=(over={},rows=[])=>businessDonation({id:'example',payload:JSON.stringify({...payload,...over})},account,{rows},'director');
test('single business donation posts balanced cents and keeps main ledger untouched',()=>{
 const e=post(),a=accountLedger([e]);
 assert.equal(a.length,2);assert.equal(a.find(r=>r.name===businessBank).debit,1000000000);
 assert.equal(a.find(r=>r.name.startsWith('4111')).credit,1000000000);
 assert.equal(e.project,'YG');assert.equal(e.reports.length,2);assert.ok(e.posted);
});
test('block repeat and potential main-account collisions',()=>{
 for(const data of [{businessAccount:account},{bankId:'2026:2'},{allocations:[]},{reference:''}])assert.throws(()=>post(data));
 assert.throws(()=>post({},[{reference:payload.reference}]));
 assert.throws(()=>post({},[{date:payload.date,credit:1000000000}]));
});
test('primary register advancing past receipt date preserves exactly one general allocation',()=>{
 const data={staff:[],bookBalance:100,generalSaving:100,salaryReserve:0,issues:[]};
 for(const asOf of ['2026-12-21','2026-12-23']){
 const result=donationReport(data,{asOf,entries:[]},[{id:'example',payload:{...payload,businessAccount:account}}]);
 assert.equal(result.bookBalance,10000100);assert.equal(result.generalSaving,10000100);assert.equal(result.salaryReserve,0);
 }
});

test('salary posting requires one unused matching PKU deposit',()=>{
 const p={...payload,allocations:[{kind:'salary',staff:'example',amount:payload.amount}]};
 const r={reference:p.reference,date:p.date,debit:0,credit:p.amount};
 const run=rows=>businessDonation({id:'demo',payload:JSON.stringify(p)},account,{rows:[]},'director',rows);
 assert.equal(run([r]).debit,businessBank);
 for(const rows of [[],[r,r],[{...r,source:'posted'}],[{...r,credit:1}],[{...r,date:'2026-12-21'}],[{...r,reference:'0'}]])assert.throws(()=>run(rows));
});
