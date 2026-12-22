import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
// The advance workflow does not call HTML sanitization. Isolate that unrelated
// dependency so these API tests can also run in a dependency-free checkout.
const hook=registerHooks({resolve(specifier,context,next){if(specifier==='sanitize-html')return {url:'data:text/javascript,export default function(){throw Error("Sanitizer must not be used in advance API tests");}',shortCircuit:true};return next(specifier,context);}});
const {advancesRoute,advanceInput,advanceAccess,syncPaidAdvances}=await import('../src/advances.mjs');
hook.deregister();
const origin='https://staff.yayasangambut.org',prefix='/finance/advances/api';
const users={director:{id:'mul',name:'Mulyadi',email:'mulyadi@yayasangambut.org',role:'admin'},finance:{id:'riena',name:'Riena',email:'rienaprasiddha@yayasangambut.org',role:'staff'},staff:{id:'ariel',name:'Zamharir',email:'zamharier@yayasangambut.org',role:'editor'},other:{id:'other',name:'Other',email:'other@yayasangambut.org',role:'admin'}};
const sample={project:'Proyek uji',activity:'Kegiatan uji',location:'Riau',start:'2026-11-01',end:'2026-11-02',items:[{description:'Perjalanan',quantity:2,days:2,unit:'orang',rate:250000}],notes:''};
function setup(){const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON; CREATE TABLE users(id TEXT PRIMARY KEY);');for(const u of Object.values(users))db.prepare('INSERT INTO users VALUES(?)').run(u.id);db.exec(readFileSync(new URL('../migrations/0044_advance_requests.sql',import.meta.url),'utf8'));db.exec(readFileSync(new URL('../migrations/0046_pjum_evidence.sql',import.meta.url),'utf8'));db.exec(readFileSync(new URL('../migrations/0049_pjum_review_emails.sql',import.meta.url),'utf8'));db.exec('CREATE TABLE finance_transactions(id TEXT,amount INTEGER);INSERT INTO finance_transactions VALUES(\'old\',123);');const objects=new Map();const env={APP_ORIGIN:origin,DB:{prepare(sql){let args=[];return {bind(...values){args=values;return this;},async first(){return db.prepare(sql).get(...args)||null;},async all(){return {results:db.prepare(sql).all(...args)};},async run(){return {meta:{changes:Number(db.prepare(sql).run(...args).changes)}};}};},async batch(statements){db.exec('BEGIN');try{const r=[];for(const s of statements)r.push(await s.run());db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}}},MEDIA:{async put(k,b){objects.set(k,b);},async get(k){return objects.has(k)?{body:objects.get(k)}:null;},async delete(k){objects.delete(k);}}};return {env,db,objects};}
async function call(env,user,path='',method='GET',data){return advancesRoute(new Request(origin+prefix+path,{method,headers:{Origin:origin,'Content-Type':'application/json'},...(data?{body:JSON.stringify(data)}:{})}),env,users[user]);}
const body=async r=>r.json();
async function reject(fn,status){await assert.rejects(fn,e=>e.status===status);}
async function upload(env,user,row,purpose,pages=1){const {PDFDocument}=await import('pdf-lib');const pdf=await PDFDocument.create();const fixtureDate=new Date('2026-11-01T00:00:00Z');pdf.setCreationDate(fixtureDate);pdf.setModificationDate(fixtureDate);for(let i=0;i<pages;i++)pdf.addPage();const proof=await pdf.save();const r=await advancesRoute(new Request(origin+prefix+'/'+row.id+'/files?'+new URLSearchParams({purpose,name:'bukti.pdf',version:row.version}),{method:'POST',headers:{Origin:origin},body:proof}),env,users[user]);return r.json();}

test('PDF preview stays private and inline only when requested; default download remains available',async()=>{
 const {env}=setup();let row=await body(await call(env,'staff','','POST',sample));row=await upload(env,'staff',row,'um');const path='/'+row.id+'/files/'+row.files[0].id;
 const preview=await call(env,'staff',path+'?preview=1');assert.equal(preview.status,200);assert.match(preview.headers.get('Content-Disposition'),/^inline;/);assert.equal(preview.headers.get('Content-Type'),'application/pdf');assert.match(preview.headers.get('Cache-Control'),/private/);
 const download=await call(env,'staff',path);assert.match(download.headers.get('Content-Disposition'),/^attachment;/);
 await reject(()=>call(env,'other',path+'?preview=1'),403);
});
test('only the three named active accounts can submit; volume arithmetic is server-owned',()=>{for(const who of ['director','finance','staff'])assert.equal(advanceAccess(users[who]),true);assert.equal(advanceAccess(users.other),false);assert.equal(advanceAccess({...users.staff,disabled:1}),false);assert.equal(advanceInput({...sample,total:1}).total,1000000);assert.throws(()=>advanceInput({...sample,items:[{...sample.items[0],quantity:-1}]}));assert.throws(()=>advanceInput({...sample,end:'2026-10-01'}));});
async function approvedFixture(){
 const {env,db,objects}=setup();let row=await body(await call(env,'staff','','POST',sample));assert.equal(row.total,1000000);assert.match(row.number,/^UM-20\d{2}-\d{5}$/);const id=row.id;
 assert.equal((await body(await call(env,'director'))).length,1);assert.equal((await body(await call(env,'finance'))).length,1);
 await reject(()=>call(env,'other','/'+id),403);await reject(()=>call(env,'staff','/'+id+'/approve','POST',{version:row.version}),403);
 row=await body(await call(env,'staff','/'+id+'/submit','POST',{version:row.version}));
 await reject(()=>call(env,'director','/'+id+'/approve','POST',{version:row.version}),409);
 row=await body(await call(env,'finance','/'+id+'/check','POST',{version:row.version}));row=await body(await call(env,'director','/'+id+'/approve','POST',{version:row.version}));
 const approvalEmail=JSON.parse(db.prepare("SELECT payload FROM yg_pjum_review_emails WHERE request_id=? AND json_extract(payload,'$.action')='sendUmApproval'").get(id).payload);
 assert.equal(approvalEmail.action,'sendUmApproval');assert.equal(approvalEmail.requestId,id);assert.match(approvalEmail.notificationKey,/^um:/);
 await reject(()=>call(env,'director','/'+id+'/approve','POST',{version:row.version}),409);
 assert.equal(db.prepare('SELECT count(*) AS total FROM yg_pjum_review_emails WHERE request_id=?').get(id).total,2);
 await reject(()=>call(env,'finance','/'+id+'/disburse','POST',{version:row.version,date:'2026-11-01',reference:'BANK-1'}),400);
 row=await upload(env,'finance',row,'payment');row=await body(await call(env,'finance','/'+id+'/disburse','POST',{version:row.version,date:'2026-11-01',reference:'BANK-1'}));
 assert.equal(row.status,'disbursed');const before=row.version;
 row=await body(await call(env,'staff','/'+id+'/report','POST',{version:row.version,items:[{...sample.items[0],rate:200000,date:'2026-11-01',receipt_no:'1',recipient:'Penerima uji'}]}));assert.equal(row.actual,800000);
 await reject(()=>call(env,'staff','/'+id+'/report','POST',{version:before,items:[]}),409);
 await reject(()=>call(env,'staff','/'+id+'/report_submit','POST',{version:row.version}),400);
 row=await upload(env,'staff',row,'pjum');const duplicate=await advancesRoute(new Request(origin+prefix+'/'+row.id+'/files?'+new URLSearchParams({purpose:'pjum',name:'bukti.pdf',version:row.version}),{method:'POST',headers:{Origin:origin},body:[...objects.values()].at(-1)}),env,users.staff);const same=await duplicate.json();assert.equal(same.version,row.version);assert.equal(same.files.length,row.files.length);row=await body(await call(env,'staff','/'+id+'/report','POST',{version:row.version,items:row.report.items.map(i=>({...i,file_id:row.files.find(f=>f.purpose==='pjum').id,page:1})),notes:'Kuitansi diperiksa manual oleh Finance.'}));row=await reviewFixture(env,'staff',row);await reject(()=>call(env,'staff','/'+id+'/report_submit','POST',{version:row.version}),400);row=await upload(env,'staff',row,'settlement');row=await body(await call(env,'staff','/'+id+'/report_submit','POST',{version:row.version}));
 const submission=JSON.parse(db.prepare("SELECT payload FROM yg_pjum_review_emails WHERE request_id=? AND json_extract(payload,'$.action')='sendPjumSubmission'").get(id).payload);
 assert.equal(submission.recipient,users.finance.email);assert.equal(submission.requestId,id);
 assert.match(submission.notificationKey,/^pjum:/);
 row=await body(await call(env,'finance','/'+id+'/report_check','POST',{version:row.version,evidence_reviewed:true,note:'Bukti dan tanda tangan telah diperiksa.'}));assert.deepEqual(db.prepare('SELECT payload FROM yg_pjum_review_emails WHERE request_id=?').all(id).map(r=>JSON.parse(r.payload).action).sort(),['notifyUmReview','sendPjumReview','sendPjumSubmission','sendUmApproval']);row=await body(await call(env,'director','/'+id+'/report_approve','POST',{version:row.version}));assert.equal(row.status,'settlement');
 row=await upload(env,'finance',row,'settlement');await reject(()=>call(env,'finance','/'+id+'/settle','POST',{version:row.version,date:'2026-11-02',reference:'RETURN-1',amount:1}),400);
 return {env,db,objects,id,row};
}
test('end-to-end UM, PJUM and refund with finance review, immutable evidence and audit',async()=>{
 let {env,db,objects,id,row}=await approvedFixture();
 row=await body(await call(env,'finance','/'+id+'/settle','POST',{version:row.version,date:'2026-11-02',reference:'RETURN-1',amount:200000}));assert.equal(row.status,'closed');assert.equal(row.files.length,3);assert.equal(row.events.length,row.version);assert.equal(db.prepare('SELECT amount FROM finance_transactions').get().amount,123);
 await reject(()=>upload(env,'staff',row,'pjum'),403);
});
test('director and finance can create their own UM; author identity cannot be spoofed and staff cannot see others',async()=>{
 const {env}=setup();for(const who of ['director','finance']){let row=await body(await call(env,who,'','POST',{...sample,creator:users.staff.id}));assert.equal(row.creator,users[who].id);assert.equal((await body(await call(env,'staff'))).length,0);await reject(()=>call(env,'staff','/'+row.id),403);row=await body(await call(env,who,'/'+row.id+'/submit','POST',{version:row.version}));await reject(()=>call(env,'director','/'+row.id+'/approve','POST',{version:row.version}),409);}
 const row=await body(await call(env,'staff','','POST',sample));await reject(()=>advancesRoute(new Request(origin+prefix+'/'+row.id+'/submit',{method:'POST',headers:{Origin:'https://evil.example'},body:JSON.stringify({version:row.version})}),env,users.staff),403);
});

test('legacy link is unique, keeps the original amount and never creates bank transactions or a new budget allocation',async()=>{
 const {env,db}=setup();db.exec('ALTER TABLE users ADD COLUMN email TEXT;ALTER TABLE users ADD COLUMN name TEXT;ALTER TABLE users ADD COLUMN disabled INTEGER DEFAULT 0;');for(const u of Object.values(users))db.prepare('UPDATE users SET email=?,name=? WHERE id=?').run(u.email,u.name,u.id);
 db.exec('CREATE TABLE finance_requests(id TEXT,type TEXT,amount INTEGER,project TEXT,status TEXT,documentNumber TEXT,bankDate TEXT,bankStatus TEXT,bankAmount INTEGER,title TEXT,applicant TEXT);CREATE TABLE finance_settings(setting_key TEXT PRIMARY KEY,setting_value TEXT)');
 db.prepare('INSERT INTO finance_requests VALUES(?,?,?,?,?,?,?,?,?,?,?)').run('archive-10','UM',55200000,'ARC3','Dicairkan','10/YG_ARC3/10/2026','5 Okt 2026','Cocok',55200000,'4.1 Community Based Protection Termin 2','Mulyadi');
 await reject(()=>call(env,'staff','/legacy'),403);
 await reject(()=>call(env,'director','/legacy','POST',{id:'archive-10',owner_email:users.director.email,paid_date:'2026-10-05',reference:'OLD-BANK',owner_email:users.staff.email}),400);
 const data={id:'archive-10',owner_email:users.director.email,paid_date:'2026-10-05',reference:'OLD-BANK',confirm_existing_payment:true};
 await reject(()=>call(env,'finance','/pjum_resolve','POST',{um_number:'10/YG_ARC3/10/2026'}),403);const a=await body(await call(env,'director','/pjum_resolve','POST',{um_number:'10/YG_ARC3/10/2026'})),b=await body(await call(env,'director','/legacy','POST',data));assert.equal(a.id,b.id);assert.equal((await body(await call(env,'director','/pjum_resolve','POST',{um_number:'10/YG_ARC3/10/2026'}))).id,a.id);assert.equal(a.total,55200000);assert.equal(a.status,'disbursed');assert.deepEqual(a.payload.allocations,[]);assert.equal(a.number,'10/YG_ARC3/10/2026');assert.equal(db.prepare('SELECT COUNT(*) AS n FROM finance_transactions').get().n,1);
 const proof=await upload(env,'director',a,'pjum');let row=await body(await call(env,'director','/'+a.id+'/report','POST',{version:proof.version,report_date:'2099-11-16',items:[{date:'2026-11-15',description:'Honor patroli',recipient:'Penerima',receipt_no:'1',file_id:proof.files[0].id,page:1,quantity:1,times:1,days:1,unit:'orang',rate:55200000}],notes:'Bukti diperiksa manual.'}));
 await reject(()=>call(env,'director','/'+row.id+'/report_submit','POST',{version:row.version}),400);
 row=await body(await call(env,'director','/'+row.id+'/report','POST',{version:row.version,report_date:'2026-11-15',items:row.report.items,notes:'Bukti diperiksa manual.'}));
 row=await reviewFixture(env,'director',row);
 const submission={version:row.version,sourceEmailId:'abc123456789abcd'};
 row=await body(await call(env,'director','/'+row.id+'/report_submit','POST',submission));
 await reject(()=>call(env,'director','/'+row.id+'/report_submit','POST',submission),409);
 const notices=db.prepare("SELECT payload FROM yg_pjum_review_emails WHERE request_id=?").all(row.id);
 assert.equal(notices.length,1);
 assert.equal(JSON.parse(notices[0].payload).sourceEmailId,submission.sourceEmailId);
 assert.equal(JSON.parse(notices[0].payload).action,'notifyEmailReview');
 await reject(()=>call(env,'finance','/'+row.id+'/report_check','POST',{version:row.version}),400);
 assert.equal(row.status,'pjum_submitted');assert.equal(db.prepare('SELECT amount FROM finance_transactions').get().amount,123);
});

test('batch OCR persists three page results once, rejects foreign evidence and reuses successful page reads',async()=>{
 const {env,db}=setup();let row=await body(await call(env,'director','','POST',sample));db.prepare("UPDATE yg_advance_requests SET status='disbursed' WHERE id=?").run(row.id);row=await body(await call(env,'director','/'+row.id));row=await upload(env,'director',row,'pjum',3);const fid=row.files[0].id,version=row.version;
 await reject(()=>call(env,'director','/'+row.id+'/scan','POST',{version,pages:[{file_id:fid,page:1},{file_id:'other',page:2}]}),400);assert.equal(db.prepare('SELECT COUNT(*) AS n FROM yg_advance_ocr').get().n,0);
 row=await body(await call(env,'director','/'+row.id+'/scan','POST',{version,pages:[1,2,3].map(page=>({file_id:fid,page}))}));assert.equal(row.version,version+1);assert.equal(row.ocr.length,3);assert.equal(row.status,'disbursed');assert.equal(row.actual,null);
 db.prepare("UPDATE yg_advance_ocr SET result=?").run(JSON.stringify({receipt_no:"1",receipt_number_engine:"header-crop-v1"}));const stable=row.version;row=await body(await call(env,'director','/'+row.id+'/scan','POST',{version:stable,pages:[1,2,3].map(page=>({file_id:fid,page}))}));assert.equal(row.version,stable);
 db.prepare("UPDATE yg_advance_ocr SET result='{}' WHERE page=1").run();row=await body(await call(env,'director','/'+row.id+'/scan','POST',{version:stable,pages:[{file_id:fid,page:1}]}));assert.equal(row.version,stable+1);
 await reject(()=>call(env,'director','/'+row.id+'/scan','POST',{version:row.version,pages:[{file_id:fid,page:4}]}),400);assert.equal(db.prepare('SELECT amount FROM finance_transactions').get().amount,123);
});

test('OCR persists its page when the draft changes just before the OCR commit',async()=>{
 const {env,db}=setup();
 let row=await body(await call(env,'director','','POST',sample));
 db.prepare("UPDATE yg_advance_requests SET status='disbursed' WHERE id=?").run(row.id);
 row=await upload(env,'director',row,'pjum');
 const batch=env.DB.batch;
 let conflicted=false;
 env.DB.batch=async statements=>{
  if(!conflicted){
   conflicted=true;
   db.prepare("UPDATE yg_advance_requests SET version=version+1,note='Perubahan serentak' WHERE id=?").run(row.id);
  }
  return batch(statements);
 };
 const scanned=await body(await call(env,'director','/'+row.id+'/scan','POST',{version:row.version,pages:[{file_id:row.files[0].id,page:1}]}));
 assert.equal(scanned.ocr.length,1);
 assert.equal(scanned.version,row.version+2);
 assert.equal(scanned.status,'disbursed');
 assert.equal(db.prepare('SELECT note FROM yg_advance_requests WHERE id=?').get(row.id).note,'Perubahan serentak');
});

async function reviewFixture(env,who,row){const item=row.report.items[0];row=await body(await call(env,who,'/'+row.id+'/scan','POST',{version:row.version,pages:[{file_id:item.file_id,page:item.page}]}));assert.equal(row.status,'pjum_draft');const other=who==='finance'?'director':'finance';await reject(()=>call(env,other,'/'+row.id+'/receipt_review','POST',{version:row.version,index:0,status:'matched'}),403);await reject(()=>call(env,who,'/'+row.id+'/receipt_review','POST',{version:row.version,index:0,status:'needs_fix',note:'Perlu koreksi'}),400);await reject(()=>call(env,who,'/'+row.id+'/receipt_review','POST',{version:row.version,index:0,status:'needs_fix',fields:['invalid'],note:'Perlu koreksi'}),400);row=await body(await call(env,who,'/'+row.id+'/receipt_review','POST',{version:row.version,index:0,status:'needs_fix',fields:['receipt_no'],note:'Nomor perlu diperbaiki'}));assert.equal(row.checks.unresolved,1);assert.deepEqual(row.checks.rows[0].manual.fields,['receipt_no']);assert.equal(row.status,'pjum_draft');const stale=row.version;row=await body(await call(env,who,'/'+row.id+'/receipt_review','POST',{version:row.version,index:0,status:'matched'}));assert.equal(row.checks.unresolved,0);assert.equal(row.checks.rows[0].manual.actor_email,users[who].email);assert.equal(row.ocr[0].result.error!==undefined,true);await reject(()=>call(env,who,'/'+row.id+'/receipt_review','POST',{version:stale,index:0,status:'matched'}),409);return row;}

test('reporter can attach refund proof to own draft, including optional zero balance; it never changes expenditure',async()=>{
 const {env,db}=setup();let row=await body(await call(env,'staff','','POST',sample));
 db.prepare("UPDATE yg_advance_requests SET status='disbursed',paid_date='2026-11-01' WHERE id=?").run(row.id);
 row=await body(await call(env,'staff','/'+row.id));
 row=await body(await call(env,'staff','/'+row.id+'/report','POST',{version:row.version,items:[{...sample.items[0],rate:200000,date:'2026-11-01',receipt_no:'1',recipient:'Penerima'}]}));
 const jpeg=(await import('jpeg-js')).default.encode({data:new Uint8Array(40*40*4).fill(255),width:40,height:40},80).data;
 const send=(who,bytes,name='pengembalian.jpg')=>advancesRoute(new Request(origin+prefix+'/'+row.id+'/files?'+new URLSearchParams({purpose:'settlement',name,version:row.version}),{method:'POST',headers:{Origin:origin},body:bytes}),env,users[who]);
 await reject(()=>send('director',jpeg),403);
 await reject(()=>send('staff',new TextEncoder().encode('%PDF-invalid'),'bukti.pdf'),400);
 const actual=row.actual,total=row.total;
 row=await body(await send('staff',jpeg));
 assert.equal(row.actual,actual);assert.equal(row.total,total);assert.equal(row.status,'pjum_draft');
 assert.equal(row.files.at(-1).purpose,'settlement');assert.equal(row.files.at(-1).mime,'image/jpeg');
 const preview=await call(env,'finance','/'+row.id+'/files/'+row.files.at(-1).id+'?preview=1');assert.match(preview.headers.get('Content-Disposition'),/^inline/);
 db.prepare("UPDATE yg_advance_requests SET actual=total WHERE id=?").run(row.id);
 row=await body(await send('staff',jpeg));assert.equal(row.actual,row.total);
});


test('bank reconciliation changes status and logs one event without posting a journal',async()=>{
 const {env,db}=setup();
 db.exec('CREATE TABLE finance_settings(setting_key TEXT PRIMARY KEY,setting_value TEXT)');
 const entry={index:1,date:'2025-01-15',description:'CK 990011 UM 01/YG_P/01/25',debit:100,credit:0,balance:50,allocations:[{bucket:'P',amount:-100}]};
 const raw=JSON.stringify({closing:{asOf:'2025-01-15',entries:[entry]}});
 db.prepare('INSERT INTO finance_settings VALUES(?,?)').run('finance_bank_history_v1',raw);
 db.prepare("INSERT INTO yg_advance_requests(id,creator,creator_email,creator_name,status,payload,total,last_event,created_at,updated_at) VALUES('one','mul','test@example.org','Test','submitted',?,100,'old','2025-01-01','2025-01-01')").run(JSON.stringify({project_id:'P',document_number:'01/YG_P/01/2025'}));
 await syncPaidAdvances(env);await syncPaidAdvances(env);
 const r=db.prepare("SELECT * FROM yg_advance_requests WHERE id='one'").get();
 assert.deepEqual([r.status,r.paid_date,r.payment_reference,r.version],['disbursed','2025-01-15','00990011',2]);
 const events=db.prepare('SELECT action,snapshot FROM yg_advance_events').all();
 assert.equal(events.length,1);assert.equal(events[0].action,'disburse');
 assert.equal(JSON.parse(events[0].snapshot).previousStatus,'submitted');
 assert.equal(db.prepare('SELECT setting_value FROM finance_settings').get().setting_value,raw);
 assert.equal(db.prepare('SELECT count(*) n FROM finance_transactions').get().n,1);
});

test("approved PJUM closes once against the original bank posting",async()=>{
 const {env,db,id,row}=await approvedFixture();
 const {reconcileAdvanceDisbursements}=await import('../src/advances.mjs');
 db.exec("CREATE TABLE finance_settings(setting_key TEXT PRIMARY KEY,setting_value TEXT); CREATE TABLE yg_advance_drive(request_id TEXT,file_id TEXT,status TEXT,web_url TEXT,error TEXT)");
 db.prepare("UPDATE yg_advance_requests SET payload=json_set(payload,'$.project_id','SPM-CLS') WHERE id=?").run(id);
 env.FINANCE_DRIVE_FOLDER_ID='test';
 const proof=row.files.find(f=>f.purpose==='settlement');
 db.prepare("INSERT INTO yg_advance_drive VALUES (?,?,'archived','proof-url',NULL)").run(id,proof.id);
 const bank={year:2026,id:'2026:97',date:'2026-11-02',project:'SPM-CLS',credit:20000000,debit:0,reference:'REF-97'};
 const {financeProject}=await import('../src/finance-integration.mjs');
 const note={bankId:bank.id,source:'journal-97',kind:'manual-bank',posted:true,date:bank.date,project:financeProject(bank.project),amount:bank.credit,debit:'1102 · Bank',credit:'117 · Uang muka kegiatan',reports:[{number:'Bukti pembayaran',url:'proof-url'}]};
 const put=(k,v)=>db.prepare('INSERT OR REPLACE INTO finance_settings VALUES(?,?)').run(k,JSON.stringify(v));
 put('journal_bank_posting:97',note);
 const state=()=>db.prepare('SELECT status FROM yg_advance_requests WHERE id=?').get(id).status;
 for(const invalid of [[{...bank,credit:1}],[{...bank,project:'OTHER'}],[bank,{...bank,id:'2026:98'}]]){
  put('finance_bank_history_v1',{rows:invalid});await reconcileAdvanceDisbursements(env);assert.equal(state(),'settlement');
 }
 put('finance_bank_history_v1',{rows:[bank]});
 const ledger=()=>db.prepare('SELECT * FROM finance_settings ORDER BY setting_key').all();
 const beforeClose=ledger();
 await reconcileAdvanceDisbursements(env);await reconcileAdvanceDisbursements(env);
 assert.equal(state(),'closed');assert.deepEqual(ledger(),beforeClose);
 assert.equal(db.prepare("SELECT count(*) n FROM yg_advance_events WHERE action='settle'").get().n,1);
});
test('three receipt pages share one PDF download and parse',async()=>{
 const {PDFDocument}=await import('pdf-lib');
 const {scanBatch}=await import('../src/pjum-evidence.mjs');
 const pdf=await PDFDocument.create();for(let i=0;i<3;i++)pdf.addPage();
 const bytes=await pdf.save();let reads=0,loads=0;
 const original=PDFDocument.load;
 PDFDocument.load=(...args)=>{loads++;return original.apply(PDFDocument,args)};
 try{
  const env={MEDIA:{async get(){reads++;return {arrayBuffer:async()=>bytes.buffer}}}};
  const results=await scanBatch(env,[1,2,3].map(page=>({file_id:'a',file:{storage_key:'a',mime:'application/pdf'},page})));
  assert.deepEqual(results.map(r=>r.page),[1,2,3]);assert.equal(reads,1);assert.equal(loads,1);
  assert.ok(results.every(r=>r.result.error));
 }finally{PDFDocument.load=original}
});

async function queuedFixture(){
 const {env,db}=setup();
 let row=await body(await call(env,'director','','POST',sample));
 db.prepare("UPDATE yg_advance_requests SET status='disbursed' WHERE id=?").run(row.id);
 row=await upload(env,'director',row,'pjum',4);
 const file_id=row.files[0].id;
 const items=[1,2,3,4].map(page=>({file_id,page,receipt_no:String(page),date:'2026-11-01',subtotal:100,description:'Transport'}));
 db.prepare("UPDATE yg_advance_requests SET status='pjum_draft',report=?,actual=400 WHERE id=?").run(JSON.stringify({items,total:400}),row.id);
 const path='/'+row.id+'/receipt_job';
 const start=()=>call(env,'director',path,'POST',{start:true,version:row.version}).then(body);
 return {env,db,row,path,start,file_id};
}
test('receipt queue survives browser exit, preserves successful pages and emits one event per batch',async()=>{
 const {resumeReceiptJobs}=await import('../src/receipt-queue.mjs');
 const {env,db,row,start,path,file_id}=await queuedFixture();
 await reject(()=>call(env,'finance',path,'POST',{start:true,version:row.version}),403);
 const existing=JSON.stringify({amount:100,date:'2026-11-01',recipient:'Staf',receipt_no:'1'});
 db.prepare('INSERT INTO yg_advance_ocr VALUES(?,?,?,?,?)').run(row.id,file_id,1,existing,'2026-01-01');
 const progress=await start();assert.equal(progress.done,1);assert.equal(progress.total,4);
 await Promise.all([resumeReceiptJobs(env),resumeReceiptJobs(env)]);
 await resumeReceiptJobs(env);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM yg_advance_ocr').get().n,4);
 assert.equal(db.prepare('SELECT result FROM yg_advance_ocr WHERE page=1').get().result,existing);
 assert.equal(db.prepare("SELECT COUNT(*) n FROM yg_advance_events WHERE action='receipt_read'").get().n,1);
 assert.equal(db.prepare('SELECT amount FROM finance_transactions').get().amount,123);
 assert.equal(db.prepare('SELECT status FROM yg_advance_requests').get().status,'pjum_draft');
});
test('queue never modifies submitted reports or stale page mappings',async()=>{
 const {resumeReceiptJobs}=await import('../src/receipt-queue.mjs');
 for(const change of ["status='pjum_submitted'","report=json_set(report,'$.items[0].page',9)"]){
  const {env,db,start}=await queuedFixture();await start();
  db.exec('UPDATE yg_advance_requests SET '+change);
  await resumeReceiptJobs(env);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM yg_advance_ocr').get().n,0);
 }
});
test('one retry for partial or malformed model output, no replacement of existing fields',async()=>{
 const {scanBatch}=await import('../src/pjum-evidence.mjs');
 const pages=[{file_id:'image',page:1,file:{mime:'image/png',storage_key:'image'}}];
 for(const first of ['bad JSON',{receipt_no:'01',amount:100}]){
  let calls=0;
  const env={MEDIA:{get:async()=>({arrayBuffer:async()=>new ArrayBuffer(2)})},
   AI:{run:async()=>({response:++calls===1?first:{amount:'Rp 1.250.000,00',receipt_no:'02',recipient:'Rani',date:'19/12/2026'}})}};
  const [{result}]=await scanBatch(env,pages);
  assert.equal(calls,2);assert.equal(result.date,'2026-12-19');assert.equal(result.recipient,'Rani');
  assert.equal(result.amount,first.amount||1250000);assert.equal(result.receipt_no,first.receipt_no||'02');
 }
});
test('queue stops on repeated storage failures and can be restarted by its owner',async()=>{
 const {resumeReceiptJobs}=await import('../src/receipt-queue.mjs');
 const {env,db,start,row,path}=await queuedFixture();
 const get=env.MEDIA.get;
 let tries=0;env.MEDIA.get=async()=>{tries++;throw Error('offline')};
 await start();
 for(let i=0;i<5;i++){await resumeReceiptJobs(env);db.exec('UPDATE yg_receipt_jobs SET lease=0')}
 assert.equal(tries,3);
 assert.equal((await body(await call(env,'director',path,'POST',{}))).stopped,true);
 env.MEDIA.get=get;await start();await resumeReceiptJobs(env);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM yg_advance_ocr').get().n,4);
 assert.equal(db.prepare('SELECT version FROM yg_advance_requests').get().version,row.version+2);
});
test('browser starts work after both files are saved and shows initial progress before OCR completes',async()=>{
 const {env,row,path,db}=await queuedFixture();
 const tasks=[];
 const res=await advancesRoute(new Request(origin+prefix+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({start:true,version:row.version})}),env,users.director,{waitUntil:p=>tasks.push(p)});
 const status=await res.json();assert.equal(status.done,0);assert.equal(status.total,4);assert.equal(tasks.length,1);
 await Promise.all(tasks);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM yg_advance_ocr').get().n,4);
});
test('quick PJUM uses background queue only after workbook, PDF, draft and refund proof',async()=>{
 const {processPjumPair}=await import('../public/pjum-pair.js');
 const order=[],row={number:'01',files:[]};
 await processPjumPair({selected:row,excel:{name:'a.xlsx',size:10},receipts:{name:'b.pdf',size:10},refund:{name:'c.jpg'},
  preview:async()=>({items:[{}],um_number:'01'}),
  upload:async (r,file)=>{order.push(file.name);r.files.push({id:'f',filename:file.name,size:file.size,purpose:'pjum',mime:'application/pdf',pages:1});return r},
  save:async (r,report)=>{order.push('save');r.report=report;return r},
  background:async r=>{order.push('queue');assert.equal(r.report.items[0].page,1);return r}});
 assert.deepEqual(order,['b.pdf','a.xlsx','save','c.jpg','queue']);
});

test('receipt trial is owner-only, uses stored pages and writes nothing even on retry',async()=>{
 const {env,db,row}=await queuedFixture();
 const path='/'+row.id+'/receipt_trial';
 const trial=(offset,who='director')=>call(env,who,path,'POST',{offset,version:row.version});
 await reject(()=>trial(0),403);
 db.exec("UPDATE yg_advance_requests SET status='pjum_submitted'");
 await reject(()=>trial(0,'finance'),403);
 await reject(()=>trial(4),400);
 await reject(()=>trial(0),503);
 env.AI={run:async()=>({response:'{}'})};
 const snapshot=()=>['yg_advance_ocr','yg_advance_requests','yg_advance_events','finance_transactions','yg_advance_files'].map(n=>db.prepare('SELECT * FROM '+n).all());
 const before=snapshot();
 for(const offset of [0,3,0]){
  const r=await body(await trial(offset));
  assert.equal(r.rows.length,offset?1:3);assert.equal(r.rows[0].index,offset+1);
  assert.ok(r.rows.every(x=>x.error&&x.fields.some(f=>f.status==='Belum terbaca')));
 }
 assert.deepEqual(snapshot(),before);
});
