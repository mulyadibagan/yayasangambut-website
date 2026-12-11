import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import test from 'node:test';
import {postManualJournal, readManualJournals} from '../src/finance-manual-journal.mjs';
import {financeJournalRoute} from '../src/finance-journal.mjs';

test('manual journals require review and approval of the current version before posting', async () => {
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
  const owner = {email:'mulyadi@yayasangambut.org', role:'admin'};
  const reviewer = {email:'rienaprasiddha@yayasangambut.org', role:'staff'};
  const post = (extra = {}, user = owner, requestOrigin = origin) =>
    postManualJournal(new Request(origin + '/finance/journal/manual', {
      method: 'POST', headers: {Origin: requestOrigin}, body: new URLSearchParams({...form, ...extra}),
    }), env, user);
  const page = async (view, user) => {
    const response = await financeJournalRoute(new Request(origin + '/finance/journal?view=' + view), env, {manualUser:user});
    return response.text();
  };

  assert.equal((await post({}, null)).status, 403);
  assert.equal((await post({}, {email:'other@example.test', role:'admin'})).status, 403);
  assert.equal((await post({}, owner, 'https://other.test')).status, 403);
  assert.equal((await post({credit: form.debit})).status, 400);
  assert.equal((await post({payment: 'javascript:alert(1)'})).status, 400);

  const result = await post({}, reviewer);
  assert.equal(result.status, 303);
  assert.equal((await post()).headers.get('Location'), result.headers.get('Location'));
  assert.equal((await post({amount: '566598'})).status, 409);
  assert.deepEqual(await readManualJournals(env), []);
  assert.doesNotMatch(await page('buku-besar', reviewer), /Talangan pajak/);
  assert.match(await page('jurnal', reviewer), /Tandai sudah diperiksa/);
  assert.doesNotMatch(await page('jurnal', owner), /Tandai sudah diperiksa/);

  assert.equal((await post({action:'approve', version:'1'})).status, 409);
  assert.equal((await post({action:'review', version:'1'})).status, 403);
  assert.equal((await post({action:'review', version:'1'}, reviewer)).status, 303);
  assert.equal((await post({action:'approve', version:'2'}, reviewer)).status, 403);
  assert.match(await page('jurnal', owner), /Setujui dan bukukan/);
  assert.equal((await post({action:'return', version:'2', reason:'Perbaiki nominal'})).status, 303);
  assert.match(await page('jurnal', reviewer), /Perbaiki nominal/);
  assert.equal((await post({action:'approve', version:'2'})).status, 409);
  assert.equal((await post({version:'3', amount:'566598'}, reviewer)).status, 303);
  assert.equal((await post({action:'review', version:'4'}, reviewer)).status, 303);
  const approvals = await Promise.all([post({action:'approve', version:'5'}), post({action:'approve', version:'5'})]);
  assert.deepEqual(approvals.map(response => response.status).sort(), [303,409]);

  const entries = await readManualJournals(env);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].amount, 56659800);
  assert.equal(entries[0].postedBy, owner.email);
  assert.equal(entries[0].history[0].entry.amount, 56659700);
  assert.equal(entries[0].history[3].entry.amount, 56659800);
  assert.equal(entries[0].history.at(-1).version, 5);
  assert.deepEqual(entries[0].history.map(event => event.status), ['pending','reviewed','returned','pending','reviewed','posted']);
  assert.deepEqual(entries[0].reports.map(report => report.url), [form.payment, form.return, form.receipt]);
  for (const view of ['jurnal', 'buku-besar']) {
    assert.match(await page(view, owner), /Talangan pajak/);
  }
});
