import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {financeTasks,financeNotifications} from '../src/finance-notifications.mjs';
const finance={email:'rienaprasiddha@yayasangambut.org'};
test('Finance queue follows the next action, isolates donations and never changes records',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE yg_advance_requests(id PRIMARY KEY,status,seq,created_at,payload,creator_name,total,actual,note,legacy_id,report);
 CREATE TABLE yg_expense_claims(id PRIMARY KEY,status,claim_number,title,applicant_name,amount,applicant_email);
 CREATE TABLE yg_donations(id,seq,payload,updated_at);
 INSERT INTO yg_donations VALUES('a',1,'{"donor":"Example","amount":123}',datetime('now'));
 INSERT INTO yg_advance_requests VALUES('1','submitted',11,'2026-12-30','{"project_id":"JPIK-GCI-2027","document_number":"01/YG_JPIK-GCI-2027/12/2026","activity":"A dan B"}','Zamharir',55000000,56000000,NULL,NULL,'{"report_number":"PJ-01"}');
 INSERT INTO yg_expense_claims VALUES(1,'submitted',2,'Biaya','Staf',100,'staff@example.org'),
 (2,'submitted',3,'Sendiri','Riena',110,'rienaprasiddha@yayasangambut.org'),
 (3,'approved',4,'Operasional','Staf',120,'staff@example.org'),
 (4,'paid',5,'Selesai','Staf',130,'staff@example.org'),
 (5,'reviewed',6,'Direktur','Staf',140,'staff@example.org');
 ALTER TABLE yg_expense_claims ADD COLUMN submitted_at TEXT DEFAULT '2026-12-31T18:00:00Z';
 ALTER TABLE yg_expense_claims ADD COLUMN attachments TEXT DEFAULT '{}';
 UPDATE yg_expense_claims SET submitted_at='2027-12-31T18:00:00Z',
 attachments='{"firstSubmittedAt":"2026-12-31T18:00:00Z"}' WHERE id=1;`);
 const env={DB:{prepare(sql){let args=[];return {bind(...values){args=values;return this;},all(){return {results:db.prepare(sql).all(...args)}}}},batch(list){return list.map(s=>s.all())}}};
 const read=()=>financeTasks(env,finance,(_,p)=>p.document_number,7);
 const update=(state,actual=56000000)=>db.prepare('UPDATE yg_advance_requests SET status=?,actual=?').run(state,actual);
 db.exec('PRAGMA query_only=ON');
 const initial=await read();
 assert.deepEqual(initial.map(r=>r.actionLabel),['Periksa UM','Periksa KPB','Bayar KPB']);
 assert.equal(initial[0].total,55000000);
 assert.match(initial[0].title,/01\/YG_JPIK-GCI-2027\/12\/2026/);
 assert.equal(initial[1].number,'KPB 01/2027');
 assert.equal(initial[2].number,'KPB 03/2027');
 assert.equal(initial[1].href,'/finance/advances/claims/1#rincian');
 assert.deepEqual(await read(),initial);
 assert.deepEqual((await financeNotifications(env,finance)).map(i=>i.kind),['donation']);
 db.exec('PRAGMA query_only=OFF');
 for(const [stage,action,amount] of [['approved','Cairkan UM',55000000],['pjum_submitted','Periksa PJUM',56000000],['settlement','Bayar selisih',1000000]]){
  update(stage);const tasks=await read();
  assert.equal(tasks.length,3);assert.equal(new Set(tasks.map(t=>t.id)).size,3);
  assert.equal(tasks[0].actionLabel,action);assert.equal(tasks[0].total,amount);
  assert.equal(tasks[0].href,'/finance/advances?id=1&view='+(stage==='approved'?'um':'review'));
 }
 update('settlement',54000000);
 assert.equal((await read())[0].actionLabel,'Periksa pengembalian');
 for(const stage of ['draft','returned','checked','disbursed','pjum_checked','closed','cancelled']){
  update(stage);assert.equal((await read()).length,2);
 }
 db.close();
});
test('Director, staff and disabled Finance do not receive the Finance queue',async()=>{
 for(const u of [{email:'mulyadi@yayasangambut.org',role:'admin'},{email:'zamharier@yayasangambut.org'},{...finance,disabled:true},null])
  assert.deepEqual(await financeTasks({},u),[]);
});
