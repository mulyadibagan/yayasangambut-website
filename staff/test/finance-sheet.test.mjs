import test from 'node:test';
import assert from 'node:assert/strict';
import {sheetReport} from '../src/finance-sheet.mjs';
const e={index:0,date:'12 Dec 2026 11:15:00',credit:100.44,debit:0,balance:180.44,allocations:[{bucket:'A',amount:40.44},{bucket:'B',amount:60}]};
test('one receipt split across two projects, cent precision, monthly separation',()=>{
 const next={...e,index:1,date:'2027-01-02',credit:0,debit:40,balance:140.44,allocations:[{bucket:'A',amount:-40}]};
 const r=sheetReport({entries:[e,next],transfers:[{value:20}]});
 assert.equal(r.rows.length,2);assert.equal(r.rows[0].balance,18044);
 assert.deepEqual(r.totals.map(t=>[t.month,t.key,t.credit,t.debit]),[['2026-12','A',4044,0],['2026-12','B',6000,0],['2027-01','A',0,4000]]);
});
test('preserve bank allocation and flag inconsistent splits only once',()=>{
 const r=sheetReport({entries:[{...e,bankAllocations:[{bucket:'STAFF_PENDING',amount:100.44}]},{...e,index:1,allocations:[]}]});
 assert.deepEqual(r.totals.map(t=>t.key),['STAFF_PENDING','UNSPLIT']);
 assert.equal(r.totals.reduce((n,t)=>n+t.credit,0),20088);
});

const pending={...e,credit:100,allocations:[{bucket:'STAFF_PENDING',amount:100}]};
const gift={id:'receipt',payload:{date:'2026-12-12',bankId:'2026:0',amount:100,allocations:[{kind:'salary',cluster:'APRIL',amount:60},{kind:'salary',cluster:'APRIL',amount:40}]}};
test('matched donation groups multiple staff without duplicating bank cash',()=>{
 const report=sheetReport({entries:[pending]},[gift]);
 assert.equal(report.rows[0].donationId,'receipt');
 assert.deepEqual(report.rows[0].parts,[{key:'DONATION_APRIL',amount:10000}]);
 assert.equal(report.totals[0].credit,10000);
 assert.equal(pending.allocations[0].bucket,'STAFF_PENDING');
});
test('ambiguous, stale, mismatched or incomplete donations stay pending',()=>{
 for(const changes of [{date:'2026-12-11'},{amount:101},{bankId:'2026:1'},{allocations:[]}]){
  const item={...gift,payload:{...gift.payload,...changes}};
  assert.equal(sheetReport({entries:[pending]},[item]).totals[0].key,'STAFF_PENDING');
 }
 assert.equal(sheetReport({entries:[pending]},[gift,gift]).totals[0].key,'STAFF_PENDING');
 assert.equal(sheetReport({entries:[{...pending,allocations:[{bucket:'PENABULU',amount:100}]}]},[gift]).totals[0].key,'PENABULU');
});
test('split donation follows latest allocation without changing the bank row',()=>{
 const mixed={...gift,payload:{...gift.payload,allocations:[{kind:'salary',amount:35},{kind:'general',amount:65}]}};
 const r=sheetReport({entries:[pending]},[mixed]);
 assert.equal(r.rows.length,1);
 assert.deepEqual(r.rows[0].parts,[{key:'STAFF',amount:3500},{key:'YG',amount:6500}]);
});
