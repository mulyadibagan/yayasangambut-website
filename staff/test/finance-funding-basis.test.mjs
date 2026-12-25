import test from 'node:test';
import assert from 'node:assert/strict';
import {fundingBasis,fundingGap} from '../finance-ui/cash-control.js';
const asOf='2026-12-21',d={asOf,pjumAsOf:asOf};
const rows=[{date:'2026-11-13',amount:40000,description:'Termin 1'},{date:asOf,amount:60000,description:'Tranche 2'}];
const basis=(items,ready=true)=>fundingBasis('PENABULU',items,asOf,ready);
test('Combine dated installments once and retain negative gaps',()=>{
 const b=basis(rows);
 assert.deepEqual(b,{amount:100000,term:true});
 for(const approved of [70000,100000,140000])assert.equal(fundingGap(d,false,b.amount,approved),100000-approved);
});
test('Mixed receipts are not labeled as installments',()=>{
 assert.deepEqual(basis([...rows,{...rows[0],description:'Hibah'}]),{amount:140000,term:false});
});
test('Omit dedicated and internal funds',()=>{
 for(const k of ['APRIL','CORE26','AK_CORE_2025'])assert.equal(fundingBasis(k,rows,asOf,true),null);
});
test('Block missing or future dates and unreconciled registers',()=>{
 for(const date of ['','2026-12-22','2026'])assert.equal(basis([{...rows[0],date}]).amount,null);
 assert.equal(basis(rows,false).amount,null);
});
test('No comparison without usable funding',()=>{
 for(const paid of [basis([]).amount,null,undefined,-1,NaN])assert.equal(fundingGap(d,false,paid,100),null);
});
test('Block stale, unavailable and mismatched reporting periods',()=>{
 for(const pjumAsOf of ['2026-12-20','2026-12-22'])assert.equal(fundingGap({...d,pjumAsOf},false,100,50),null);
 assert.equal(fundingGap(d,true,100,50),null);
 assert.equal(fundingGap({...d,unavailable:true},false,100,50),null);
});
