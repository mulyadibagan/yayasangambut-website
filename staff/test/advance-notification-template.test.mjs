import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import {queuePjumSubmissionEmail,queueUmApprovalEmail} from '../src/pjum-review-email.mjs';

test('UM and PJUM emails to Riena use the confirmed amounts and review links',()=>{
 const messages=[],props=new Map();
 const env={DB:{prepare(){return {bind(...args){return JSON.parse(args[1]);}};}}};
 const context=vm.createContext({
  LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k),setProperty:(k,v)=>props.set(k,v)})},
  GmailApp:{sendEmail:(...args)=>messages.push(args)}
 });
 vm.runInContext(readFileSync(new URL('../integrations/PjumReviewNotifications.gs',import.meta.url),'utf8'),context);
 const id='00000000-0000-4000-8000-000000000001';
 const row={id,total:46350000,report:JSON.stringify({total:21378700,report_number:'PJUM 01'})};
 const um=queueUmApprovalEmail(env,row,id,'2026-12-20');
 const pjum=queuePjumSubmissionEmail(env,row,id,'2026-12-20');
 assert.equal(context.sendPjumReview_(um).sent,true);
 assert.equal(context.sendPjumReview_(pjum).sent,true);
 assert.equal(context.sendPjumReview_(pjum).sent,true);
 assert.equal(messages.length,2);
 for(const [, , body] of messages){
  assert.match(body,/^Yth\. Bu Riena,/);
  assert.ok(body.includes('Nominal UM: Rp46.350.000'));
  assert.ok(body.includes('Tautan pemeriksaan:'));
 }
 assert.ok(messages[1][2].includes('Realisasi PJUM: Rp21.378.700'));
 assert.ok(messages[1][2].includes('Sisa UM: Rp24.971.300'));
 assert.ok(messages[1][2].includes('&view=review'));
});
