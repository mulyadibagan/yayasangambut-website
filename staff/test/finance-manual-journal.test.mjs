import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import test from 'node:test';
import {postManualJournal, readManualJournals} from '../src/finance-manual-journal.mjs';
import {financeJournalRoute} from '../src/finance-journal.mjs';

test('manual posting validates accounts, preserves evidence, and does not duplicate a reference', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE finance_settings(setting_key TEXT PRIMARY KEY, setting_value TEXT);
    CREATE TABLE finance_requests(id TEXT, type TEXT, project TEXT, amount INTEGER);
    INSERT INTO finance_requests VALUES('fixture', 'UM', 'YG', 100);
    CREATE TABLE yg_advance_requests(id TEXT, seq INTEGER);
    CREATE TABLE yg_advance_events(request_id TEXT, created_at TEXT, action TEXT, version INTEGER)`);
  const env = {DB: {prepare(sql) {
    const bind = (...args) => ({
      first: () => db.prepare(sql).get(...args),
      run: () => ({meta: db.prepare(sql).run(...args)}),
      all: () => ({results: db.prepare(sql).all(...args)}),
    });
    return {...bind(), bind};
  }}};
  const origin = 'https://staff.example';
  const form = {
    date: '2026-12-10', project: 'YG', description: 'Talangan pajak', reference: 'TEST-1',
    debit: 'Deposit pajak', credit: 'Utang penggantian biaya', amount: '566597',
    payment: 'https://example.test/payment', return: 'https://example.test/spt', receipt: 'https://example.test/bpe',
  };
  const post = (extra = {}, email = 'director@example.test', requestOrigin = origin) =>
    postManualJournal(new Request(origin + '/finance/journal/manual', {
      method: 'POST', headers: {Origin: requestOrigin}, body: new URLSearchParams({...form, ...extra}),
    }), env, email);
  assert.equal((await post({}, null)).status, 403);
  assert.equal((await post({}, 'director@example.test', 'https://other.test')).status, 403);
  assert.equal((await post({credit: form.debit})).status, 400);
  assert.equal((await post({payment: 'javascript:alert(1)'})).status, 400);
  const result = await post();
  assert.equal(result.status, 303);
  assert.equal((await post()).headers.get('Location'), result.headers.get('Location'));
  assert.equal((await post({amount: '566598'})).status, 409);
  const entries = await readManualJournals(env);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].amount, 56659700);
  assert.deepEqual(entries[0].reports.map(report => report.url), [form.payment, form.return, form.receipt]);
  for (const view of ['jurnal', 'buku-besar']) {
    const page = await financeJournalRoute(new Request(origin + '/finance/journal?view=' + view), env);
    assert.match(await page.text(), /Talangan pajak/);
  }
});
