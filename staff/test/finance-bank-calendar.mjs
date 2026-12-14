import test from 'node:test';
import assert from 'node:assert/strict';
import {integrateFinance} from '../src/finance-integration.mjs';
const um={type:'UM',id:'group',project:'ARC3',amount:135670000,status:'Dicairkan',bankAmount:135670000,bankStatus:'Cocok',bankDate:'5 Mei 2026'};
const one={type:'PJUM',id:'one',parentUmId:'group',project:'ARC3',status:'Disetujui',submittedAt:'20 Mei 2026',
 advanceAmount:71860000,actualAmount:71650000,bankAmount:210000,bankStatus:'Cocok',sourceVerifiedReturn:true,bankDate:'20 Mei 2026'};
const two={...one,id:'two',advanceAmount:63810000,actualAmount:63791500,bankAmount:18500,bankDate:'2 Jun 2026'};
function preview(bankDate){
 return integrateFinance([um,{...one,bankDate},two],[],{rows:[]}).projects[0].requests[0];
}
test('grouped bank dates do not supply an approval date',()=>{
 const r=preview(one.bankDate);
 assert.equal(r.paymentDate,'2026-05-05');
 assert.deepEqual(r.settlements.map(x=>x.date),['2026-05-20','2026-06-02']);
 assert.equal(r.outstanding,0);
 assert.equal(r.refund,22850000);
 assert.ok(r.reports.every(x=>x.approvalDate===null));
 assert.equal(one.bankDate,'20 Mei 2026');
});
test('Indonesian bank dates respect calendar days and preserve timestamps',()=>{
 for(const [input,expected] of [['31 Apr 2026',null],['29 Februari 2024','2024-02-29'],['29 Feb 2026',null],['1 Agu 2026','2026-08-01'],['03 OKT 2026','2026-10-03'],['1 Desember 2026','2026-12-01'],['2026-05-19T19:00:00Z','2026-05-19T19:00:00Z'],[null,null]])
  assert.equal(preview(input).settlements[0].date,expected);
});
