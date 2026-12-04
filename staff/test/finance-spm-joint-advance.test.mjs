import assert from 'node:assert/strict';
import test from 'node:test';
import {spmSecondInstallment, verifiedSpmAdvance} from '../scripts/finance-spm-joint-advance.mjs';

const request = {id: 'example', type: 'UM', project: 'SPM-CLS', documentNumber: '05/YG_SPMCLS/11/2026', amount: 86160000};
const debit = {description: 'CK 699035-UM', debit: 86160000, postedAt: '2026-11-16T14:12:14'};

test('project allocation requires a unique original UM and matching debit', () => {
  assert.equal(verifiedSpmAdvance([request], [debit]).bankStatus, 'Cocok');
  assert.equal(verifiedSpmAdvance([request, request], [debit]), null);
  assert.equal(verifiedSpmAdvance([request], [debit, debit]), null);
  assert.equal(verifiedSpmAdvance([request], [{...debit, postedAt: '2026-11-15'}]), null);
  assert.equal(verifiedSpmAdvance([request], [{...debit, debit: 86160001}]), null);
  assert.equal(request.bankStatus, undefined);
});

test('second installment status requires one matching project credit and invoice', () => {
  const row = {project: 'SPM-CLS', date: '2026-11-13', credit: 13796400000,
    description: 'SPM-CLS · Pencairan Kedua (40%) · GEC · Invoice 11/YG-GEC/26'};
  assert.equal(spmSecondInstallment([row]), row);
  assert.equal(spmSecondInstallment([row, row]), null);
  assert.equal(spmSecondInstallment([{...row, project: 'Penabulu'}]), null);
  assert.equal(spmSecondInstallment([{...row, description: 'Refund'}]), null);
});
