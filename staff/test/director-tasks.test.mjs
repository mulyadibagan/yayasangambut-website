import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {directorTasks} from '../src/director-tasks.mjs';
test('Director queue uses current status, separate IDs across sources, no writes',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec(`
 CREATE TABLE yg_advance_requests(id,status,seq,created_at,payload,creator_name,total,actual,note,legacy_id);
 CREATE TABLE yg_expense_claims(id,status,claim_number,title,applicant_name,amount,applicant_email,attachments,submitted_at);
 CREATE TABLE yg_payroll_requests(id,period,creator_email,total,status,cancelled_at);
 INSERT INTO yg_advance_requests VALUES
 ('1','pjum_checked',3,'2026-12-01','{"activity":"APRIL Dayun","document_number":"03/YG-APRDYN/12/2026"}','A',162680000,162680000,'Sudah sesuai',NULL),
 ('2','checked',4,'2026-12-01','{"activity":"UM"}','B',20,NULL,NULL,NULL),
 ('3','pjum_submitted',5,'2026-12-01','{}','C',30,NULL,NULL,NULL);
 INSERT INTO yg_expense_claims VALUES (1,'reviewed',1,'A','B',3,'a','{}','2026-12-31T18:00:00Z'),(2,'approved',2,'B','C',4,'b','{}','2027-01-02');
 INSERT INTO yg_payroll_requests VALUES (1,'2026-12','a',5,'submitted',NULL),(2,'2026-11','a',7,'submitted','2026');
 `);
 const env={DB:{prepare:q=>db.prepare(q),batch:qs=>qs.map(q=>({results:q.all()}))}};
 const user={role:'admin',email:'mulyadi@yayasangambut.org'};
 const run=()=>directorTasks(env,user,(_,p)=>p.document_number,7);
 assert.deepEqual(await directorTasks({}, {...user,disabled:true}),[]);
 for(let i=0;i<2;i++){
  const rows=await run();
  assert.deepEqual(rows.map(r=>r.id),['advance-1','advance-2','claim-1','payroll-1']);
  assert.ok(rows[2].title.includes('KPB 01/2027'));
  assert.match(rows[0].title,/PJUM 03.*APRIL Dayun/);
  assert.equal(rows[0].total,162680000);
  assert.equal(rows[0].href,'/finance/advances?id=1&view=review');
 }
 db.exec("UPDATE yg_advance_requests SET status='closed';UPDATE yg_expense_claims SET status='paid';UPDATE yg_payroll_requests SET status='approved'");
 assert.deepEqual(await run(),[]);
 db.close();
});