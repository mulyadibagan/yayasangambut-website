import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {notifyPayrollSubmission} from '../src/payroll-submission.mjs';

test('only current Finance submissions notify once, without payroll details',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE yg_payroll_requests(id,period,last_event,version,status,cancelled_at,submitted_at);
 CREATE TABLE yg_payroll_events(id,request_id,version,action,actor_email,snapshot);
 CREATE TABLE finance_settings(setting_key,setting_value);
 INSERT INTO finance_settings VALUES ('webhook_url','https://script.google.com/macros/s/test/exec'),('webhook_secret','test');
 INSERT INTO yg_payroll_requests VALUES ('r','2026-12','e',12,'submitted',NULL,'2026-12-28T03:20:25Z');
 INSERT INTO yg_payroll_events VALUES ('e','r',12,'submitted','finance','{"submitted_by":"finance"}');`);
 const receipts=new Map(), sent=[];
 const env={PAYROLL_FINANCE_EMAIL:'finance',MEDIA:{head:k=>receipts.has(k),put:(k,v)=>receipts.set(k,v)},
 DB:{prepare(sql){let args=[];return {bind(...a){args=a;return this},all(){return {results:db.prepare(sql).all(...args)}}}}}};
 const send=async(_,opts)=>{const m=JSON.parse(opts.body);sent.push(m);return Response.json({submissionSent:true,event:m.event})};
 await notifyPayrollSubmission(env,'r',send);
 await notifyPayrollSubmission(env,null,send);
 assert.deepEqual(sent,[{action:'sendPayrollSubmission',period:'2026-12',event:'e',requestId:'r',webhookSecret:'test'}]);
 receipts.clear();
 for(const change of ["status='returned'","status='submitted',version=13","version=12,cancelled_at='now'"]){
  db.exec('UPDATE yg_payroll_requests SET '+change);
  await notifyPayrollSubmission(env,null,send);
 }
 db.exec("UPDATE yg_payroll_requests SET cancelled_at=NULL; UPDATE yg_payroll_events SET actor_email='director'");
 await notifyPayrollSubmission(env,null,send);
 assert.equal(sent.length,1);
 db.close();
});
