import test from 'node:test';
import assert from 'node:assert/strict';
import {penabuluReceipts} from '../src/penabulu-receipts.mjs';
test('split credits count only Penabulu, separate donor receipts from UM and unknown credits',()=>{
 const entries=['Pembayaran Q1 Hibah','Penerimaan hibah Quartal 2','Pembayaran Q3 hibah','Sisa UM kanal','Kelebihan UM Q2','Lainnya','CK'].map((description,index)=>({description,date:'12 Dec 2026',credit:index===6?0:100,allocations:[{bucket:'PENABULU',amount:30},{bucket:'YG',amount:70}]}));
 const result=penabuluReceipts({entries});
 assert.deepEqual(result.map(r=>r.label),['Hibah Q1','Hibah Q2','Hibah Q3','Pengembalian UM','Pengembalian UM Q2','Kredit lain']);
 assert.equal(result.reduce((s,r)=>s+r.amount,0),180);
});
