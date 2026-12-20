import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {queueUmReview} from '../src/pjum-review-email.mjs';
const source=readFileSync(new URL('../integrations/UmReview.gs',import.meta.url),'utf8');
const target='rienaprasiddha@yayasangambut.org',other='staff@example.org';
const id='00000000-0000-4000-8000-000000000001';
for(const [title,to,cc,expected] of [
 ['To',target,'',0],['CC',other,'Riena <'+target.toUpperCase()+'>',0],
 ['both',target,target,0],['absent',other,'x'+target,1],['unknown','','',0],['app','','',1]
])test('UM review '+title+' with replay',()=>{
 const db=new DatabaseSync(':memory:');
 db.exec('create table yg_advance_requests(id text primary key,seq,created_at,total,payload,last_event,status);');
 db.exec(readFileSync(new URL('../migrations/0049_pjum_review_emails.sql',import.meta.url),'utf8'));
 const payload={document_number:'01/YG_EX/01/26'};
 if(title!=='app')payload.emailIntake={sourceEmailId:'abc123456789abcd'};
 db.prepare("insert into yg_advance_requests values(?,1,'2026-01-01',10000,?,'evt','submitted')").run(id,JSON.stringify(payload));
 const env={DB:{prepare:sql=>({bind:(...args)=>db.prepare(sql).run(...args)})}};
 for(const event of ['wrong','evt','evt'])queueUmReview(env,id,event,'2026-01-01');
 const rows=db.prepare('select * from yg_pjum_review_emails').all();
 assert.equal(rows.length,1);
 const p=JSON.parse(rows[0].payload),sent=[],props=new Map();
 const ctx=vm.createContext({LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},
 PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k),setProperty:(k,v)=>props.set(k,v)})},
 GmailApp:{getMessageById:key=>({getId:()=>key,getTo:()=>to,getCc:()=>cc}),sendEmail:(...args)=>sent.push(args)}});
 vm.runInContext(source,ctx);
 for(let i=0;i<2;i++){
  const result=ctx.notifyUmReview_(p);
  assert.equal(result.ok,title!=='unknown');
  if(result.ok)assert.equal(result.skipped,expected===0);
 }
 assert.equal(sent.length,expected);
 if(expected){
  assert.equal(sent[0][0],target);
  assert.ok(sent[0][2].startsWith('Yth. Bu Riena,'));
  assert.ok(sent[0][2].includes('Rp10.000'));
  assert.ok(sent[0][2].includes('/finance/advances?id='+id));
 }
 assert.equal(db.prepare('select status from yg_advance_requests').get().status,'submitted');
 db.close();
});
