import {identify,matchDocument,postingBatch} from '../src/bank-collective.mjs';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
const db=new DatabaseSync(':memory:');
const env={DB:{prepare:s=>({bind:(...args)=>()=>db.prepare(s).all(...args)})}};
db.exec(`
CREATE TABLE yg_payroll_requests(id,version,total,status,period,cancelled_at,last_event,updated_at);
CREATE TABLE yg_advance_requests(id,version,total,status,paid_date,payment_reference,last_event,updated_at);
CREATE TABLE yg_payroll_payments(id,request_id,paid_date,source_account,reference,amount,allocations,proof_ids,bank_entry_id,notes,actor_email,created_at);
CREATE TABLE finance_settings(setting_key PRIMARY KEY,setting_value);
CREATE TABLE yg_payroll_events(id,request_id,actor_email,action,version,snapshot,created_at);
CREATE TABLE yg_advance_events(id,request_id,actor_email,action,version,snapshot,created_at);
INSERT INTO yg_payroll_requests VALUES('p',2,100,'approved','2026-12',NULL,NULL,NULL);
INSERT INTO yg_advance_requests VALUES('a',3,50,'approved',NULL,NULL,NULL,NULL);
`);
const rows=['Gaji Pengurus YG Desember 2026 CA Cash Withdrawal 123456','UM targeted coaching 2 CA Overbooking SA 123457'].map((description,i)=>({status:'new',date:'2026-12-29',description,debit:i?50:100}));
const docs=[{id:'p',version:2,total:100,status:'approved',period:'2026-12',created_at:'2026-12-25',items:JSON.stringify([{name:'A',net:100}])},{id:'a',version:3,status:'approved',from:'2026-12-24',amount:50,project:'APRIL',number:'04',title:'Targeted Coaching 2 – Example'}];
const plans=rows.map((row,index)=>{
 const doc=matchDocument(row,identify(row),docs,x=>x);
 assert.throws(()=>matchDocument(row,identify(row),docs.concat(docs),x=>x));
 assert.throws(()=>matchDocument(row,identify(row),docs.map(d=>({...d,status:'draft'})),x=>x));
 return {row,doc:{...doc,version:docs[index].version},index};
});
const history={rows:rows.map((r,i)=>({date:r.date,id:'2026:'+i+':0',debit:r.debit*100,credit:0}))};
function run(){
 db.exec('BEGIN');
 try{for(const f of postingBatch(env,{email:'test@example.invalid'},plans,'test',history))f();db.exec('COMMIT');}
 catch(e){db.exec('ROLLBACK');throw e;}
}
const count=t=>db.prepare('SELECT count(*) n FROM '+t).get().n;
plans[1].doc.version=1;
assert.throws(run);
assert.equal(count('yg_payroll_payments'),0);
plans[1].doc.version=3;
run();
assert.throws(run);
assert.equal(count('yg_payroll_payments'),1);
assert.equal(count('finance_settings'),2);
assert.equal(count('yg_advance_events'),1);
assert.equal(db.prepare('SELECT status FROM yg_advance_requests').get().status,'disbursed');
db.close();
