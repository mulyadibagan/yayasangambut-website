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
