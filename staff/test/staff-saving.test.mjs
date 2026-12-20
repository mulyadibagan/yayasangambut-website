import test from 'node:test';
import assert from 'node:assert/strict';
import {staffSaving,paidPeriods} from '../src/staff-saving.mjs';
const month='2026-12',holiday='2027-03-10';
const staff={id:'a',name:'A',position:4000,monthlySalary:1000,active:true};
const report={salaryReserve:4000,payments:[],staff:[staff]};
const archive=[{id:'a',date:'2026-12-28',period:month,amount:400}];
const payment={paid_date:'2026-12-28',period:month,resolved_bank_id:'bank:1',allocations:[{staff_id:'a',amount:400}]};
test('full THR plus three salary months, termination caps the funded period',()=>{
 const o=staffSaving(report,{A:{fullThrHoliday:holiday,end:'2027-02-28'}},[],month);
 assert.deepEqual([o.obligation,o.reserve,o.free,o.rows[0].through],[1000,1000,2000,'2027-02']);
 assert.equal(staffSaving({...report,salaryReserve:9000,staff:[{...staff,position:9000}]},{A:{end:'2027-02-28'}},[],month).rows[0].through,'2027-02');
});
test('a bank matched partial payment consumes the archive amount once',()=>{
 const r={...report,payments:[payment],salaryReserve:3600,staff:[{...staff,position:3600}]};
 const result=staffSaving(r,{},archive,month);
 assert.equal(result.obligation,600);
 assert.equal(result.free,2000);
 assert.equal(result.rows[0].through,'2027-02');
 assert.equal(paidPeriods(archive,[payment]).get('a|'+month),400);
 assert.equal(staffSaving(r,{},archive,'2027-01').obligation,1600);
});
test('already paid salary and THR are excluded, before bank match and after',()=>{
 const p={...payment,resolved_bank_id:null,allocations:[{staff_id:'a',amount:1000}]};
 const o=staffSaving({...report,payments:[p]},{A:{paid:holiday}},[],month);
 assert.equal(o.obligation+o.reserve,0);
 assert.equal(o.free,4000);
 assert.equal(staffSaving(report,{A:{paid:holiday}},[{...archive[0],amount:1000}],month).free,4000);
});
test('proportional reserve and separate staff balances',()=>{
 const o=staffSaving({...report,staff:[{...staff,effectiveMonth:'2026-11'}]}, {},[],month);
 assert.equal(o.reserve,333);
 assert.equal(staffSaving({...report,staff:[staff,staff]}, {},[],month),null);
 assert.equal(staffSaving({...report,salaryReserve:1}, {},[],month),null);
 assert.equal(staffSaving({...report,issues:[{}]}, {},[],month),null);
});
