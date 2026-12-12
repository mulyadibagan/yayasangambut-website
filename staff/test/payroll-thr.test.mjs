import test from 'node:test';
import assert from 'node:assert/strict';
import {estimateStaffThr, thrPaymentDate} from '../finance-ui/payroll-thr.mjs';

const holiday = '2027-03-10';
const estimate = (start, extra) => estimateStaffThr({start, holiday, wage: 6_000_000, ...extra});

test('THR is based on completed months of continuous service through the holiday', () => {
  assert.deepEqual(estimate('2026-11-01'), {months: 4, amount: 2_000_000, review: false});
  assert.equal(estimate('2026-10-01', {wage: 3_500_000}).amount, 1_458_333);
  assert.equal(estimate('2026-03-10').amount, 6_000_000);
  assert.equal(estimate('2027-02-11').amount, 0);
  assert.equal(estimate('').review, true);
});

test('THR reserve handles contract end, termination, and reconciled payments', () => {
  const end = '2027-02-28';
  assert.equal(estimate('2026-01-01', {end, departure: 'pkwt'}).amount, 0);
  assert.equal(estimate('2026-01-01', {end, departure: 'phk'}).amount, 6_000_000);
  assert.equal(estimate('2026-01-01', {end, departure: 'phk'}).review, false);
  assert.equal(estimate('2026-01-01', {end}).review, true);
  assert.deepEqual(estimate('2026-01-01', {end, departure:'pkwt', full:true}), {months:13, amount:6_000_000, review:false});
  assert.equal(estimate('2026-01-01', {paid: true}).amount, 0);
});

test('THR follows the prior payroll date and respects the seven-day deadline', () => {
  assert.equal(thrPaymentDate(holiday), '2027-02-28');
  assert.equal(thrPaymentDate('2027-01-02'), '2026-12-26');
});
