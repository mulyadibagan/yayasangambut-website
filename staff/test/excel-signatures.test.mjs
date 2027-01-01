import test from 'node:test';
import assert from 'node:assert/strict';
import {verifiedStages} from '../src/excel-signatures.mjs';
const owner='mulyadi@yayasangambut.org',finance='rienaprasiddha@yayasangambut.org';
const p=(action,actor_email=owner)=>({action,actor_email,created_at:'2027-01-01T10:00:00Z'});
test('PJUM follows verified roles, current submission and status',()=>{
 const events=[p('report_submit'),p('report_check',finance),p('report_approve')];
 const count=(status,e=events)=>verifiedStages('PJUM',{status,creator_email:owner},e).length;
 assert.equal(count('pjum_submitted'),1);
 assert.equal(count('pjum_checked'),2);
 assert.equal(count('closed'),3);
 assert.equal(count('pjum_returned'),0);
 assert.equal(count('closed',[...events,p('return')]),0);
 assert.equal(count('closed',[...events,p('report_submit')]),1);
 assert.equal(count('closed',[events[0],p('report_check'),events[2]]),1);
 assert.equal(count('closed',[p('report_submit',finance)]),0);
});
test('KPB signatures cannot precede review or survive withdrawal',()=>{
 const claim={applicant_email:owner,submitted_at:'2027-01-01',reviewed_by:finance,reviewed_at:'2027-01-02',approved_by:owner,approved_at:'2027-01-03'};
 const count=(status,extra={})=>verifiedStages('KPB',{...claim,status,...extra}).length;
 assert.equal(count('withdrawn'),0);
 assert.equal(count('returned'),0);
 assert.equal(count('submitted'),1);
 assert.equal(count('reviewed'),2);
 assert.equal(count('approved'),3);
 assert.equal(count('approved',{reviewed_at:'2026-12-31'}),1);
 assert.equal(count('approved',{approved_by:finance}),2);
});

import {checkPrimary} from '../src/excel-signatures.mjs';
import {createHash} from 'node:crypto';
test('main workbook keeps the same Drive identity, rejects conflicts and skips duplicates',()=>{
 const hash=b=>createHash('sha256').update(b).digest('hex');
 const out={fileId:'sheet',primaryName:'main.xlsx',base:Buffer.from('source'),bytes:Buffer.from('signed'),version:1};
 for(const kind of ['KPB','PJUM']){
  const meta={name:'main.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
   parents:['root'],appProperties:kind==='PJUM'?{ygAdvanceFile:'sheet',ygAdvanceRequest:'4'}:{ygClaim:'4',kind:'workbook'},
   etag:'v1',sha256Checksum:hash(out.base)};
  const check=extra=>checkPrimary({...meta,...extra},kind,4,out,'root');
  assert.equal(check({}),true);
  assert.equal(check({sha256Checksum:hash(out.bytes)}),false);
  for(const change of [{etag:null},{sha256Checksum:'other'},{appProperties:{}},{parents:[]},{trashed:true}])assert.throws(()=>check(change));
 }
});
