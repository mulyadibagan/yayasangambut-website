import assert from 'node:assert/strict';
import test from 'node:test';
import {payrollBankEntries, bankFeeEntries, pjumRecognition, pjumBankEntries} from '../src/finance-monthly-sources.mjs';

test('payroll requires an approved transfer link and posts only a fully mapped payment', () => {
  const row = {id:'2026:11:0', date:'2026-11-30', reference:'PAY-100', debit:90000, credit:0};
  const rows = new Map([['2026:11', row]]);
  const payment = {id:'pay', request_id:'request', paid_date:row.date, reference:row.reference, amount:900,
    bank_entry_id:'bank:2026:11', proof_ids:'["proof"]', period:'2026-11', total:900,
    items:'[{"deduction":0,"net":900,"program":"YG"}]'};
  assert.deepEqual(payrollBankEntries([{...payment, bank_entry_id:null}], rows), []);
  assert.deepEqual(payrollBankEntries([{...payment, amount:899}], rows), []);
  assert.deepEqual(payrollBankEntries([{...payment, proof_ids:'[]'}], rows), []);
  assert.equal(payrollBankEntries([{...payment, period:'2026-10'}], rows)[0].needsReview, true);
  assert.equal(payrollBankEntries([{...payment, items:'[{"deduction":10,"net":900,"program":"YG"}]'}], rows)[0].needsReview, true);
  const [entry] = payrollBankEntries([payment], rows);
  assert.equal(entry.debit, '511 · Beban gaji');
  assert.equal(entry.credit, '1102 · Bank');
  assert.equal(entry.bankId, row.id);
  assert.equal(entry.amount, 90000);
  assert.match(entry.reports[0].url, /\/request\/files\/proof$/);
});

test('approved PJUM recognizes expense and separately clears a verified reimbursement', () => {
  const project = {id:'ARC3'};
  const request = {id:'um', number:'UM-001', amount:10000, approved:12500, refund:0, reimbursement:2500,
    reports:[{approved:true, id:'pjum', amount:12500, url:'/finance/advances?id=um'}],
    settlements:[{reportId:'pjum', kind:'reimbursement', amount:2500, date:'2026-11-30', reference:'REIMBURSE'}]};
  const approval = '2026-11-29';
  const advance = {date:'2026-11-01', amount:10000};
  assert.deepEqual(pjumRecognition(project, request, approval, null), []);
  assert.deepEqual(pjumRecognition(project, {...request, reports:[{...request.reports[0], url:null}]}, approval, advance), []);
  const recognition = pjumRecognition(project, request, approval, advance);
  assert.deepEqual(recognition.map(line => [line.debit,line.credit,line.amount]), [
    ['5201 · Beban kegiatan program','117 · Uang muka kegiatan',10000],
    ['5201 · Beban kegiatan program','Utang penggantian biaya',2500],
  ]);
  const row = {id:'2026:2', date:'2026-11-30', reference:'REIMBURSE', debit:2500, credit:0, project:'ARC3'};
  const rows = new Map([['2026:2', row]]);
  assert.deepEqual(pjumBankEntries(project, request, rows, []), []);
  assert.deepEqual(pjumBankEntries(project, {...request, approved:13000}, rows, recognition), []);
  const [entry] = pjumBankEntries(project, request, rows, recognition);
  assert.equal(entry.debit, 'Utang penggantian biaya');
  assert.equal(entry.credit, '1102 · Bank');
  assert.equal(entry.amount, 2500);
  rows.set('2026:3', {...row, id:'2026:3'});
  assert.deepEqual(pjumBankEntries(project, request, rows, recognition), []);
});

test('only exact bank administration descriptions qualify for automatic expense recognition', () => {
  const fee = {id:'2026:9', date:'2026-11-30', description:' Biaya   ADM 12345 ', debit:12500, credit:0, project:'YG'};
  const rows = new Map([['2026:9', fee], ['2026:10', {...fee, id:'2026:10', description:'TRANSFER BIAYA ADM 12345'}]]);
  const [entry] = bankFeeEntries(rows);
  assert.equal(bankFeeEntries(rows).length,1);
  assert.equal(entry.debit,'6101 · Biaya administrasi bank');
  assert.equal(entry.bankId,fee.id);
});
