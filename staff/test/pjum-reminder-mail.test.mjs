import test from 'node:test';
import assert from 'node:assert/strict';
import {integrateFinance,savingGatheringAdvanceId} from '../src/finance-integration.mjs';
for(const [id,project,total,actual,mail,source] of [
 [savingGatheringAdvanceId,'YG',29341793,29220413,'1a20baddb66d2e8b','1a29d5fbf5260624'],
 ['b4397146-3c90-42a0-993e-289c778374a7','APRIL',46350000,21378700,'1a29d5fb46a86703','1a29d5fb46a86703']
])test(project+' reminder remains correspondence, not another PJUM',()=>{
 const row={id,seq:20,payload:{project_id:project},report:{report_date:'2026-12-20',items:[]},created_at:'2026-11-25',status:'pjum_submitted',actual,total};
 const copy={type:'PJUM',id:'MAIL-'+mail.toUpperCase(),sourceEmailId:source,status:'Dilaporkan ke Riena',amount:actual};
 const run=(extra={},change={})=>integrateFinance([{...copy,...extra}],[{...row,...change}],null);
 const result=run();
 assert.equal(result.records.find(r=>r.id===copy.id).archiveCopyOf,'PJUM-WORKFLOW-'+id);
 assert.equal(result.totals.pjumUnderReview,actual*100);
 assert.equal(result.totals.pjumApproved,0);
 assert.equal(result.totals.cashOut,0);
 for(const x of [run({sourceEmailId:'unrelated'}),run({status:'Disetujui'}),run({},{actual:actual-1})])
  assert.ok(x.warnings.some(w=>w.id===copy.id));
});
