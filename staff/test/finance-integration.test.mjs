import test from 'node:test';
import assert from 'node:assert/strict';
import {integrateFinance,financeProject,financeIntegrationRoute,mergeFinanceMetadata} from '../src/finance-integration.mjs';
import {accountLedger,financeJournalRoute,journalPreview,postVerifiedAdvance,postPriorMonthJournals} from '../src/finance-journal.mjs';
import {workflowArchiveRows,applyLiveFinanceIntegration} from '../scripts/finance-live-integration.mjs';
import {stripWorkflowArchive} from '../src/finance-budget-integration.mjs';
import {projectCommitments} from '../src/advance-projects.mjs';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
const bank={to:'2026-11-17',rows:[{id:'2026:1',year:'2026',project:'Aramco Phase 3',credit:100000,debit:0,reference:'IN'},{id:'2026:2',year:'2026',project:'ARC3',credit:0,debit:10000,reference:'PAY'},{id:'2026:3',year:'2026',project:'ARC3',credit:2000,debit:0,reference:'RETURN'}],coverage:[{year:'2026',opening:0,ending:92000,incoming:102000,outgoing:10000,difference:0}]};
const row={id:'r',seq:1,creator_name:'Owner',status:'pjum_draft',created_at:'2026-11-01',total:100,actual:80,payload:JSON.stringify({project_id:'ARC3',activity:'Activity'}),report:JSON.stringify({report_date:'2026-11-17',report_number:'PJUM-2026-1',total:80,items:[{subtotal:80}]}),payment_reference:'PAY',paid_date:'2026-11-01',settlement_reference:'RETURN'};

test('journal follows approval and matched returns, with linked source documents and balanced account movements',async()=>{
 const closed={...row,status:'closed'};
 const project=integrateFinance([],[closed],bank).projects.find(p=>p.id==='ARC3');
 const {entries,issues}=journalPreview(project);
 assert.deepEqual(issues,[]);
 assert.deepEqual(entries.map(entry=>entry.amount),[10000,8000,2000]);
 assert.equal(entries[1].reports[0].number,'PJUM-2026-1');
 const accounts=accountLedger(entries);
 const advance=accounts.find(account=>account.name==='Uang muka kegiatan');
 assert.deepEqual([advance.debit,advance.credit],[10000,10000]);
 assert.deepEqual(advance.lines.map(line=>[line.entry.requestId,line.debit,line.credit]),[[entries[0].requestId,10000,0],[entries[1].requestId,0,8000],[entries[2].requestId,0,2000]]);
 assert.equal(accounts.reduce((sum,account)=>sum+account.debit,0),20000);
 assert.equal(accounts.reduce((sum,account)=>sum+account.credit,0),20000);
 const draft=integrateFinance([],[row],bank).projects.find(p=>p.id==='ARC3');
 assert.deepEqual(journalPreview(draft).entries.map(entry=>entry.stage),['Pencairan UM']);
 const env={DB:{prepare:sql=>({all:async()=>({results:sql.includes('yg_advance_requests')?[closed]:[]}),first:async()=>sql.includes('finance_bank_history_v1')?{setting_value:JSON.stringify(bank)}:null})}};
 const response=await financeJournalRoute(new Request('https://staff.example/finance/journal?project=ARC3'),env);
 assert.equal(response.status,200);
 assert.equal(response.headers.get('Cache-Control'),'private, no-store');
 const html=await response.text();
 assert.match(html,/href="https:\/\/staff\.example\/finance\/advances\?id=r">PJUM-2026-1<\/a>/);
 assert.match(html,/id="buku-besar"/);
 assert.match(html,/href="\?project=ARC3&amp;um=[^"&]+#jurnal"/);
});test('journal workspace shows posted batches separately from approved proposals',async()=>{
 const batch={number:'JV-FIXTURE',rows:[{id:'2026:1:0',date:'2026-01-28',description:'Angsuran 18',reference:'REF-A',credit:10000,debitCode:'1102',creditCode:'1121'}]};
 const opening={rows:[{code:'1102',name:'Bank',d:500,c:0},{code:'2131',name:'Pendapatan diterima di muka',d:0,c:500}]};
 let active=false;
 const env={DB:{prepare:sql=>({bind:key=>({first:async()=>key==='journal_staff_repayments_2026_18_25'?{setting_value:JSON.stringify(batch)}:active&&key==='journal_opening_active:2026'?{setting_value:JSON.stringify(opening)}:null}),all:async()=>({results:sql.includes('yg_advance_requests')?[{...row,status:'closed'}]:[]}),first:async()=>null})}};
 const html=async query=>(await financeJournalRoute(new Request('https://staff.example/finance/journal?'+query),env)).text();
 const posted=await html('view=jurnal');
 assert.match(posted,/JV-FIXTURE/);
 assert.doesNotMatch(posted,/PJUM-2026-1/);
 const draft=await html('view=jurnal&status=draft');
 assert.match(draft,/Pencairan UM/);
 assert.match(draft,/Referensi bank · PAY/);
 assert.doesNotMatch(draft,/JV-FIXTURE/);
 const ledger=await html('view=buku-besar&akun=1102+%C2%B7+Bank&dari=2026-02-01');
 assert.match(ledger,/Mutasi sebelum periode.*100.*debit/);
 assert.doesNotMatch(ledger,/PJUM-2026-1/);
 active=true;
 const activeLedger=await html('view=buku-besar&dari=2026-01-01');
 assert.match(activeLedger,/Saldo awal periode.*500.*debit/);
 assert.match(activeLedger,/Saldo akhir berdasarkan jurnal dibukukan.*600.*debit/);
 assert.match(activeLedger,/2131 · Pendapatan diterima di muka/);
 const projectOnly=await html('view=buku-besar&proyek=Piutang&dari=2026-01-01');
 assert.doesNotMatch(projectOnly,/Saldo awal periode/);
});
test('verified UM posts once from the bank register and enters the ledger, with drafts removed',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE finance_settings(setting_key TEXT PRIMARY KEY, setting_value TEXT)');
 const put=db.prepare('INSERT OR REPLACE INTO finance_settings VALUES (?,?)');
 const workflow={...row,status:'disbursed',payment_reference:'00699041'};
 const approvalEvents=[];
 const payments=[];
 const statement={id:'2026:2:0',date:row.paid_date,year:'2026',project:'ARC3',credit:0,debit:10000,reference:'-',description:'JM 699041'};
 const coverage=outgoing=>[{year:'2026',opening:20000,ending:20000-outgoing,incoming:0,outgoing,difference:0}];
 const history={...bank,rows:[statement],coverage:coverage(statement.debit)};
 const seed=rows=>put.run('finance_bank_history_v1',JSON.stringify({...history,rows,coverage:coverage(rows.reduce((sum,item)=>sum+item.debit,0))}));
 const env={DB:{prepare:sql=>{
  const bind=(...args)=>({
   first:async()=>db.prepare(sql).get(...args)??null,
   run:async()=>({meta:db.prepare(sql).run(...args)}),
   all:async()=>({results:sql.includes('JOIN yg_payroll_requests')?payments:db.prepare(sql).all(...args)}),
  });
  return {...bind(),bind,all:async()=>({results:sql.includes('finance_settings')?db.prepare(sql).all():sql.includes('yg_advance_requests')?[workflow]:sql.includes('yg_advance_events')?approvalEvents:[]})};
 }}};
 const id=integrateFinance([],[workflow],history).projects.find(p=>p.id==='ARC3').requests[0].id;
 const req=()=>new Request('https://staff.example/finance/journal/verified-advance',{method:'POST',headers:{Origin:'https://staff.example'},body:new URLSearchParams({um:id,mutasi:statement.id})});
 seed([{...statement,debit:9900}]);
 assert.equal((await postVerifiedAdvance(req(),env,'director@example.org')).status,409);
 seed([statement]);
 assert.equal((await postVerifiedAdvance(req(),env,null)).status,403);
 assert.equal((await postVerifiedAdvance(req(),env,'director@example.org')).status,303);
 assert.equal((await postVerifiedAdvance(req(),env,'director@example.org')).status,303);
 assert.equal(db.prepare("SELECT COUNT(*) AS n FROM finance_settings WHERE setting_key GLOB 'journal_bank_posting:*'").get().n,1);
 const html=async query=>(await financeJournalRoute(new Request('https://staff.example/finance/journal?'+query),env)).text();
 assert.match(await html('view=buku-besar&proyek=ARC3'),/JV-2026-UM-2/);
 assert.doesNotMatch(await html('view=jurnal&status=draft'),/Pencairan UM/);

 const postings=db.prepare("SELECT setting_value FROM finance_settings WHERE setting_key GLOB 'journal_bank_posting:*'");
 const decemberWib=Date.parse('2026-11-30T19:00:00Z');
 assert.equal(await postPriorMonthJournals(env,decemberWib),0);
 db.exec("DELETE FROM finance_settings WHERE setting_key GLOB 'journal_bank_posting:*'");
 assert.equal(await postPriorMonthJournals(env,Date.parse('2026-11-30T16:59:00Z')),0);
 seed([{...statement,debit:9900}]);
 assert.equal(await postPriorMonthJournals(env,decemberWib),0);
 seed([statement]);
 assert.equal(await postPriorMonthJournals(env,decemberWib),1);
 assert.equal(await postPriorMonthJournals(env,decemberWib),0);
 const automatic=JSON.parse(postings.get().setting_value);
 assert.equal(automatic.source,'JV-2026-UM-2');
 assert.equal(automatic.postedBy,'Sistem · Jurnal bulanan');
 assert.equal(automatic.date,'2026-11-01');
 assert.match(await html('view=jurnal'),/Dibukukan otomatis/);

 db.exec('CREATE TABLE yg_payroll_payments(id TEXT PRIMARY KEY)');
 workflow.status='closed';
 approvalEvents.push({request_id:workflow.id,created_at:'2026-11-28T01:00:00Z'});
 const salary={...statement,id:'2026:4',date:'2026-11-30',reference:'PAYROLL-900',description:'PAYROLL',debit:90000,project:'YG'};
 const fee={...statement,id:'2026:5',date:'2026-11-30',reference:'-',description:'BIAYA ADM',debit:1500,project:'YG'};
 const unrelated={...fee,id:'2026:6',description:'TRANSFER PROGRAM'};
 seed([statement,salary,fee,unrelated]);
 payments.push({id:'pay',request_id:'request',paid_date:salary.date,reference:salary.reference,amount:900,
   bank_entry_id:'bank:2026:4',proof_ids:'["proof"]',period:'2026-11',total:900,
   items:'[{"deduction":0,"net":900,"program":"YG"}]'});
 assert.equal(await postPriorMonthJournals(env,decemberWib),3);
 assert.equal(await postPriorMonthJournals(env,decemberWib),0);
 const ledger=await html('view=buku-besar');
 assert.match(ledger,/Beban kegiatan program/);
 assert.match(ledger,/Pembayaran gaji terverifikasi/);
 assert.match(ledger,/Biaya administrasi Mandiri/);
 assert.doesNotMatch(ledger,/JV-BANK-ADM-2026:6/);
 assert.doesNotMatch(await html('view=jurnal&status=draft'),/Realisasi PJUM/);
 db.close();
});
test('historical closed PJUM is recognized and reporting status is distinct from disbursement',async()=>{
 const {legacyAdvances}=await import('../src/advance-legacy.mjs');
 const archive=[{id:'old',type:'UM',amount:100,project:'ARC3',status:'Dicairkan',submitter:'Owner'},{id:'report',type:'PJUM',parentUmId:'old',amount:100,project:'ARC3',status:'Ditutup'},{id:'pending',type:'UM',amount:50,project:'ARC3',status:'Dicairkan'}];
 const data=integrateFinance(archive,[],bank);
 assert.equal(data.totals.pjumApproved,10000);assert.equal(data.totals.outstanding,5000);
 assert.equal(data.projects.find(p=>p.id==='ARC3').requests[0].reportingStatus,'PJUM disetujui');
 assert.equal(data.projects.find(p=>p.id==='ARC3').requests[1].reportingStatus,'PJUM belum tercatat');
 assert.equal(legacyAdvances(data.records).find(r=>r.id==='old').reported,100);
 const reviewed=integrateFinance([...archive,{id:'review',type:'PJUM',parentUmId:'pending',amount:50,project:'ARC3',status:'Pemeriksaan Keuangan'}],[],bank);
 assert.equal(reviewed.totals.pjumUnderReview,5000);assert.equal(reviewed.totals.pjumApproved,10000);
 assert.equal(legacyAdvances(reviewed.records).find(r=>r.id==='pending').reported,50);
});
test('native UM, draft, checked and approved PJUM update the same project without changing bank cash',()=>{
 const before=JSON.stringify({row,bank});
 for(const [status,approved,underReview,outstanding]of [['pjum_draft',0,0,10000],['pjum_submitted',0,8000,10000],['pjum_checked',0,8000,10000],['settlement',8000,0,2000],['closed',8000,0,0]]){
  const r=integrateFinance([],[{...row,status}],bank);if(status==='pjum_checked')assert.equal(r.projects.flatMap(p=>p.requests)[0].reportingStatus,'Menunggu Persetujuan');assert.equal(r.records.length,2);assert.equal(r.totals.umPaid,10000);assert.equal(r.totals.pjumApproved,approved);assert.equal(r.totals.pjumUnderReview,underReview);assert.equal(r.totals.outstanding,outstanding);assert.equal(r.totals.cashIn,102000);assert.equal(r.totals.cashOut,10000);assert.equal(r.bankClosing,92000);
 }
 assert.equal(JSON.stringify({row,bank}),before);
});
test('legacy UM and already archived completed report merge by identity and preserve the original bank metadata',()=>{
 const archive=[{id:'legacy',type:'UM',document_number:'02/YG_ARC3/11/2026',amount:100,project:'ARC3',status:'Dicairkan',bank_status:'Cocok',bank_amount:100},{id:'PJUM-WORKFLOW-r',type:'PJUM',parent_um_id:'legacy',amount:80,actual_amount:80,status:'Disetujui',project:'ARC3'}];
 const r=integrateFinance(archive,[{...row,status:'closed',legacy_id:'legacy',payload:JSON.stringify({legacy:{number:'02/YG_ARC3/11/2026'},activity:'Activity'})}],bank);
 assert.equal(r.records.length,2);assert.equal(r.totals.umPaid,10000);assert.equal(r.totals.pjumApproved,8000);assert.equal(r.totals.refundVerified,2000);assert.equal(r.totals.outstanding,0);assert.equal(r.records.find(r=>r.type==='UM').bankStatus,'Cocok');
 assert.equal(workflowArchiveRows(archive,[{...row,status:'closed',legacy_id:'legacy'}]).length,2);
});
test('receipt upload, similar bank amount or a duplicate return reference cannot manufacture a refund',()=>{
 const notMatched={...bank,rows:bank.rows.map(r=>({...r,reference:r.reference==='RETURN'?'OTHER':r.reference}))};
 const no=integrateFinance([],[{...row,status:'closed'}],notMatched);assert.equal(no.totals.refundVerified,0);assert.equal(no.totals.outstanding,2000);assert.equal(no.warnings.length,1);
 const twice=integrateFinance([],[{...row,status:'closed'},{...row,id:'r2',seq:2,status:'closed'}],bank);assert.equal(twice.totals.refundVerified,2000);assert.equal(twice.totals.outstanding,2000);assert.equal(twice.totals.cashIn,102000);
});
test('a verified reimbursement settles an overrun once without adding another bank expense',()=>{
 const history={...bank,rows:bank.rows.map(r=>r.reference==='RETURN'?{...r,credit:0,debit:2000}:r),coverage:[{year:'2026',opening:0,ending:88000,incoming:100000,outgoing:12000,difference:0}]};
 const workflow={...row,status:'closed',actual:120,report:JSON.stringify({report_number:'PJUM-2026-1',total:120,items:[]})};
 const r=integrateFinance([],[workflow],history);assert.equal(r.totals.reimbursementVerified,2000);assert.equal(r.totals.overrun,0);assert.equal(r.totals.cashOut,12000);
 const pending=integrateFinance([],[{...workflow,status:'settlement'}],history);assert.equal(pending.totals.reimbursementVerified,0);assert.equal(pending.totals.overrun,2000);
});
test('historical bank-return links and Finance review states use the existing authoritative IDs without requiring a new workflow',()=>{
 const archive=[{id:'um',type:'UM',amount:100,project:'ARC3',status:'Dicairkan'},{id:'report',type:'PJUM',amount:80,actualAmount:80,advanceAmount:100,parentUmId:'um',project:'ARC3',status:'Menunggu Persetujuan'}];
 const history={...bank,verifiedReturns:[{umId:'um',pjumId:'report',index:3,project:'ARC3',reference:'RETURN',amount:20}]};
 const r=integrateFinance(archive,[],history);assert.equal(r.totals.pjumUnderReview,8000);assert.equal(r.totals.pjumApproved,0);assert.equal(r.totals.refundVerified,2000);assert.equal(r.totals.outstanding,8000);assert.equal(r.totals.cashIn,102000);
 assert.equal(financeProject('Operasional YG'),financeProject('Operasional Yayasan'));
});
test('reviewed source metadata retains prior bank verification while the current workflow status remains authoritative',()=>{
 const sources=[{id:'u',type:'UM',amount:100,project:'ARC3',bankStatus:'Cocok',bankAmount:100},{id:'p',type:'PJUM',amount:80,actualAmount:80,advanceAmount:100,balance:20,parentUmId:'u',project:'ARC3',bankStatus:'Cocok',bankAmount:20,status:'Disetujui'}];
 const archive=[{id:'u',type:'UM',amount:100,project:'ARC3',status:'Dicairkan'},{id:'p',type:'PJUM',amount:80,balance:20,actual_amount:null,parent_um_id:null,status:'Menunggu Persetujuan'}];
 const combined=mergeFinanceMetadata(archive,sources),r=integrateFinance(combined,[],bank);assert.equal(r.totals.refundVerified,2000);assert.equal(r.totals.pjumUnderReview,8000);assert.equal(r.totals.pjumApproved,0);assert.equal(r.totals.outstanding,8000);assert.equal(r.totals.cashIn,102000);
});
test('deduplication requires the exact official UM or PJUM number and equal amount, never only a similar title or amount',()=>{
 const a=[{id:'first',type:'UM',documentNumber:'02/YG_ARC3/11/2026',amount:100,project:'ARC3',status:'Dicairkan'},{id:'email-copy',type:'UM',documentNumber:'02/YG_ARC3/11/2026',amount:100,project:'ARC3',status:'Dicairkan'},{id:'third',type:'UM',documentNumber:'03/YG_ARC3/11/2026',amount:100,project:'ARC3',status:'Dicairkan'}];
 assert.equal(integrateFinance(a,[],bank).totals.umPaid,20000);
 const mismatch=integrateFinance(a,[{...row,legacy_id:'first',total:101}],bank);assert.ok(mismatch.warnings.some(w=>w.reason.includes('UM asal')));
 assert.equal(financeProject('YG_Sav'),'YG');assert.equal(financeProject('APRIL Group'),'APRIL');assert.equal(financeProject('Aramco Phase 3'),'ARC3');
});
test('cash totals reconcile by project, preserve legitimate repeats and fail closed for invalid or duplicate bank rows',()=>{
 const r=integrateFinance([],[],bank);assert.equal(r.projects.reduce((n,p)=>n+p.cashIn,0),r.totals.cashIn);assert.equal(r.projects.reduce((n,p)=>n+p.cashOut,0),r.totals.cashOut);assert.equal(r.totals.netCash,92000);
 assert.throws(()=>integrateFinance([],[],{...bank,rows:[...bank.rows,bank.rows[0]]}),/ganda/);
 assert.throws(()=>integrateFinance([],[],{...bank,coverage:[{difference:1}]}),/Rekonsiliasi/);
 assert.equal(integrateFinance([],[],null).cashAvailable,false);assert.equal(integrateFinance([],[],null).bankClosing,null);
 const historical=integrateFinance([],[],{...bank,coverage:[{year:'2025',incoming:0,outgoing:0,difference:100},...bank.coverage]});assert.equal(historical.bankClosing,92000);assert.ok(historical.warnings.some(w=>w.id==='2025'&&w.difference===100));
});
test('integration endpoint denies staff and non-GET requests before reading any financial data',async()=>{
 const request=new Request('https://staff.yayasangambut.org/finance/integration/api');
 assert.equal((await financeIntegrationRoute(request,{}, {email:'zamharier@yayasangambut.org'})).status,403);
 assert.equal((await financeIntegrationRoute(new Request(request,{method:'POST'}),{}, {role:'admin',email:'mulyadi@yayasangambut.org'})).status,405);
});
test('the authorized endpoint reads current database changes immediately while bank balance and source rows remain unchanged',async()=>{
 const db=new DatabaseSync(':memory:');db.exec('CREATE TABLE finance_requests(id TEXT,type TEXT,amount INTEGER,project TEXT,status TEXT);CREATE TABLE finance_settings(setting_key TEXT PRIMARY KEY,setting_value TEXT);CREATE TABLE yg_advance_requests(id TEXT,seq INTEGER,creator_name TEXT,status TEXT,created_at TEXT,total INTEGER,actual INTEGER,payload TEXT,report TEXT,payment_reference TEXT,paid_date TEXT,settlement_reference TEXT)');
 db.prepare('INSERT INTO finance_settings VALUES(?,?)').run('finance_bank_history_v1',JSON.stringify(bank));
 db.prepare('INSERT INTO yg_advance_requests VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(...['id','seq','creator_name','status','created_at','total','actual','payload','report','payment_reference','paid_date','settlement_reference'].map(k=>row[k]));
 const env={DB:{prepare(sql){return {async all(){return {results:db.prepare(sql).all()};},async first(){return db.prepare(sql).get();}};}}};
 const req=new Request('https://staff.yayasangambut.org/finance/integration/api'),owner={email:'mulyadi@yayasangambut.org',role:'admin'};
 let response=await financeIntegrationRoute(req,env,owner),data=await response.json();assert.equal(data.totals.pjumApproved,0);assert.match(response.headers.get('Cache-Control'),/no-store/);
 db.exec("UPDATE yg_advance_requests SET status='closed'");response=await financeIntegrationRoute(req,env,{email:'rienaprasiddha@yayasangambut.org',role:'staff'});data=await response.json();assert.equal(data.totals.pjumApproved,8000);assert.equal(data.totals.outstanding,0);assert.equal(data.bankClosing,92000);assert.equal(db.prepare('SELECT COUNT(*) n FROM finance_requests').get().n,0);assert.equal(db.prepare('SELECT setting_value FROM finance_settings').get().setting_value,JSON.stringify(bank));db.close();
});
test('a native UM already included in the project dossier reserves its budget once after live refresh',()=>{
 const source={id:'ARC3',activities:[{code:'1.1',legacyUm:300,legacyRealized:180,legacyCommitted:300,budget:1000}]};
 const records=[{id:'old',type:'UM',amount:200},{id:'UM-WORKFLOW-r',type:'UM',amount:100},{id:'PJUM-WORKFLOW-r',type:'PJUM',parentUmId:'UM-WORKFLOW-r',amount:80,status:'Disetujui'}];
 const clean=stripWorkflowArchive(source,records,[{...row,payload:{project_id:'ARC3',allocations:[{code:'1.1',amount:100}]}}]);
 assert.equal(clean.records.length,1);assert.equal(clean.source.activities[0].legacyUm,200);assert.equal(clean.source.activities[0].legacyRealized,100);assert.equal(clean.source.activities[0].legacyCommitted,200);
 const live=projectCommitments({...clean.source,archive:[]},[{...row,status:'closed',payload:{project_id:'ARC3',allocations:[{code:'1.1',amount:100}]},report:{total:80,items:[]}}]).activities[0];
 assert.equal(live.disbursed,100);assert.equal(live.reported,180);assert.equal(live.remaining,700);
});
test('build replaces the existing UM monitor and removes the duplicate layout panel without changing bank sources',async()=>{
 const root=await mkdtemp(join(tmpdir(),'finance-live-'));try{
  await mkdir(join(root,'app'));await writeFile(join(root,'app/finance-history.json'),JSON.stringify(bank));await writeFile(join(root,'app/layout.tsx'),"import IntegratedFinance from './integrated-finance';\nexport default()=> <body><FinanceStaffTools /><IntegratedFinance />{children}</body>");await writeFile(join(root,'app/um-monitor-panel.tsx'),'export const legacyHelper=1;export default function Monitor(){return null;}');await writeFile(join(root,'app/finance-archive-dashboard.tsx'),'<section className="review-attention">Old counts</section><section className="project-review">Projects</section><section className="recent-finance">Activity</section>');await writeFile(join(root,'app/closing-august-panel.tsx'),'export default()=> <div><AdvanceBreakdown /></div>');
  for(const year of [2025,2026])await writeFile(join(root,'app/gmail-'+year+'-records.ts'),'export const gmail'+year+'Records=[];');
  await writeFile(join(root,'app/closing-august-2026.json'),JSON.stringify({asOf:'2026-11-30',transactionCount:3}));
  const calls=[];await applyLiveFinanceIntegration(root,async(...args)=>calls.push(args));const once=await readFile(join(root,'app/layout.tsx'),'utf8');await applyLiveFinanceIntegration(root,async()=>{});
  assert.equal(await readFile(join(root,'app/layout.tsx'),'utf8'),once);assert.equal((once.match(/<IntegratedFinance \/>/g)||[]).length,0);const monitor=await readFile(join(root,'app/um-monitor-panel.tsx'),'utf8');assert.match(monitor,/<IntegratedFinance \{\.\.\.props\} \/>/);assert.match(monitor,/export \* from '.\/um-monitor-archive'/);assert.equal(await readFile(join(root,'app/um-monitor-archive.tsx'),'utf8'),'export const legacyHelper=1;export default function Monitor(){return null;}');assert.equal(JSON.parse(calls[0][1][1]).rows.length,3);assert.equal(await readFile(join(root,'app/finance-history.json'),'utf8'),JSON.stringify(bank));
 }finally{await rm(root,{recursive:true,force:true});}
});


test('explicit UM number pairs a historical report only with one matching project and advance',()=>{
 const um={id:'u',type:'UM',umNumber:'03/YG_ARC3/08/2026',amount:100,project:'ARC3',status:'Dicairkan'};
 const report={id:'p',type:'PJUM',umNumber:um.umNumber,pjumNumber:'04/YG_ARC3/09/2026',advanceAmount:100,actualAmount:80,project:'Aramco Phase 3',status:'Pemeriksaan Keuangan'};
 const paired=integrateFinance([um,report],[],null),r=paired.projects[0].requests[0];
 assert.equal(r.reports.length,1);assert.equal(r.reports[0].number,report.pjumNumber);assert.equal(r.reported,8000);assert.equal(r.approved,0);assert.equal(r.unaccounted,2000);assert.equal(r.difference,2000);
 assert.equal(report.parentUmId,undefined);
 for(const other of [{...report,project:'PPCF'},{...report,advanceAmount:90},{...report,umNumber:'1.1'}])assert.equal(integrateFinance([um,other],[],null).records.find(x=>x.id==='p').parentUmId,undefined);
 const ambiguous=integrateFinance([{...um,documentNumber:undefined,umNumber:undefined,code:um.umNumber},{...um,id:'u2',documentNumber:undefined,umNumber:undefined,code:um.umNumber},report],[],null);
 assert.equal(ambiguous.records.find(x=>x.id==='p').parentUmId,undefined);
});

test('journal dates come from payment, PJUM approval in WIB, and linked bank movement',()=>{
 const history={...bank,rows:bank.rows.map(entry=>entry.reference==='RETURN'?{
  ...entry,date:'2026-11-19',
 }:entry)};
 const project=integrateFinance([],[{...row,status:'closed'}],history,[
  {request_id:row.id,created_at:'2026-11-17T18:00:00Z'},
 ]).projects.find(p=>p.id==='ARC3');
 const {entries}=journalPreview(project);
 assert.deepEqual(entries.map(entry=>entry.date),['2026-11-01','2026-11-18','2026-11-19']);
 assert.equal(entries[2].reports[0].number,'PJUM-2026-1');
 assert.equal(entries[2].bankReference,'RETURN');
 const withoutApproval=journalPreview(integrateFinance([],[{...row,status:'closed'}],history).projects[0]).entries;
 assert.equal(withoutApproval.at(-1).stage,'Realisasi PJUM');
 assert.equal(withoutApproval.at(-1).date,undefined);
});

test('a named posted workflow refund matches one credit without changing approval status',()=>{
 const workflow={...row,status:'pjum_submitted',settlement_reference:null,
  report:JSON.stringify({report_date:'2026-11-17',report_number:'01/YG_ARC3/11/2026',total:80,items:[{subtotal:80}]})};
 const journal={bankId:'2026:3',date:'2026-11-17',project:'ARC3',amount:2000,
  stage:'Pengembalian sisa UM · PJUM 01/YG_ARC3/11/2026'};
 const history={...bank,rows:bank.rows.map(b=>b.id===journal.bankId?{...b,date:journal.date}:b),
  workflowRefundJournals:[journal]};
 const request=h=>integrateFinance([],[workflow],h).projects.find(p=>p.id==='ARC3').requests[0];
 assert.equal(request(history).refund,2000);
 assert.equal(request(history).approved,0);
 assert.equal(request(history).unaccounted,0);
 assert.equal(request({...history,workflowRefundJournals:[{...journal,stage:'Pengembalian sisa UM lainnya'}]}).refund,0);
});
