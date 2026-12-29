import {paymentReport} from '../src/payroll-data.mjs';
import assert from 'node:assert/strict';
const date='2026-12-29';
const pay={amount:100,bank_entry_id:'bank:2026:9',reference:'123456',source_account:'A',paid_date:date,notes:'Mutasi kolektif Bintaro 2026:9 · contoh',proof_ids:[],allocations:[{name:'Test',staff_id:'staff:test',amount:100}]};
for(const paidAmount of [0,100]){
 const source={policy:{},asOf:date,bank:{account:'A',closing:200},generalSaving:50,entries:[{index:9,date,reference:'-',description:'Gaji CA Cash Withdrawal 123456',debit:100,credit:0,allocations:[{bucket:'STAFF',amount:-100}]}],rows:[{year:2026,expenseDate:date,staff:'Test',claimAmount:250,paidAmount}]};
 const r=paymentReport(source,[pay]);
 assert.deepEqual(r.issues,[]);
 assert.equal(r.salaryReserve,150);
 assert.equal(r.generalSaving,50);
 assert.equal(r.bookBalance,200);
}
