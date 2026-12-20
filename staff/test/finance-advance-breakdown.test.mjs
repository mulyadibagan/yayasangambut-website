import test from 'node:test';import assert from 'node:assert/strict';import {advanceBreakdown} from '../scripts/finance-advance-breakdown.mjs';
const ledger=()=>({projects:[{key:'P',balance:-20},{key:'Q',balance:5}],staff:[{name:'Example Staff',position:-8},{name:'Other Staff',position:50}],transfers:[{from:'P',to:'YG',value:10,reason:'Pemulihan talangan proyek'},{from:'Q',to:'YG',value:25,reason:'Surplus penutupan proyek'},{from:'STAFF',to:'YG',value:3,reason:'Pemulihan Example'}]});
test('reports net covered use, posted recovery and outstanding without treating surplus as repayment',()=>{const r=advanceBreakdown(ledger());assert.deepEqual(r.totals,{used:41,recovered:13,outstanding:28});assert.equal(r.rows.find(x=>x.id==='Q').recovered,0);assert.equal(r.rows.find(x=>x.id==='Other Staff').used,0);});
test('attributes verified bank recovery once and remains pure on repeated calculation',()=>{const l=ledger();l.entries=[{index:0,reference:'R',date:'2026-09-01',credit:2,debit:0,allocations:[{bucket:'YG',amount:2}]}];const updates=[{index:0,reference:'R',credit:2,debit:0,date:'2026-09-01',note:'Verified',rows:[{staff:'Example Staff',claimAmount:2,paidAmount:0}],allocations:[{bucket:'YG',amount:2}]}];const r=advanceBreakdown(l,updates);assert.equal(r.rows.find(x=>x.kind==='Gaji'&&x.id==='Example Staff').recovered,5);assert.equal(r.totals.outstanding,28);assert.deepEqual(advanceBreakdown(l,updates),r);});
test('rejects ambiguous staff recovery and mismatched bank allocation',()=>{const l=ledger();l.staff.push({name:'Example Other',position:0});assert.throws(()=>advanceBreakdown(l));assert.throws(()=>advanceBreakdown(ledger(),[{date:'d',note:'n',rows:[{staff:'Example Staff',claimAmount:2,paidAmount:0}],allocations:[{bucket:'YG',amount:3}]}]));});
test('recognizes posted recovery described as memulihkan',()=>{const l=ledger();l.transfers[2].reason='Hak saving Example memulihkan talangan';assert.equal(advanceBreakdown(l).totals.recovered,13);});

test('uses the verified recovery split even when later balances cannot reconstruct it',()=>{
 const l=ledger(); l.staff[0].position=8;
 l.entries=[{index:4,reference:'REC',date:'2026-10-01',credit:2,debit:0,allocations:[{bucket:'YG',amount:2}]}];
 const updates=[{index:4,reference:'REC',date:'2026-10-01',credit:2,debit:0,note:'Verified',rows:[{staff:'Example Staff',claimAmount:2,paidAmount:0}]}];
 const historic=advanceBreakdown(l,updates);
 assert.deepEqual(historic.unattributed,[{index:4,amount:2}]);
 assert.equal(historic.rows.find(r=>r.id==='Example Staff').recovered,3);
 const result=advanceBreakdown(l,updates,{4:[{staff:'Example Staff',amount:2}]});
 assert.deepEqual(result.unattributed,[]);
 assert.equal(result.rows.find(r=>r.id==='Example Staff').recovered,5);
 assert.throws(()=>advanceBreakdown(l,updates,{4:[{staff:'Example Staff',amount:1}]}),/metadata/);
});
