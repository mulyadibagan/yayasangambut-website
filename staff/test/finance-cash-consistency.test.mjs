import test from 'node:test';
import assert from 'node:assert/strict';
import {claimBankLinks} from '../src/finance-claim-bank-link.mjs';

test('claim links use the physical bank identity and reject reused debits',()=>{
 const row={id:'2026:7:0',date:'2026-12-20',debit:2900000,credit:0,reference:'CHQ-1',description:'KPB 2'};
 const first={claim_number:2,amount:29000,payment_reference:'2026:7',payment_date:'2026-12-20'};
 const second={claim_number:3,amount:29000,payment_reference:'CHQ-1',payment_date:'2026-12-20'};
 assert.equal(claimBankLinks([row],[first],()=>true).get(first).row,row);
 const matched=claimBankLinks([row],[first,second],()=>true);
 assert.deepEqual(matched.get(first),{row:null,ambiguous:true});
 assert.deepEqual(matched.get(second),{row:null,ambiguous:true});
 assert.equal(claimBankLinks([row],[{...first,payment_date:'2026-12-19'}],()=>true).values().next().value.row,null);
});
