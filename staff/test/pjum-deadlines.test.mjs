import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {buildPlan,insertApproved,evidenceReady,phase,plan,remind,commit,runDeadlines} from '../src/pjum-deadlines.mjs';
import {schema} from '../src/finance-controls.mjs';
import {receiptChecks,receiptReviewKey} from '../src/pjum-evidence.mjs';
const start='2026-12-20T06:30:00.000Z',now=Date.parse(start),hr=3600000;
function fixture(gec=false){
 const id=gec?'3a225c65-206f-4082-9f85-0c5c73798c89':'b4397146-3c90-42a0-993e-289c778374a7';
 const project=gec?'YG':'APRIL',total=gec?29341793:46350000,actual=gec?29220413:21378700;
 const payment=gec?'2026:144':'2026:143',refund=gec?'2026:158':'2026:157',date='2026-12-20',paid_date='2026-11-25';
 const item={file_id:'pdf',page:1,date,receipt_no:'01',recipient:'Example',description:'Transportasi',subtotal:actual};
 const report={report_number:'01',report_date:date,total:actual,items:[item]};
 const row={id,submission:'event1',submittedAt:start,status:'pjum_submitted',version:2,paid_date,actual,total,payment_reference:'699038',report:JSON.stringify(report)};
 const files=[{id:'pdf',purpose:'pjum',filename:'bukti.pdf',pages:1},{id:'excel',purpose:'pjum',filename:'x.xlsx'},{id:'setoran',purpose:'settlement'}];
 const checks=receiptChecks(report,files,[{file_id:'pdf',page:1,result:{...item,amount:actual}}],paid_date);
 const data={report,checks,files,payload:{project_id:project},drive:{enabled:true,files:files.map(f=>({file_id:f.id,status:'archived',web_url:'link'}))},
 postedRefund:{date,bankId:refund,journalId:'JV2',amount:total-actual}};
 const rows=[{project,date:paid_date,debit:total*100,credit:0,id:payment,reference:'699038'},
 {project,date,debit:0,credit:(total-actual)*100,id:refund,reference:'42',description:'Sisa UM'}];
 const account='117 · Uang muka kegiatan',bank='1102 · Bank';
 const entries=rows.map((b,i)=>({project,bankId:b.id,date:b.date,source:'JV'+(i+1),posted:true,debit:i?bank:account,credit:i?account:bank,amount:b.debit+b.credit}));
 const u={id:'UM-WORKFLOW-'+id,paid:true,number:'02',amount:total*100,underReview:actual*100,refund:(total-actual)*100,
 reports:[{id:'PJUM-WORKFLOW-'+id,amount:actual*100,date,submitted:true,url:'/finance/advances?id='+id}]};
 const input={entries,documents:new Map(entries.map(x=>[x,new Set(['proof'])])),register:{projects:[{id:project,requests:[u]}]}};
 return {row,data,input,rows,run:()=>plan(row,data,[row],{rows},input,date)};
}
for(const gec of [false,true])test((gec?'GEC':'APRIL')+' approval requires complete evidence and unique journals',()=>{
 const {run,data,input}=fixture(gec);
 const decision=run();
 assert.equal(decision.line.amount,data.report.total*100);
 assert.equal(decision.line.credit,'117 · Uang muka kegiatan');
 data.checks.warnings=1;assert.equal(run(),undefined);data.checks.warnings=0;
 data.checks.rows[0].comparisons[0].status='Berbeda';assert.equal(run(),undefined);
 data.checks.rows[0].comparisons[0].status='Cocok';
 input.entries.push(decision.line);assert.equal(run(),undefined);
 input.entries.pop();input.entries.pop();assert.equal(run(),undefined);
});
function setup(row){
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE finance_settings(setting_key TEXT PRIMARY KEY,setting_value TEXT);
 CREATE TABLE yg_advance_requests(id TEXT PRIMARY KEY,version INTEGER,status TEXT,last_event TEXT,updated_at TEXT,note TEXT,settlement_reference TEXT,report TEXT,total INTEGER,actual INTEGER);
 CREATE TABLE yg_advance_events(id TEXT PRIMARY KEY,request_id TEXT,actor_email TEXT,action TEXT,version INTEGER,snapshot TEXT,created_at TEXT);
 CREATE TABLE yg_pjum_review_emails(id TEXT PRIMARY KEY,request_id TEXT,payload TEXT,next_attempt_at TEXT);`);
 schema.forEach(s=>db.exec(s));
 db.prepare("INSERT INTO yg_advance_requests(id,version,status,report,total,actual) VALUES (?,2,'pjum_submitted',?,?,?)").run(row.id,row.report,row.total,row.actual);
 db.prepare("INSERT INTO yg_advance_events(id,request_id,action,version,created_at) VALUES ('event1',?,'report_submit',1,?)").run(row.id,start);
 const DB={prepare(sql){const s=db.prepare(sql);let a=[];
 return {first:()=>s.get(...a),all:()=>({results:s.all(...a)}),bind(...args){a=args;return this},run:()=>({meta:s.run(...a)})}},
 batch(stmts){db.exec('BEGIN');try{const results=stmts.map(s=>s.run());db.exec('COMMIT');return results}catch(e){db.exec('ROLLBACK');throw e}}};
 return {db,DB};
}
test('24h once per submission, 48h atomic release and stale retries',async()=>{
 const {row,run}=fixture(),{db,DB}=setup(row);
 for(const [ms,value] of [[24*hr-1,0],[24*hr,24],[48*hr-1,24],[48*hr,48]])assert.equal(phase(start,now+ms),value);
 const count=()=>db.prepare('SELECT count(*) n FROM yg_pjum_review_emails').get().n;
 await runDeadlines({DB},now+24*hr-1);assert.equal(count(),0);
 await runDeadlines({DB},now+24*hr);await runDeadlines({DB},now+47*hr);assert.equal(count(),1);
 const at=new Date(now+48*hr).toISOString(),save=()=>commit(DB,row,run(),at,0,null);
 db.exec("CREATE TRIGGER deny BEFORE INSERT ON finance_settings BEGIN SELECT RAISE(ABORT,'lock'); END");
 await assert.rejects(save(),/lock/);db.exec('DROP TRIGGER deny');
 assert.equal(db.prepare('SELECT status FROM yg_advance_requests').get().status,'pjum_submitted');
 assert.equal(await save(),true);assert.equal(await save(),false);
 assert.equal(db.prepare('SELECT count(*) n FROM finance_settings').get().n,1);
 assert.equal(db.prepare('SELECT status FROM yg_advance_requests').get().status,'closed');
 assert.equal((await remind(DB,row,at)).meta.changes,0);
});
test('closed periods, new submission and early run block posting',async()=>{
 const {row,run}=fixture(),{db,DB}=setup(row),at=new Date(now+48*hr).toISOString();
 assert.equal(await commit(DB,row,run(),new Date(now+48*hr-1).toISOString(),0,null),false);
 db.exec("INSERT INTO yg_close(month,actor,stamp,total) VALUES ('2026-12','actor','date',1)");
 assert.equal(await commit(DB,row,run(),at,0,null),false);
 const fresh=setup(row);
 fresh.db.prepare("INSERT INTO yg_advance_events(id,request_id,action,version,created_at) VALUES ('new',?,'report_submit',2,?)").run(row.id,at);
 assert.equal(await commit(fresh.DB,row,run(),at,0,null),false);
 assert.equal((await remind(fresh.DB,row,at)).meta.changes,0);
});

test('48h accepts item-specific confirmation but blocks missing pages, amount conflicts and stale reviews',()=>{
 const {row,data}=fixture();
 const {report,files}=data;
 const item=report.items[0];
 const check=(ocr=[])=>{
  data.ocr=ocr;
  data.checks=receiptChecks(report,files,ocr,row.paid_date);
  return evidenceReady(row,data);
 };
 assert.equal(check(),false);
 report.receipt_reviews=[{index:0,key:receiptReviewKey(item),status:'matched',actor_email:'staff@example.org',created_at:start}];
 assert.equal(check(),true);
 const scan={file_id:'pdf',page:1,result:{amount:item.subtotal+1}};
 assert.equal(check([scan]),false);
 files[0].pages=2;
 assert.equal(check(),false);
 scan.page=2;scan.result={document_type:'spk'};
 assert.equal(check([scan]),true);
 item.recipient='Changed';
 assert.equal(check([scan]),false);
});

for(const gec of [false,true])test((gec?'GEC':'APRIL')+' archived refund with statement suffix and non-unique reference',async()=>{
 const {run,row,data,input,rows}=fixture(gec);
 const [paid,credit]=rows,u=input.register.projects[0].requests[0];
 paid.id+=':0';
 paid.reference=row.payment_reference=gec?'00699039':'00699038';
 input.entries[0].bankId=paid.id;
 credit.reference=gec?'26':'-';
 credit.description='TRANSFER';
 rows.push({...credit,id:'2026:90',credit:100});
 data.postedRefund.posting={setting_key:'journal_bank_posting:'+credit.id};
 u.settlements=[{kind:'refund',reportId:u.reports[0].id,amount:u.refund,date:credit.date,reference:credit.reference}];
 const decision=run();
 assert.equal(decision.reference,'MANDIRI:'+credit.id);
 assert.equal(decision.line.amount,row.actual*100);
 const {DB,db}=setup(row),save=()=>commit(DB,row,decision,new Date(now+72*hr).toISOString(),0,null);
 assert.equal(await save(),true);
 assert.equal(await save(),false);
 assert.equal(db.prepare("SELECT count(*) n FROM yg_advance_events WHERE action='report_approve'").get().n,1);
 assert.equal(db.prepare("SELECT count(*) n FROM finance_settings").get().n,1);
 rows.push({...credit,id:credit.id+':0'});assert.equal(run(),undefined);rows.pop();
 input.entries.push(decision.line);assert.equal(run(),undefined);input.entries.pop();
 u.settlements[0].amount++;assert.equal(run(),undefined);u.settlements[0].amount--;
 data.postedRefund.journalId='wrong';assert.equal(run(),undefined);data.postedRefund.journalId='JV2';
 delete data.postedRefund.posting;assert.equal(run(),undefined);
});

test('deadline diagnostics explain blocked rows without changing finance records',()=>{
 const {row,data,rows,input}=fixture();
 const diagnose=()=>{
  let reason;
  const before=JSON.stringify([row,data,rows,input]);
  assert.equal(plan(row,data,[row],{rows},input,'2026-12-23',s=>reason=s),undefined);
  assert.equal(JSON.stringify([row,data,rows,input]),before);
  return reason;
 };
 data.checks.unresolved=1;
 assert.match(diagnose(),/Kuitansi/);
 data.checks.unresolved=0;
 input.entries.pop();
 assert.match(diagnose(),/Jurnal pengembalian/);
 data.postedRefund=null;
 assert.match(diagnose(),/Bukti pengembalian/);
});

test('unverified supporting pages cannot clear the 48h evidence gate',async()=>{
 const {mapSupportingPages}=await import('../src/pjum-deadlines.mjs');
 for(const gec of [false,true]){
  const {row,data}=fixture(gec);
  const n=gec?13:22;
  data.report.items=Array.from({length:n},(_,i)=>({file_id:'pdf',receipt_no:String(i+1),page:i+1}));
  data.checks.unused=Array.from({length:gec?7:30},(_,i)=>({file_id:gec?'pdf':'old',page:i+(gec?14:1)}));
  let reads=0;
  const env={DB:{prepare:()=>({bind:()=>({all:()=>({results:[{id:'pdf',storage_key:'k'}]})})})},
   MEDIA:{get:()=>{reads++;return {arrayBuffer:()=>new Uint8Array([1,2,3]).buffer}}}};
  await mapSupportingPages(env,row,data);
  assert.equal(reads,1);assert.equal(data.supportingPages,undefined);
  data.checks.unused.push({file_id:'pdf',page:31});
  await mapSupportingPages(env,row,data);
  assert.equal(reads,1);assert.equal(data.supportingPages,undefined);
 }
});

test('closed director report requires matching proof and stops after posting',()=>{
 const {row,data,input,rows}=fixture();
 const u=input.register.projects[0].requests[0];
 const credit=rows[1];
 data.postedRefund.posting={setting_key:'journal_bank_posting:'+credit.id};
 u.settlements=[{kind:'refund',reportId:u.reports[0].id,amount:u.refund,date:credit.date,reference:credit.reference}];
 Object.assign(row,{status:'closed',settlement_reference:'MANDIRI:'+credit.id});
 Object.assign(u,{underReview:0,approved:row.actual*100});
 Object.assign(u.reports[0],{approved:true,workflowStatus:'closed',number:'01'});
 const run=()=>buildPlan(row,data,[row],{rows},input,'2026-12-25',msg=>{if(!u.checked)assert.fail(msg)},true);
 const {line}=run();
 u.checked=true;
 assert.equal(line.credit,'117 · Uang muka kegiatan');
 assert.equal(line.amount,row.actual*100);
 assert.equal(line.bankId,undefined);
 data.report.items[0].activity_code='APRIL-JASA-UM';
 assert.equal(run().line.debit,'522 · Beban jasa profesional');
 input.entries.push(line);
 assert.equal(run(),undefined);
 input.entries.pop();
 data.drive.files=[];
 assert.equal(run(),undefined);
});
test('director insert guards concurrent retries, stale version and closed period',()=>{
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE yg_advance_requests(id,version,status,actual,total,legacy_id);
 CREATE TABLE yg_advance_events(id,request_id,action,actor_email,version);
 CREATE TABLE finance_settings(setting_key TEXT PRIMARY KEY,setting_value);
 CREATE TABLE yg_close(month);
 CREATE TABLE yg_book_log(seq INTEGER);
 INSERT INTO yg_advance_requests VALUES('a',4,'closed',100,100,NULL);
 INSERT INTO yg_advance_events VALUES('e','a','report_approve','mulyadi@yayasangambut.org',4);
 INSERT INTO yg_close VALUES('2026-12');`);
 const run=(v=4)=>db.prepare(insertApproved).run('journal_pjum_posting:UM-WORKFLOW-a','[]','a',v,'e',0,null,'2026-12').changes;
 assert.equal(run(),0);
 db.exec('DELETE FROM yg_close');
 assert.equal(run(3),0);
 assert.equal(run(),1);
 assert.equal(run(),0);
 db.close();
});

test('Ariel reimbursement: explicit approval, single payment, two balanced recognition lines, no replay',async()=>{
 const {storeExcess}=await import('../src/pjum-deadlines.mjs');
 const {row,data,input,rows}=fixture(),date='2026-12-20',project='JPIK-GCI-2027';
 const total=55000000,actual=56000000,delta=100000000;
 Object.assign(row,{status:'closed',actual,total,settlement_reference:'12345678',approval_id:'approval'});
 const u=input.register.projects[0].requests[0];
 input.register.projects[0].id=project;
 Object.assign(u,{amount:total*100,underReview:0,approved:actual*100,refund:0,reimbursement:delta});
 const r=u.reports[0];
 Object.assign(r,{amount:u.approved,approved:true,workflowStatus:'closed',number:'01',approvalDate:date});
 u.settlements=[{kind:'reimbursement',reportId:r.id,amount:delta,date,reference:row.settlement_reference}];
 Object.assign(rows[0],{project,debit:u.amount});
 Object.assign(rows[1],{project,debit:delta,credit:0,reference:row.settlement_reference,description:'Penggantian JPIK'});
 input.entries.pop();Object.assign(input.entries[0],{project,amount:u.amount,requestId:u.id});
 data.payload={project_id:project,activity:'GCI-A dan GCI-B'};data.postedRefund=null;
 data.events=[{action:'settle',version:row.version,actor_email:'rienaprasiddha@yayasangambut.org',snapshot:{verifiedPostingV1:true,direction:'reimbursement',amount:1000000,reference:row.settlement_reference,date}}];
 data.report.total=actual;
 data.report.items=[5000000,50000000,1000000].map((subtotal,i)=>({...data.report.items[0],activity_code:'GCI-'+'ABC'[i],subtotal,page:i+1,receipt_no:'0'+(i+1)}));
 data.files[0].pages=3;
 data.checks=receiptChecks(data.report,data.files,data.report.items.map(item=>({...item,result:{...item,amount:item.subtotal}})),row.paid_date);
 const run=()=>buildPlan(row,data,[row],{rows},input,date,()=>{},true);
 assert.ok(evidenceReady(row,data));
 const decision=run();
 assert.deepEqual(decision.lines.map(x=>x.amount),[5500000000,100000000]);
 assert.equal(decision.lines[0].credit,input.entries[0].debit);
 assert.equal(decision.lines[1].credit,decision.bank.debit);
 assert.equal(decision.bank.amount,delta);
 assert.equal(decision.bank.credit,'1102 · Bank');
 assert.equal(plan(row,data,[row],{rows},input,date),undefined);
 rows.push({...rows[1],id:'2026:222'});assert.equal(run(),undefined);rows.pop();
 input.entries.push(decision.bank);assert.equal(run(),undefined);input.entries.pop();
 data.events[0].snapshot.amount=999999;assert.equal(run(),undefined);data.events[0].snapshot.amount=1000000;
 const proof=data.files.pop();assert.equal(run(),undefined);data.files.push(proof);
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE yg_advance_requests(id,version,status,actual,total,legacy_id);
 CREATE TABLE yg_advance_events(id,request_id,action,actor_email,version,snapshot);
 CREATE TABLE finance_settings(setting_key TEXT PRIMARY KEY,setting_value);
 CREATE TABLE yg_close(month);CREATE TABLE yg_book_log(seq INTEGER);
 INSERT INTO finance_settings VALUES('finance_bank_history_v1','raw'),('old','intact');
 INSERT INTO yg_close VALUES('2026-12');`);
 db.prepare("INSERT INTO yg_advance_requests VALUES(?,2,'closed',56000000,55000000,NULL)").run(row.id);
 db.prepare("INSERT INTO yg_advance_events VALUES('approval',?,'report_approve','mulyadi@yayasangambut.org',1,'{}')").run(row.id);
 db.prepare("INSERT INTO yg_advance_events VALUES('settle',?,'settle','rienaprasiddha@yayasangambut.org',2,?)").run(row.id,JSON.stringify(data.events[0].snapshot));
 const DB={prepare(sql){return {bind(...args){return ()=>({meta:db.prepare(sql).run(...args)})}}},batch(tasks){db.exec('BEGIN');try{const out=tasks.map(t=>t());db.exec('COMMIT');return out;}catch(e){db.exec('ROLLBACK');throw e;}}};
 const save=(raw='raw')=>storeExcess(DB,row,decision,0,null,raw,{posted:true});
 assert.equal(await save(),0);
 db.exec('DELETE FROM yg_close');
 assert.equal(await save('stale'),0);
 assert.equal(await save(),1);
 assert.equal(await save(),0);
 assert.equal(db.prepare("SELECT count(*) n FROM finance_settings WHERE setting_key LIKE 'journal_%'").get().n,2);
 assert.equal(db.prepare("SELECT setting_value FROM finance_settings WHERE setting_key='old'").get().setting_value,'intact');
 db.close();
});
