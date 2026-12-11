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

test('Mandiri reconciliation compares the same cutoff and counts split allocations once', async () => {
  const history = {
    coverage: [{year: '2026', from: '2026-11-01', to: '2026-11-30', opening: 100000, ending: 125000}],
    rows: [
      {year: '2026', id: '2026:1:0', date: '2026-11-01', credit: 10000, debit: 0, description: 'Pembayaran termin', project: 'APRIL', evidence: [{label:'Invoice <termin>', url:'https://drive.google.com/file/d/invoice/view', origin:'email'}]},
      {year: '2026', id: '2026:1:1', date: '2026-11-01', credit: 20000, debit: 0, description: 'Pembayaran termin', project: 'YG', evidence: [{label:'Invoice <termin>', url:'https://drive.google.com/file/d/invoice/view'}, {label:'Bukti palsu', url:'https://drive.google.com.example.test/file'}]},
      {year: '2026', id: '2026:2', date: '2026-11-25', credit: 0, debit: 5000, description: '<Biaya bank>'},
    ],
  };
  const opening = {rows: [{code: '1102', d: 1000, c: 0}]};
  const postings = [
    {bankId: '2026:1:0', date: '2026-11-01', debit: '1102 · Bank', credit: 'Piutang', amount: 30000, source: 'JV-1', advance:'UM-001', url:'/finance/advances?id=um-1'},
    {bankId: '2026:3', date: '2026-12-01', debit: '1102 · Bank', credit: 'Piutang', amount: 50000, source: 'JV-2'},
  ];
  const env = {DB: {prepare(sql) {
    if (sql.includes('WHERE setting_key=?')) return {bind(key) {
      const value = {'finance_bank_history_v1': history, 'journal_opening_active:2026': opening}[key];
      return {first: async () => value ? {setting_value: JSON.stringify(value)} : null};
    }};
    if (sql.includes("GLOB 'journal_bank_posting:*'")) return {
      all: async () => ({results: postings.map(value => ({setting_value: JSON.stringify(value)}))}),
    };
    if (sql.includes('journal_manual:')) return {all: async () => ({results: []})};
    throw Error('Unexpected query: ' + sql);
  }}};
  const page = async query => {
    const response = await financeJournalRoute(new Request('https://example.test/finance/journal?view=rekonsiliasi-bank' + query), env);
    assert.equal(response.status, 200);
    return response.text();
  };
  const pending = await page('');
  assert.match(pending, /1 dari 2 mutasi perlu ditelusuri/);
  assert.match(pending, /Saldo Buku Besar · 1102<\/dt><dd>Rp\s*1\.300,00/);
  assert.match(pending, /Buku Besar<\/dt><dd>-Rp\s*50,00/);
  assert.match(pending, /&lt;Biaya bank&gt;/);
  assert.doesNotMatch(pending, /Pembayaran termin/);
  const all = await page('&mutasi=semua');
  assert.match(all, /Cocok dengan jurnal/);
  assert.match(all, /APRIL, YG/);
  assert.match(all, /#JV-1/);
  assert.match(all, /Bukti tertaut \(2\)/);
  assert.match(all, /Invoice &lt;termin&gt;<\/a> · Email/);
  assert.match(all, /UM-001<\/a> · Finance WEBYG/);
  assert.doesNotMatch(all, /Bukti palsu/);
  assert.match(pending, /Bukti belum tertaut ke mutasi/);

  const earlier = await page('&sampai=2026-11-10');
  assert.match(earlier, /0 dari 1 mutasi perlu ditelusuri/);
  assert.match(earlier, /Saldo register Mandiri<\/dt><dd>Rp\s*1\.300,00/);
  assert.match(earlier, /Selisih · register dikurangi Buku Besar<\/dt><dd>Rp\s*0,00/);

  opening.rows = [];
  assert.match(await page(''), /Belum dapat dihitung/);
});
