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
