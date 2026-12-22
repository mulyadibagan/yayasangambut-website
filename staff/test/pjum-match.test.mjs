import {runDeadlines} from '../src/pjum-deadlines.mjs';
import {install} from '../src/finance-controls.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {integrateFinance} from '../src/finance-integration.mjs';
import {reconcileAdvanceDisbursements} from '../src/advances.mjs';
const date='2026-01-02',project='ARC3';
const um={id:'u',type:'UM',project,advanceAmount:100,bankAmount:100,bankStatus:'Cocok',bankDate:date,bankReference:'000123'};
const report={id:'p',type:'PJUM',project,parentUmId:'u',status:'Dilaporkan ke Riena',submissionVerified:true,advanceAmount:100,actualAmount:100,documentUrl:'https://drive.google.com/file/d/test/view',submittedAt:date};
const bank={id:'2026:1:0',year:'2026',debit:10000,credit:0,project,reference:'123',date};
const result=(r={},rows=[bank],extra=[])=>integrateFinance([um,{...report,...r},...extra],[],{rows}).totals;
test('archive approvals re-evaluate on corrected evidence and do not mutate sources',()=>{
 assert.equal(result().pjumApproved,10000);
 assert.equal(report.status,'Dilaporkan ke Riena');
 for(const patch of [{submissionVerified:false},{status:'Perlu Revisi'},{status:'Draf'},{documentUrl:null},{project:'PPCF'},{actualAmount:101},{actualAmount:99},{advanceAmount:90},{submittedAt:'2099-01-01'}])assert.equal(result(patch).pjumApproved,0);
 for(const patch of [{reference:'xyz'},{dateIssue:true},{date:'2026-01-01'},{project:'PPCF'},{debit:9900}])assert.equal(result({},[{...bank,...patch}]).pjumApproved,0);
 assert.equal(result({},[bank,{...bank,id:'2026:2:0'}]).pjumApproved,0);
 assert.equal(result({},[bank],[{...report,id:'copy'}]).pjumApproved,0);
});
test('a refund must match the exact amount, project, date and reference',()=>{
 const r={actualAmount:80,bankStatus:'Cocok',bankDate:date,bankAmount:20,bankReference:'R-1'};
 const refund={...bank,id:'2026:3:0',debit:0,credit:2000,description:'Sisa UM',reference:'R-1'};
 assert.equal(result(r,[bank,refund]).pjumApproved,8000);
 assert.equal(result(r,[bank,refund]).outstanding,0);
 for(const patch of [{credit:1999},{dateIssue:true},{description:'Donasi'},{project:'PPCF'}])assert.equal(result(r,[bank,{...refund,...patch}]).pjumApproved,0);
});
test('automatic workflow approval is recorded once, as system, only after matching receipts',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE finance_settings(setting_key TEXT,setting_value TEXT);
 CREATE TABLE yg_advance_requests(id TEXT,seq INTEGER,version INTEGER,status TEXT,report TEXT,payload TEXT,actual INTEGER,total INTEGER,paid_date TEXT,payment_reference TEXT,last_event TEXT,updated_at TEXT,note TEXT,created_at TEXT);
 CREATE TABLE yg_advance_files(id TEXT,request_id TEXT,purpose TEXT,filename TEXT,mime TEXT,size INTEGER,pages INTEGER,actor_email TEXT,created_at TEXT,storage_key TEXT);
 CREATE TABLE yg_advance_ocr(request_id TEXT,file_id TEXT,page INTEGER,result TEXT,created_at TEXT);
 CREATE TABLE yg_advance_events(id TEXT,request_id TEXT,actor_email TEXT,action TEXT,version INTEGER,snapshot TEXT,created_at TEXT);`);
 const env={DB:{prepare(sql){const bind=(...args)=>({first:()=>db.prepare(sql).get(...args),all:()=>({results:db.prepare(sql).all(...args)}),run:()=>({meta:db.prepare(sql).run(...args)})});return {...bind(),bind}},batch:xs=>xs.map(x=>x.run())}};
 const item={file_id:'file',page:1,receipt_no:'K1',description:'Transport',recipient:'Test',subtotal:100,date};
 db.prepare("INSERT INTO finance_settings VALUES('finance_bank_history_v1',?)").run(JSON.stringify({rows:[bank]}));
 db.prepare("INSERT INTO yg_advance_requests VALUES('a',20,1,'pjum_submitted',?,?,100,100,?,'123',NULL,NULL,NULL,'2026-01-01')").run(JSON.stringify({items:[item],total:100,report_date:date,report_number:'01'}),JSON.stringify({project_id:project}),date);
 db.exec("INSERT INTO yg_advance_files VALUES('file','a','pjum','bukti.pdf','application/pdf',200,1,'staff',NULL,'x')");
 db.exec(`ALTER TABLE yg_advance_requests ADD COLUMN settlement_reference TEXT;
 CREATE TABLE yg_pjum_review_emails(id TEXT PRIMARY KEY,request_id TEXT,payload TEXT,next_attempt_at TEXT);
 CREATE TABLE yg_advance_drive(file_id TEXT,request_id TEXT,status TEXT,web_url TEXT,error TEXT);
 INSERT INTO yg_advance_files VALUES('excel','a','pjum','laporan.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',200,NULL,'staff',NULL,'y');
 INSERT INTO yg_advance_drive VALUES('file','a','archived','https://drive.google.com/file/d/pdf',NULL),('excel','a','archived','https://docs.google.com/spreadsheets/d/excel',NULL);
 INSERT INTO yg_advance_events VALUES('submit1','a','staff','report_submit',1,'{}','2026-01-02T00:00:00.000Z');`);
 env.FINANCE_DRIVE_FOLDER_ID='dir';env.APP_ORIGIN='https://example.org';
 const paid={bankId:bank.id,source:'JV1',project,posted:true,date,amount:10000,debit:'117 · Uang muka kegiatan',credit:'1102 · Bank'};
 const read=()=>({rows:[bank],entries:[paid],documents:new Map([[paid,new Set(['proof'])]]),register:{projects:[{id:project,requests:[
  {id:'UM-WORKFLOW-a',paid:true,amount:10000,underReview:10000,refund:0,reports:[{id:'PJUM-WORKFLOW-a',submitted:true,amount:10000,date,url:'/finance/advances?id=a'}]}
 ]}]}});
 const tick=h=>runDeadlines(env,Date.parse(date)+h*3600000,install,read);
 const run=()=>reconcileAdvanceDisbursements(env);
 await run();
 assert.equal(db.prepare('SELECT status FROM yg_advance_requests').get().status,'pjum_submitted');
 db.prepare("INSERT INTO yg_advance_ocr VALUES('a','file',1,?,NULL)").run(JSON.stringify({...item,amount:100}));
 await run();await run();await tick(47);
 assert.equal(db.prepare('SELECT status FROM yg_advance_requests').get().status,'pjum_submitted');
 await tick(48);await tick(49);
 assert.equal(db.prepare('SELECT status FROM yg_advance_requests').get().status,'closed');
 assert.equal(db.prepare("SELECT count(*) n FROM finance_settings WHERE setting_key GLOB 'journal_pjum_posting:*'").get().n,1);
 const events=db.prepare("SELECT * FROM yg_advance_events WHERE action='report_approve'").all();
 assert.equal(events.length,1);assert.equal(events[0].actor_email,'bank-reconciliation@system.invalid');
 assert.deepEqual(JSON.parse(events[0].snapshot).refs,['2026:1']);
});

test('one payment cannot authorize two different reports or a split allocation',()=>{
 const copy={...um,id:'u2'};
 const other={...report,id:'p2',parentUmId:'u2',documentUrl:report.documentUrl+'2'};
 assert.equal(result({},[bank],[copy,other]).pjumApproved,0);
 assert.equal(result({},[{...bank,debit:11000}]).pjumApproved,0);
});
test('a linked bank return must have the exact index and amount',()=>{
 const refund={...bank,id:'2026:3:0',debit:0,credit:2000,description:'Sisa UM',reference:'99101'};
 const link={index:3,umId:'u',pjumId:'p',project,reference:'99101',amount:20};
 const run=links=>integrateFinance([um,{...report,actualAmount:80}],[],{rows:[bank,refund],verifiedReturns:links}).totals;
 assert.equal(run([link]).pjumApproved,8000);
 assert.equal(run([{...link,index:4}]).pjumApproved,0);
 assert.equal(run([link,{...link,umId:'other'}]).pjumApproved,0);
});

import {archiveCopyKey,reviewedArchiveLinks,parseAllocation,allocationSignature} from '../src/pjum-match.mjs';
test('split cheque and staged payout require complete, current director allocations',async()=>{
 const rows=[{...bank,debit:15000},{...bank,id:'2026:2:0',debit:5000,reference:'456'},
  {...bank,id:'2026:3:0',credit:1000,debit:0,reference:'789'}];
 const sources=[{...um,documentNumber:'U1'},report,{...um,id:'v',documentNumber:'U2'},
  {...report,id:'q',parentUmId:'v',actualAmount:90,documentUrl:'https://drive.google.com/file/d/another/view'}];
 const line='ARC3|U2|50|90|2026-01-03|https://drive.google.com/file/d/abcdefghijklmn2/view|2026:3';
 const notes=['ARC3|U1|100|100|2026-01-03|https://drive.google.com/file/d/abcdefghijklmn1/view|-\n'+line,line].map((text,i)=>{
  const parts=parseAllocation(text,[rows[i]],x=>x);
  return {bankId:'2026:'+(i+1),text,parts,at:'2026-01-04',evidence:allocationSignature([rows[i]],parts,rows)};
 });
 const run=(allocations=notes,bankRows=rows,records=sources)=>integrateFinance(records,[],{rows:bankRows,allocations}).totals.pjumApproved;
 assert.equal(run(),19000);
 const archiveFolderUrl='https://drive.google.com/drive/folders/syntheticFolder123';
 const numbered=sources.map(r=>r.id==='q'?{...r,documentNumber:'R2',archiveFolderUrl,documentUrl:notes[1].parts[0].url}:r);
 const copy={id:'reply',type:'PJUM',title:'Re: Report',sourceEmailId:'mail',archiveFolderUrl,project,
  documentUrl:numbered[3].documentUrl+'?usp=sharing'};
 const withReply=integrateFinance([...numbered,copy],[],{rows,allocations:notes});
 assert.equal(withReply.totals.pjumApproved,19000);
 assert.deepEqual(withReply.records.find(r=>r.id==='q').autoApproval.emailCopies,['reply']);
 assert.equal(withReply.records.find(r=>r.id==='reply').autoApproval,undefined);
 for(const patch of [{parentUmId:'another'},{workflowId:'w'},{documentNumber:'R3'},{amount:91},{bankReference:'789'},
  {status:'Disetujui'},{status:'Perlu Revisi'},{archiveFolderUrl:null},{project:'PPCF'},{sourceEmailId:null}]){
  assert.equal(run(notes,rows,[...numbered,{...copy,...patch}]),0);
 }
 const mail={...copy,id:'MAIL-123ABC',sourceEmailId:'123abc',submissionVerified:true,project:'Unclassified'};
 const projectKey=x=>x, keys=new Set([await archiveCopyKey(mail,numbered[3],projectKey)]);
 const reconcile=async (patch={},verified=keys)=>{
  const data=[...numbered,{...mail,...patch}];
  const reviewedLinks=await reviewedArchiveLinks(data,projectKey,verified);
  return integrateFinance(data,[],{rows,allocations:notes,reviewedLinks});
 };
 for(let i=0;i<2;i++){
  const joined=await reconcile();
  assert.equal(joined.records.find(r=>r.id===mail.id).archiveCopyOf,'q');
  assert.equal(joined.records.find(r=>r.id==='q').sourceEmailId,mail.sourceEmailId);
  assert.equal(joined.warnings.some(w=>w.id===mail.id),false);
  assert.equal(joined.totals.pjumApproved,19000);
  assert.equal(joined.totals.refundVerified,1000);
  assert.equal(joined.totals.cashOut,20000);
  assert.equal(joined.projects.flatMap(p=>p.requests.flatMap(u=>u.reports)).length,2);
  assert.equal(mail.archiveCopyOf,undefined);
 }
 assert.equal((await reconcile({},new Set())).totals.pjumApproved,0);
 for(const patch of [{parentUmId:'other'},{archiveFolderUrl:null},{actualAmount:89},{status:'Disetujui'},
   {documentNumber:'different'},{bankStatus:'Cocok'},{bankAmount:10},{sourceEmailId:'other'},{workflowId:'another'}]){
  assert.equal((await reconcile(patch)).totals.pjumApproved,0);
 }
 const legacy=sources.map(r=>r.type==='UM'?{...r,advanceAmount:null,amount:100}:r);
 assert.equal(run(notes,rows,legacy),19000);
 const ledger=legacy.map(r=>r.id==='q'?{...r,advanceAmount:null,balance:10}:r);
 assert.equal(run(notes,rows,ledger),19000);
 for(const patch of [{amount:null},{amount:99},{amount:'1e2'},{advanceAmount:99},{advanceAmount:100,amount:101}]){
  assert.equal(run(notes,rows,legacy.map(r=>r.id==='v'?{...r,...patch}:r)),0);
 }
 for(const patch of [{balance:null},{balance:11},{advanceAmount:101},{actualAmount:null}]){
  assert.equal(run(notes,rows,ledger.map(r=>r.id==='q'?{...r,...patch}:r)),0);
 }
 const missing=sources.map(r=>r.id==='q'?{...r,documentUrl:null}:r);
 const linked=integrateFinance(missing,[],{rows,allocations:notes});
 assert.equal(linked.totals.pjumApproved,19000);
 assert.equal(linked.records.find(r=>r.id==='q').documentUrl,notes[1].parts[0].url);
 assert.equal(missing.find(r=>r.id==='q').documentUrl,null);
 assert.equal(run([],rows,missing),0);
 assert.equal(run(notes,rows,missing.map(r=>r.id==='q'?{...r,submissionVerified:false}:r)),0);
 assert.ok(integrateFinance(missing,[],{rows,allocations:notes.slice(0,1)}).allocationIssues.some(x=>x.bank==='2026:1'&&x.reason.includes('U2')));
 assert.equal(run(notes.slice(0,1)),0);
 assert.equal(run([...notes,{...notes[1],text:'CABUT',parts:[],at:'2026-01-05'}]),0);
 assert.equal(run(notes,rows.map(b=>b.credit?{...b,reference:'changed'}:b)),0);
 assert.equal(run(notes,rows,sources.map(r=>r.id==='q'?{...r,status:'Perlu Revisi'}:r)),0);
 assert.equal(parseAllocation(line,[rows[0]],x=>x),null);
});
