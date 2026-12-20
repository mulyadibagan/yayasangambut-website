import test from 'node:test';
import assert from 'node:assert/strict';
import {spmReassignment,spmReassignmentRows} from '../src/spm-saving-reassignment.mjs';

test('Riandra retains two salaries and THR while the transfer conserves total savings',()=>{
 const p=spmReassignment;
 assert.equal(p.previousBalance-p.amount,p.salaryMonths*p.monthlySalary+p.thr);
 const record={date:'2026-12-20',sourceAsOf:'2026-12-20'};
 assert.deepEqual(spmReassignmentRows(record,'2026-12-19'),[]);
 const rows=spmReassignmentRows(record,'2026-12-20');
 assert.deepEqual(rows.map(row=>[row.staff,row.claimAmount]),[['Riandra Hamdani',-13337000],['Riena Rachmatillah',13337000]]);
 assert.equal(rows.reduce((total,row)=>total+row.claimAmount,0),0);
 assert.equal(new Set(rows.map(row=>row.savingId)).size,2);
});

test('THR correction adds reversal legs while preserving the original posting',()=>{
 const record={date:'2026-12-20',sourceAsOf:'2026-12-20',correction:{date:'2026-12-20',amount:6500000}};
 const rows=spmReassignmentRows(record,'2026-12-20');
 assert.deepEqual(rows.map(r=>r.claimAmount),[-13337000,13337000,-6500000,6500000]);
 assert.equal(new Set(rows.map(r=>r.savingId)).size,4);
 assert.equal(rows.reduce((sum,r)=>sum+r.claimAmount,0),0);
});
