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
  const row = {year:2026,id:'2026:25:0',date:form.date,project:'Aramco Phase 3',credit:10000,debit:0,reference:'99101'};
  const register = rows => db.prepare("INSERT OR REPLACE INTO finance_settings VALUES('finance_bank_history_v1',?)")
    .run(JSON.stringify({rows,coverage:[{year:2026,from:form.date,to:form.date,incoming:rows.reduce((s,r)=>s+r.credit,0),outgoing:rows.reduce((s,r)=>s+r.debit,0),difference:0,ending:10000}]}));
  const input = {bankId:'2026:25',project:'ARC3',amount:'100',reference:'ARC3-2',debit:'1102 · Bank',credit:'4211 · Hibah / donasi dengan pembatasan'};
  register([row,{...row,id:'2026:25:1'}]);
  assert.equal((await post(input)).status,409);
  register([row]);
  for (const changed of [{project:'YG'},{amount:'101'},{date:'2026-12-09'},{bankId:'2026:24'},
      {debit:input.credit,credit:input.debit},{reference:form.reference}])
    assert.equal((await post({...input,...changed})).status,409);
  const linked = await post(input);
  assert.equal(linked.status,303);
  assert.equal((await post(input)).headers.get('Location'),linked.headers.get('Location'));
  assert.equal((await post({...input,reference:'another'})).status,409);
  assert.equal((await post({...input,bankId:''})).status,409);
  const page = await financeJournalRoute(new Request(origin+'/finance/journal?view=rekonsiliasi-bank&mutasi=semua'),env);
  assert.match(await page.text(),/Cocok dengan jurnal/);
  register([{...row,id:'2026:26',debit:10000,credit:0}]);
  assert.equal((await post({...input,bankId:'2026:26',reference:'out',debit:input.credit,credit:input.debit})).status,303);
});
