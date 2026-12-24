import test from 'node:test';
import assert from 'node:assert/strict';
import {registerAdvances} from '../src/register-advances.mjs';
const id='SPMCLS:MGT:2026-09--11';
const m={id,from:'SPMCLS',to:'STAFF',advance:1196000,date:'2026-12-20'};
const pen={key:'PENABULU',matched:true,opening:1780000000,balance:-2750000000,
 rows:[{id:'159',date:'2026-12-21',amount:-4530000000}]};
test('one pair per deficit, including booked SPM, excluding Dayun and duplicates',()=>{
 const ps=[pen,{...pen,key:'APRIL'},{...pen,key:'SPMCLS'}];
 const a=registerAdvances(ps,[m],id);
 assert.deepEqual(a.map(e=>e.amount),[119600000,2750000000]);
 assert.ok(a.every(e=>e.debit.endsWith('Saving Umum YG')&&!e.bankId));
 assert.deepEqual(registerAdvances(ps,[m],id,a),[]);
 assert.deepEqual(registerAdvances([{...pen,matched:false}],[],id),[]);
});
test('cap repayment at outstanding, reverse once on linked SPM transfer',()=>{
 const p={...pen,balance:50000000,rows:[...pen.rows,{id:'160',date:'2026-12-22',amount:2800000000}]};
 const r={id:id+':repayment',from:'SPMCLS',to:'YG',value:m.advance,date:'2026-12-23',bankId:'2026:161'};
 const lines=registerAdvances([p],[m,r],id);
 assert.equal(lines.length,4);
 for(const key of [p.key,m.from]){
  const [a,b]=lines.filter(e=>e.project===key);
  assert.equal(a.amount,b.amount);assert.equal(a.debit,b.credit);assert.equal(a.credit,b.debit);
 }
});
