import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {expenseClaimsRoute} from '../src/expense-claims.mjs';

const origin = 'https://staff.yayasangambut.org';
const route = '/finance/advances/claims';
const director = {email: 'mulyadi@yayasangambut.org', name: 'Mulyadi', role: 'admin'};
const finance = {email: 'rienaprasiddha@yayasangambut.org', name: 'Riena'};
const staff = {email: 'zamharier@yayasangambut.org', name: 'Zamharir'};
const sample = {
  title: 'PPh 21 <November>', allocation: 'Operasional', amount: '85000',
  expense_date: '2025-11-10', expense_reference: 'PRIBADI-01',
  evidence_url: 'https://drive.google.com/file/d/bukti/view'
};

function setup() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../migrations/0092_expense_claims.sql', import.meta.url), 'utf8'));
  const env = {APP_ORIGIN: origin, DB: {
    prepare(sql) {
      return {bind(...args) {
        const statement = db.prepare(sql);
        return {
          run() {
            const {changes, lastInsertRowid} = statement.run(...args);
            return {meta: {changes, last_row_id: lastInsertRowid}};
          },
          first: () => statement.get(...args),
          all: () => ({results: statement.all(...args)})
        };
      }};
    }
  }};
  function call(user, suffix = '', fields, requestOrigin = origin) {
    const req = new Request(origin + route + suffix, fields ? {
      method: 'POST', headers: {Origin: requestOrigin}, body: new URLSearchParams(fields)
    } : {});
    return expenseClaimsRoute(req, env, user, async request => new Uint8Array(await request.arrayBuffer()));
  }
  return {call, db};
}
const reject = (fn, status) => assert.rejects(fn, error => error.status === status);

test('personal tax payment can be claimed without UM and can only be paid after review and approval', async () => {
  const {call, db} = setup();
  const created = await call(director, '', sample);
  assert.equal(created.status, 303);
  const suffix = created.headers.get('Location').slice(route.length).split('#')[0];
  await reject(() => call(staff, suffix), 404);
  await reject(() => call(director, suffix, {action: 'review'}), 409);
  await reject(() => call(director, suffix, {action: 'approve'}), 409);
  await reject(() => call(director, '', {...sample, expense_reference: 'pribadi-01'}), 409);
  const review = await Promise.allSettled([
    call(finance, suffix, {action: 'review'}), call(finance, suffix, {action: 'review'})
  ]);
  assert.equal(review.filter(result => result.status === 'fulfilled').length, 1);
  await call(director, suffix, {action: 'approve'});
  await reject(() => call(finance, suffix, {action: 'pay', payment_date: '2025-11-11', payment_reference: 'YG-01'}), 400);
  await call(finance, suffix, {
    action: 'pay', payment_date: '2025-11-11', payment_reference: 'YG-01', payment_url: sample.evidence_url
  });
  const paid = db.prepare('SELECT * FROM yg_expense_claims').get();
  assert.equal(paid.status, 'paid');
  assert.equal(paid.amount, 85000);
  assert.equal(paid.reviewed_by, finance.email);
  assert.equal(paid.approved_by, director.email);
  const html = await (await call(director, suffix)).text();
  assert.match(html, /PPh 21 &lt;November&gt;/);
  assert.match(html, /Bukti transfer Yayasan/);
});

test('invalid proof and foreign origin are rejected, and returned claims can be corrected and resubmitted', async () => {
  const {call} = setup();
  await reject(() => call(staff, '', sample, 'https://other.example'), 403);
  await reject(() => call(staff, '', {...sample, evidence_url: 'javascript:alert(1)'}), 400);
  await reject(() => call({...staff, disabled: true}), 403);
  const created = await call(staff, '', sample);
  const suffix = created.headers.get('Location').slice(route.length).split('#')[0];
  await call(finance, suffix, {action: 'return', reason: 'Cocokkan nominal dengan kuitansi.'});
  assert.equal((await call(staff, '', {...sample, amount: '68000'})).status, 303);
});
