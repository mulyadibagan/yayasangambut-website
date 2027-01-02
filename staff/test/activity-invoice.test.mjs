import test from 'node:test';
import assert from 'node:assert/strict';
import {invoiceSeed,invoiceInput,invoiceChecks} from '../src/invoice-model.mjs';
import {invoiceLanguage} from '../src/invoice-language.mjs';
const sample={...invoiceSeed,billing_basis:'activity_balance',contract_ref:'legacy',actual_expenditure:100810600,prior_payments:75000000};
test('Activity invoice has no contract ceiling or mandatory PO',()=>{
 const row=invoiceInput(sample);
 assert.equal(row.total,25810600);
 assert.equal(row.data.contract_amount,null);
 assert.equal(row.data.contract_ref,'');
 assert.equal(invoiceChecks(row).some(x=>x.includes('kontrak')),false);
 assert.ok(invoiceChecks(row).some(x=>x.includes('desain')));
 for(const language of ['id','en']){
 const detail=invoiceLanguage({...row.data,language}).billingDetail();
 assert.doesNotMatch(detail,/contract|kontrak/i);
 assert.match(detail,/100[.,]810[.,]600/);
 assert.match(detail,/75[.,]000[.,]000/);
 }
 assert.throws(()=>invoiceInput({...sample,prior_payments:100810600}));
 assert.throws(()=>invoiceInput({...sample,prior_payments:-1}));
 assert.throws(()=>invoiceInput({...sample,actual_expenditure:100.5}));
 assert.equal(invoiceInput({...sample,contract_amount:undefined,prior_payments:0}).total,100810600);
});
test('Existing contract rules are preserved',()=>{
 assert.throws(()=>invoiceInput({...sample,billing_basis:'final_balance',contract_amount:75000000}));
 assert.ok(invoiceChecks(invoiceInput(invoiceSeed)).some(x=>x.includes('kontrak')));
});
