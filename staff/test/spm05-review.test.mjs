import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewReports} from '../src/finance-pjum-review.mjs';
const id='a06763dc-b158-4942-a4cc-2f6ef64e30b1',number='05/YG_SPMCLS/11/2026',amount=8616000000;
function run({extra=[],change={},request={},proof=true,payment={},warnings=[]}={}){
 const report={id:'PJUM-WORKFLOW-'+id,number,amount,approved:true,date:'2026-12-22',workflowStatus:'closed',url:'/finance/advances?id='+id,...change};
 const r={id:'MAIL-1A1D94484560204D',number,amount,approved:amount,refund:0,paid:true,reports:[report],...request};
 const e={date:'2026-11-16',project:'SPMCLS',amount,posted:true,bankId:'2026:136',source:'JV-M-9427fc90-0dbc-4371-bd9d-1432b464f5d0',credit:'1102 · Bank',debit:'117 · Uang muka kegiatan',...payment};
 return reviewReports({register:{projects:[{id:'SPMCLS',requests:[r]}],warnings},entries:[e,...extra],documents:new Map(proof?[[e,new Set(['proof'])]]:[])})[0];
}
test('SPM 05 proposes only expense against advance, replay has no new line',()=>{
 const {line}=run();
 assert.equal(line.debit,'5201 · Beban kegiatan program');
 assert.equal(line.credit,'117 · Uang muka kegiatan');
 assert.equal(line.amount,amount);
 assert.deepEqual(line.relatedMovements,['2026:136']);
 assert.equal(line.bankId,undefined);
 assert.equal(run({extra:[{...line,posted:true}]}).line,undefined);
});
test('SPM 05 blocks incomplete, changed or repeated sources',()=>{
 for(const bad of [{proof:false},{change:{workflowStatus:'settlement'}},{change:{url:null}},{request:{paid:false}},{request:{refund:1}},{payment:{posted:false}},{payment:{amount:1}},{payment:{source:'other'}},{extra:[{bankId:'2026:136'}]},{extra:[{credit:'117 · Uang muka kegiatan',amount,project:'SPMCLS'}]},{warnings:[{id:'PJUM-WORKFLOW-'+id}]}])
 assert.ok(!run(bad)?.line,JSON.stringify(bad));
});
