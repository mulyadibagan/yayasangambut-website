import test from 'node:test';
import assert from 'node:assert/strict';
import {combinedAllocation,matchPayments} from '../src/advance-payment-match.mjs';
const day='2026-01-10';
const a={kind:'UM',id:'a',number:'01/YG_P/01/26',project:'P',amount:100,status:'submitted',from:'2026-01-01'};
const b={...a,id:'b',project:'B',number:'01/YG_B/01/2026',amount:75,status:'checked'};
const bank={date:day,index:9,description:'CA Cash Withdrawal 123456 UM 01/YG_P/01/2026',debit:10000,credit:0,parts:[{key:'P',amount:-10000}]};
const split={...bank,description:bank.description+' + '+b.number,parts:[...bank.parts,{key:'B',amount:-7500}],debit:17500};
const run=(items,rows)=>matchPayments(items,rows,day).matches;
test('whole debit requires official number, valid date and correct bucket',()=>{
 assert.equal(run([a],[bank])[0].reference,'123456');
 for(const patch of [{description:'UM P'},{credit:100},{date:'2026-01-11'},{date:'2025-12-31'},{parts:[{key:'B',amount:-10000}]},{debit:9999},{dateIssue:true}])
  assert.equal(run([a],[{...bank,...patch}]).length,0);
});
test('one check funds two unique allocations and replay does not duplicate them',()=>{
 const m=run([a,b],[split]);
 assert.equal(m.length,2);assert.equal(new Set(m.map(v=>v.reference)).size,2);
 assert.deepEqual(m.map(v=>v.bankId),['2026:9','2026:9']);
 const paid={...a,paid:day,status:'disbursed',reference:m[0].reference};
 assert.deepEqual(run([paid,b],[split]).map(v=>v.id),['b']);
 assert.equal(run([paid,{...b,status:'closed'}],[split]).length,0);
 assert.deepEqual(combinedAllocation([a,b],split).allocations,[{bucket:'P',amount:-100},{bucket:'B',amount:-75}]);
 assert.equal(combinedAllocation([a,b],{...split,debit:17501}),null);
});
test('same project amounts grouped, KPB part never consumed as UM',()=>{
 const other={...b,project:'P'};
 const row={...split,parts:[{key:'P',amount:-17500}]};
 assert.equal(run([a,other],[row]).length,2);
 assert.equal(combinedAllocation([a,other],row).allocations.length,1);
 assert.deepEqual(run([a,b],[{...split,description:bank.description+' KPB 2'}]).map(m=>m.id),['a']);
});
test('duplicates, conflicts, partial amounts, reused references and drafts fail closed',()=>{
 assert.equal(run([a],[bank,{...bank,index:10}]).length,0);
 assert.equal(run([a,{...a,id:'copy'}],[bank]).length,0);
 assert.equal(run([a,{...b,reference:'00123456'}],[bank]).length,0);
 assert.equal(run([a,b],[{...split,parts:[bank.parts[0]]}]).length,0);
 for(const status of ['draft','returned','cancelled','pjum_draft','disbursed','closed'])assert.equal(run([{...a,status}],[bank]).length,0);
});

test('mixed cash withdrawal uses the exact paid claim once',()=>{
 const k={kind:'KPB',number:5,paid:day,project:'P',amount:75};
 const row={...split,description:bank.description+' KPB 5',parts:[{key:'P',amount:-17500}]};
 assert.equal(combinedAllocation([a,k],row).allocations[0].amount,-175);
 assert.equal(run([a,k],[row]).length,1);
 assert.equal(run([a,{...k,paid:null}],[row]).length,0);
 assert.equal(combinedAllocation([a,k,k],row),null);
});
