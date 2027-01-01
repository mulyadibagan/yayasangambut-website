import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

test('the claim mail handler sends one message per event and retains the return reason', () => {
  const properties = new Map();
  const messages = [];
  const context = vm.createContext({
    LockService: {getScriptLock: () => ({waitLock() {}, releaseLock() {}})},
    PropertiesService: {getScriptProperties: () => ({
      getProperty: name => properties.get(name),
      setProperty: (name, value) => properties.set(name, value)
    })},
    GmailApp: {sendEmail: (...message) => messages.push(message)}
  });
  const source = readFileSync(new URL('../integrations/ExpenseClaimNotifications.gs', import.meta.url), 'utf8');
  vm.runInContext(source, context);
  const review = {
    requestId: 2, notificationKey: 'kpb:2:review', decision: 'review',
    recipient: 'mulyadi@yayasangambut.org', actor: 'rienaprasiddha@yayasangambut.org',
    number: 'KPB 1', amount: 10913200
  };
  assert.equal(context.sendExpenseClaimUpdate_(review).sent, true);
  assert.equal(context.sendExpenseClaimUpdate_(review).sent, true);
  assert.equal(messages.length, 1);
  assert.match(messages[0][2], /Rp10\.913\.200/);
  assert.match(messages[0][2], /claims\/2#rincian/);
  assert.equal(context.sendExpenseClaimUpdate_({...review, recipient: 'someone@example.com'}).sent, false);
  const returned = {...review, decision: 'return', notificationKey: 'kpb:2:return', note: 'Lengkapi kuitansi.'};
  assert.equal(context.sendExpenseClaimUpdate_(returned).sent, true);
  assert.match(messages[1][2], /Lengkapi kuitansi\./);
  const submitted = {...review, decision: 'submit', notificationKey: 'kpb:2:submit',
    actor: review.recipient, recipient: review.actor, allocation: 'Saving Umum YG', applicantName: 'Mulyadi', purpose: 'PPh 21'};
  assert.equal(context.sendExpenseClaimUpdate_(submitted).sent, true);
  assert.equal(context.sendExpenseClaimUpdate_(submitted).sent, true);
  assert.equal(messages.length, 3);
  assert.equal(messages[2][0], review.actor);
  assert.equal(messages[2][1], '[YG Finance] Pengajuan KPB 1 – Saving Umum YG');
  assert.match(messages[2][2], /^Yth\. Bu Riena,/);
  assert.match(messages[2][2], /Mohon periksa pengajuan KPB 1 oleh Mulyadi sebesar Rp10\.913\.200 untuk PPh 21, yang dibebankan pada Saving Umum YG/);
});
