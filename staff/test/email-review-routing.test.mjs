import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {reviewMessageId,queuePjumSubmissionEmail} from '../src/pjum-review-email.mjs';
const target='rienaprasiddha@yayasangambut.org',other='person@example.org',source='abcdef1234567890';
const id='10000000-0000-4000-8000-000000000010';
const scripts=['EmailReview','PjumReviewNotifications','ExpenseClaimNotifications'].map(n=>readFileSync(new URL('../integrations/'+n+'.gs',import.meta.url),'utf8')).join('\n');
test('exact message identifier only',()=>{
 assert.equal(reviewMessageId('https://mail.google.com/mail/u/0/#all/'+source),source);
 assert.equal(reviewMessageId('https://example.org/'+source),null);
 assert.equal(reviewMessageId(''),'');
});
for(const kind of ['KPB','PJUM'])for(const [label,to,cc,count] of [
 ['to','Riena <'+target.toUpperCase()+'>','',0],['cc',other,target,0],['both',target,target,0],['missing headers','','',0],['absent',other,'x'+target,1]
])test(kind+' '+label+' including retry',()=>{
 const sent=[],props=new Map(),ctx=vm.createContext({
 GmailApp:{getMessageById:key=>({getId:()=>key,getTo:()=>to,getCc:()=>cc}),sendEmail:(...args)=>sent.push(args)},
 LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},
 PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k),setProperty:(k,v)=>props.set(k,v)})}
 });
 vm.runInContext(scripts,ctx);
 const env={DB:{prepare:()=>({bind:(...args)=>JSON.parse(args[1])})}};
 const p=kind==='KPB'?{action:'notifyEmailReview',kind,sourceEmailId:source,recipient:target,actor:'user@yayasangambut.org',decision:'submit',notificationKey:'kpb:1:submit',requestId:1,number:'KPB 1',amount:1000}
 :queuePjumSubmissionEmail(env,{id,total:1500,report:JSON.stringify({total:1000,report_number:'01'})},id,'2026-01-01',source);
 for(let i=0;i<2;i++){
  const result=ctx.notifyEmailReview_(p);
  assert.equal(result.ok,label!=='missing headers');
  if(result.ok&&!count)assert.equal(result.skipped,true);
 }
 assert.equal(sent.length,count);
 if(count){assert.equal(sent[0][0],target);assert.match(sent[0][2],/^Yth. Bu Riena,/);}
});

test('approval emails are distinct from review and delivered at most once after a lost response',()=>{
 const sent=[],props=new Map([['YG_KPB_3_submit','sent'],['YG_KPB_3_review','sent']]);
 const ctx=vm.createContext({
  GmailApp:{sendEmail:(...args)=>sent.push(args),search:()=>[{getMessages:()=>[{getPlainBody:()=>sent[0][2]}]}]},
  LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k),setProperty:(k,v)=>props.set(k,v)})}
 });
 vm.runInContext(scripts,ctx);
 const p={requestId:3,notificationKey:'kpb:3:approve',decision:'approve',number:'KPB 7',
  actor:'mulyadi@yayasangambut.org',recipient:target,amount:10000};
 assert.equal(ctx.sendExpenseClaimUpdate_({...p,recipient:p.actor}).ok,false);
 assert.equal(ctx.sendExpenseClaimUpdate_({...p,actor:target}).ok,false);
 assert.equal(ctx.sendExpenseClaimUpdate_(p).sent,true);
 props.set('YG_KPB_3_approve','sending');
 assert.equal(ctx.sendExpenseClaimUpdate_(p).sent,true);
 assert.equal(ctx.sendExpenseClaimUpdate_(p).sent,true);
 assert.equal(sent.length,1);
 assert.equal(sent[0][0],target);
 assert.match(sent[0][1],/KPB 7 disetujui/);
 assert.match(sent[0][2],/claims\/3#rincian/);
});

test('annual resubmission delivers once per revision even after original submission',()=>{
 const sent=[],props=new Map([['YG_KPB_3_submit','sent']]);
 const ctx=vm.createContext({
  GmailApp:{sendEmail:(...args)=>sent.push(args),search:()=>[]},
  LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k),setProperty:(k,v)=>props.set(k,v)})}
 });
 vm.runInContext(scripts,ctx);
 const p={requestId:3,notificationKey:'kpb:3:submit:11111111-2222-4333-8444-555555555555',decision:'submit',number:'KPB 01/2027',
  actor:'mulyadi@yayasangambut.org',recipient:target,amount:10000};
 for(const key of ['kpb:3:submit:bad','kpb:2:submit'])assert.equal(ctx.sendExpenseClaimUpdate_({...p,notificationKey:key}).ok,false);
 for(let i=0;i<2;i++)assert.equal(ctx.sendExpenseClaimUpdate_(p).notificationKey,p.notificationKey);
 assert.equal(sent.length,1);
 assert.equal(sent[0][0],target);
 assert.ok(sent[0][1].includes('KPB 01/2027 diajukan ulang'));
});
