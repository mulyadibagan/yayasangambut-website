import assert from 'node:assert/strict';
import test from 'node:test';
import {financeJournalRoute, journalPreview} from '../src/finance-journal.mjs';

function preview(amount, approved, refund, reimbursement, paid = true) {
  return journalPreview({requests: [{
    id: 'um-1', number: '01/UM', amount, approved, refund, reimbursement, paid,
    reports: [
      {number: '01/PJUM', approved: true},
      {number: '02/PJUM', approved: false},
    ],
  }]});
}

test('a PJUM clears the advance and only a verified return debits bank', () => {
  const open = preview(10000, 7500, 0, 0);
  assert.deepEqual(open.entries.map(entry => [entry.stage, entry.amount]), [
    ['Pencairan UM', 10000], ['Realisasi PJUM', 7500],
  ]);
  const cleared = preview(10000, 7500, 2500, 0);
  assert.deepEqual(cleared.entries.at(-1), {
    stage: 'Setoran kembali terverifikasi', debit: 'Bank', credit: 'Uang muka kegiatan',
    amount: 2500, source: '01/PJUM', advance: '01/UM', requestId: 'um-1',
    reports: [{number: '01/PJUM', approved: true}],
  });
});

test('excess expenses are payable until verified reimbursement', () => {
  const {entries} = preview(10000, 12500, 0, 2500);
  assert.deepEqual(entries.slice(-2).map(entry => [entry.amount, entry.debit, entry.credit]), [
    [2500, 'Realisasi kegiatan (akun perlu dipetakan)', 'Utang penggantian biaya'],
    [2500, 'Utang penggantian biaya', 'Bank'],
  ]);
});

test('unpaid requests and inconsistent settlements are excluded', () => {
  assert.deepEqual(preview(10000, 0, 0, 0, false), {entries: [], issues: []});
  assert.deepEqual(preview(10000, 7500, 3000, 0), {entries: [], issues: ['01/UM']});
});

test('preview rejects modification and does not consult the database', async () => {
  const response = await financeJournalRoute(new Request('https://example.test/finance/journal', {method: 'POST'}), {});
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('Allow'), 'GET');
});
