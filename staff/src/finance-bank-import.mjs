import {pendingPkuRefunds,projectRefunds,aprilPostedCash} from './pku-refunds.mjs';
import {officialClaimSQL} from './report-archive.mjs';
import {receiptPage,restorePreview,needsPreview} from './receipt-page.mjs';
import {addArchive,recoverIndex} from './project-receipt-archive.mjs';
import {addClaimReceipts} from './project-receipts.mjs';
import {inboxPD,requestPD,signPD,pdRows,notifyPD} from './fpar-review.mjs';
import {drafts,saveDraft,registeredAccounts} from './fpar.mjs';
import {identify,matchDocument,postingBatch} from './bank-collective.mjs';
import {collectivePayroll} from './payroll-archive.mjs';
import {projectDocumentSummary} from './project-document-count.mjs';
import {projectTieout,projectPostingWindow} from './project-tieout.mjs';
import {dayunFunds} from './fund-advance.mjs';
import {queueEvidence,ticket,attachReviews,inspectSources,clue} from './bank-evidence.mjs';
import {unifiedBank} from './unified-bank.mjs';
import {matchPayments,combinedAllocation} from './advance-payment-match.mjs';
import {claimActivity} from './activity-claims.mjs';
import {loadAprilClaim} from './april-activity-claims.mjs';
import {loadBudget} from './project-budget.mjs';
import {activitySummary} from './project-activity.mjs';
import {projectSource} from './advance-projects.mjs';
import {savingAudit} from './saving-audit.mjs';
import {printLedger} from "./project-print.mjs";
import {accountLedger,readBankNotes,bankReviewIndex,postedJournalSources,bankSummary,projectEvidenceIndex} from './finance-journal.mjs';
import {sheetReport} from './finance-sheet.mjs';
import {disbursement,reconcileSplit,payoutSummary} from './disbursement.mjs';
import {bankIdentity} from './finance-monthly-sources.mjs';
import {financeProject} from './finance-integration.mjs';
import {jpikId,jpikName} from './jpik-gci.mjs';
import {statementKey,pkuEntries,overlayProjects,businessDelta} from './pku-ledger.mjs';
import {pairedFinanceView} from '../finance-ui/paired-finance.js';
import {preciseOpening} from './opening-precision.mjs';
import {projectRegister} from './project-register.mjs';
import {financeCashConsistency} from './finance-cash-consistency.mjs';
import {readAramco} from './aramco-register.mjs';
import {controlReport,writeContract} from './finance-control.mjs';
import {parseRestoration,restorationBank} from './restoration.mjs';
const restorationKey='finance_restoration_v1';
import {journalSheet,postSheet} from './finance-sheet-journal.mjs';
import {planTransfer,planArcSalary,arcSalaryId,applyTransfer,reserveId,planSpmManagement,spmManagementStatus} from './finance-project-transfer.mjs';
import {financeOwner,financeDashboardAccess} from './finance-access.mjs';
import {penabuluReceipts} from './penabulu-receipts.mjs';
import {donationDocumentsQuery,receiptEvidence} from './donation-bank-documents.mjs';
import {staffSaving} from './staff-saving.mjs';
import {payrollReport,staffKey,payrollSource,readPayrollBase,today,dateKey} from './payroll-data.mjs';
import {spmReassignment,spmReassignmentKey,spmReassignmentCorrection} from './spm-saving-reassignment.mjs';
import {fail, sha} from './core.mjs';
import {compileHistory, isoDate} from '../scripts/finance-history-policy.mjs';
import {reconcileBankUpdates} from './finance-bank-reconcile.mjs';
import {integrateFinance,readIntegratedFinance} from './finance-integration.mjs';
import {bankPaymentReference, reconcileAdvanceDisbursements,advancePaymentItems,paidClaimItems} from './advances.mjs';
import {savedDonations} from './donation-ledger.mjs';

export const historyKey='finance_bank_history_v1';
export const updatesKey='bank_statement_updates_v1';
const q=(env,sql,...args)=>env.DB.prepare(sql).bind(...args);
const cents=value=>Math.round(value*100);
const months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const transactionKey=(row,date,time)=>[date,time,cents(row.debit),cents(row.credit),cents(row.balance)].join('|');
const labels={APRIL:'APRIL Dayun',ARC3:'Aramco Phase 3',SPMCLS:'SPM-CLS Riau',PENABULU:'Penabulu Small Grants',MAEARTH:'MA Earth',RESTO:'Restorasi Imbo Putui',YG:'Saving umum YG',STAFF_PENDING:'Saving gaji · perlu pencocokan'};

function amount(input){
 const value=input.replace(/^Rp\s*/i,'').replace(/\s/g,'');
 if(!value||/^[-—–]$/.test(value))return 0;
 const english=/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/;
 const indonesian=/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/;
 const number=english.test(value)?Number(value.replaceAll(',','')):indonesian.test(value)?Number(value.replaceAll('.','').replace(',','.')):NaN;
 if(!Number.isSafeInteger(cents(number)))fail(400,'Format nominal mutasi tidak valid.');
 return number;
}

export function parseMandiriPaste(input){
 if(typeof input!=='string'||!input.trim()||input.length>180000)fail(400,'Tempel mutasi Mandiri hingga 180 KB.');
 const rows=[];
 for(const source of input.split(/\r?\n/)){
  const line=source.replace(/&(?:#x20;|#32;|nbsp;)/gi,' ').trim();
  const fields=(line.includes('|')?line.replace(/^\||\|$/g,'').split('|'):line.split('\t')).map(field=>field.trim());
  const stamp=fields[0].match(/^(\d{1,2}\s+[a-z]+\s+20\d{2}|20\d{2}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]20\d{2})[ ,T]+(([01]\d|2[0-3]):[0-5]\d:[0-5]\d)$/i);
  if(!stamp){
   if(/^\d{1,4}[-/ ]/.test(fields[0]))fail(400,'Tanggal mutasi harus menyertakan jam, menit, dan detik.');
   continue;
  }
  if(fields.length!==6||!fields[1]||fields[1].length>1000||fields[2].length>120||!/\d/.test(fields[5]))fail(400,'Gunakan enam kolom asli mutasi Mandiri.');
  let date;
  try{date=isoDate(stamp[1]);}catch{fail(400,'Tanggal mutasi tidak valid.');}
  const [debit,credit,balance]=fields.slice(3).map(amount);
  if((debit>0)===(credit>0))fail(400,'Setiap mutasi harus memiliki satu debit atau kredit.');
  const time=stamp[2],postedAt=[Number(date.slice(8)),months[Number(date.slice(5,7))-1],date.slice(0,4),time].join(' ');
  const row={date,time,postedAt,description:fields[1].replace(/\s+/g,' '),reference:fields[2]||'-',debit,credit,balance};
  rows.push({...row,key:transactionKey(row,date,time)});
 }
 if(!rows.length||rows.length>250)fail(400,'Tempel 1–250 baris transaksi Mandiri.');
 return rows.toSorted((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
}

export function planBankRows(rows,closing,today=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Jakarta'})){
 const seen=new Set(closing.entries.flatMap(row=>{
  const time=String(row.date).match(/\b\d{2}:\d{2}:\d{2}\b/)?.[0];
  if(!time)return [];
  try{return [transactionKey(row,isoDate(row.date),time)];}catch{return [];}
 }));
 const last=closing.entries.at(-1);
 const cutoff=closing.asOf+(String(last?.date||'').match(/\b\d{2}:\d{2}:\d{2}\b/)?.[0]||'00:00:00');
 let balance=closing.bankClosing;
 return rows.map(row=>{
  if(seen.has(row.key))return {...row,status:'duplicate'};
  if(row.date.slice(0,4)!==closing.asOf.slice(0,4)||row.date>today||row.date+row.time<cutoff)fail(409,'Periksa periode mutasi. Baris baru harus mengikuti mutasi terakhir pada tahun aktif.');
  if(cents(row.balance)!==cents(balance)-cents(row.debit)+cents(row.credit))fail(409,'Saldo tidak cocok pada '+row.postedAt+'. Tempel transaksi yang masih kurang.');
  balance=row.balance;seen.add(row.key);
  return {...row,status:'new'};
 });
}

const normalize=value=>String(value||'').toLowerCase().replace(/[^a-z0-9]/g,'');
// Verified allocation of the single physical debit recorded by Mandiri.
const check699042={
 key:'CHECK_699042',project:'PENABULU',number:'07/YG_PPR/12/26',date:'2026-12-21',
 debit:8354720000,balance:71628767319,description:'umpenabuluq3dankpb1dan2cacashwithdrawal699042',
 label:'Cek 699042 · Penabulu Rp45.300.000 · Saving Umum PPh 21 Rp10.913.200 · APRIL Kegiatan Rp27.334.000',
 allocations:[{bucket:'PENABULU',amount:-45300000},{bucket:'YG',amount:-10913200},{bucket:'APRIL',amount:-27334000}]
};
function isCheck699042(row){
 return row.date==='2026-12-21'&&row.time==='14:06:45'&&cents(row.debit)===8354720000&&
  row.credit===0&&cents(row.balance)===71628767319&&
  normalize(row.description)==='umpenabuluq3dankpb1dan2cacashwithdrawal699042';
}

function suggest(row,projects,advances,donations){
 if(row.status!=='new')return row;
 const tokens=row.description.toUpperCase().match(/[A-Z0-9_/-]+/g)||[];
 const um=advances.filter(r=>row.debit>0&&r.type==='UM'&&r.workflowStatus==='approved'&&tokens.includes(String(r.documentNumber).toUpperCase())&&cents(r.amount)===cents(row.debit)&&row.date>=r.submittedAt?.slice(0,10));
 const project=um.length===1?projects.filter(p=>[p.key,p.label].map(normalize).includes(normalize(um[0].project))||p.key==='APRIL'&&/^APRIL Group$/i.test(um[0].project)):[];
 const ref=normalize(row.reference);
 const donors=donations.filter(({payload:p})=>row.credit>0&&!p.businessAccount&&!p.bankId&&p.date===row.date&&cents(p.amount)===cents(row.credit)&&ref.length>=6&&normalize(p.reference)===ref);
 let bucket=project.length===1?project[0].key:'';
 const donation=donors.length===1?donors[0]:null;
 if(donation)bucket=donation.payload.allocations.some(a=>a.kind==='salary')?'STAFF_PENDING':'YG';
 return {...row,bucket,um:project.length===1&&bankPaymentReference(row)?um[0].documentNumber:null,donation:donation?.id||null};
}

export function appendLiveBank(history,rows,choices,actor){
 const closing=history.closing;
 let expectedBalance=closing.bankClosing;
 const updates=rows.map((row,index)=>{
  const choice=choices[row.key];
  const funding=choice==='APRIL_SERVICES'?'services':choice==='APRIL_ACTIVITIES'?'activities':undefined;
  const bucket=choice?.startsWith('PAYROLL_')?'STAFF':funding?'APRIL':choice;
  const archiveIndex=closing.entries.length+index;
  const update={expectedCount:archiveIndex,expectedBalance,asOf:row.date,period:'Mandiri hingga '+row.date,source:'Mutasi rekening Mandiri',note:'Impor Tempel Mutasi '+row.postedAt,actor,
   row:{archiveIndex,postedAt:row.postedAt,description:row.description,reference:row.reference,debit:row.debit,credit:row.credit,balance:row.balance,statementOnly:false,...(isCheck699042(row)?{funding:'activities'}:funding?{funding}:{})},
   allocations:isCheck699042(row)?check699042.allocations:row.combined?.allocations??[{bucket,amount:(cents(row.credit)-cents(row.debit))/100}]};
  expectedBalance=row.balance;
  return update;
 });
 const next=reconcileBankUpdates({mutations:closing.entries,closingBalance:closing.bankClosing},closing,updates);
 const year=closing.asOf.slice(0,4);
 const delta=compileHistory([{year,bank:{mutations:next.additions,openingBalance:closing.bankClosing,closingBalance:next.bank.closingBalance}}],next.snapshot);
 const entry=delta.coverage[0];
 const coverage=history.coverage.map(c=>c.year===year?{...c,to:entry.to,transactions:c.transactions+entry.transactions,ending:entry.ending,incoming:c.incoming+entry.incoming,outgoing:c.outgoing+entry.outgoing}:c);
 const result={...history,to:entry.to,coverage,rows:[...history.rows,...delta.rows],closing:next.snapshot};
 integrateFinance([],[],result);
 return {history:result,updates};
}

// Keep the same paired requests, approvals and units as the UM/PJUM recap.
export function arcPjum(data,owner=false){
 const project=data.projects.find(p=>p.id==='ARC3');
 if(!project?.requests.length)return null;
 const records=new Map(data.records.map(r=>[r.id,r]));
 const requests=project.requests.filter(r=>r.paid||r.reports.length).map(r=>{
  const code=String(records.get(r.id)?.code||'');
  const keys=new Set();
  const add=value=>{
   for(const key of String(value||'').toLowerCase().split(/[,;&+]/).map(s=>s.trim())){
    if(/^(1\.1\.[abc]|1\.2\.[ab]|1\.3|1\.4\.[ab]|2\.[123]|3|4\.[12])$/.test(key))keys.add(key);
    if(key==='1.1.3')keys.add('1.3');
    if(key==='1.1.4a')keys.add('1.4.a');
   }
  };
  add(code);add(r.number);
  if(/^project sites monitoring and evaluation$/i.test(String(r.title||'').trim()))keys.add('4.2');
  if(!keys.size)for(const report of r.reports)add(records.get(report.id)?.code);
  if(!keys.size){
   const names=[[/project sites monitoring and evaluation/i,'4.2'],[/community.based protection/i,'4.1'],[/capacity building tanjung kuras/i,'2.3'],[/kelapa pati.*termin/i,'1.1.b'],[/mangrove.*sepahat/i,'1.1.c'],[/cross.border/i,'3'],[/wave breaker/i,'1.2.a']];
   for(const [pattern,key] of names)if(pattern.test(r.title||'')){keys.add(key);break;}
  }
  const archived=String(r.number||'').toUpperCase();
  if(!keys.size&&/^ARC3-/.test(archived))keys.add(archived);
  const ok=r.reports.some(p=>p.approved)&&!r.underReview&&!r.draft&&r.reportingStatus.startsWith('PJUM disetujui');
  const report=r.reports.length===1?records.get(r.reports[0].id):null;
  const eligible=owner&&report&&r.paid&&!report.workflowId&&!records.get(r.id)?.workflowId&&
   r.reportingStatus==='Dalam pemeriksaan'&&r.underReview>0&&!r.draft&&!r.approved&&!r.reimbursement&&
   r.underReview+r.refund===r.amount;
  const approval=eligible?{um:r.id,report:report.id,advance:r.amount,amount:r.underReview,refund:r.refund,previous:report.status,title:r.title,project:'ARC3',number:r.number}:null;
  return {approval,approvedAt:report?.directorApproval?.at,keys:[...keys],number:r.number,title:r.title,approved:r.approved,pending:r.underReview,draft:r.draft,
   status:r.reportingStatus,ok,open:r.outstanding,url:r.url?.startsWith('/finance/advances?id=')?r.url:null};
 });
 return {requests,review:project.pjumUnderReview,draft:project.pjumDraft,approved:project.pjumApproved,open:project.outstanding};
}

// Use the active ledger year, posted journal lines and the same annual missing-report view as the dashboard.
// Keep all arithmetic in sen until the response boundary.
export function reconcile117(year,opening,entries,register){
 if(!opening?.rows || String(opening.year)!==year || !Number.isSafeInteger(register))return null;
 const initial=opening.rows.filter(r=>String(r.code)==='117');
 if(!initial.length)return null;
 let ledger=initial.reduce((sum,r)=>sum+Math.round(r.d*100)-Math.round(r.c*100),0);
 const period=entries.filter(e=>e.date?.slice(0,4)===year);
 for(const a of accountLedger(period)){
  if(a.name.split(' · ')[0]==='117')ledger+=a.debit-a.credit;
 }
 if(!Number.isSafeInteger(ledger))return null;
 return {year,ledger:ledger/100,register:register/100,difference:(ledger-register)/100};
}
// Read-only reconciliation. Approval changes reporting status, not the posted balance.
export function openAdvances117(data,year,entries){
 const missing=pairedFinanceView(data,{year,status:'missing'}).rows;
 const pending=pairedFinanceView(data,{year,status:'review'}).rows;
 const completed=pairedFinanceView(data,{year,status:'complete'}).rows.filter(r=>
  !r.archiveMatch&&r.reports.some(p=>p.workflowStatus==='closed'));
 const credits=entries.filter(e=>e.date?.slice(0,4)===year&&e.credit?.split(' · ')[0]==='117');
 let unreported=0,inProcess=0;
 const seen=new Set(),allocated=new Set();
 for(const r of [...missing,...pending,...completed]){
  const key=JSON.stringify([r.projectId,r.id]);
  if(!r.id||seen.has(key)||!Number.isSafeInteger(r.amount))return null;
  seen.add(key);
  const ids=new Set(r.reports.map(p=>p.id).filter(Boolean));
  const links=credits.filter(e=>{
   if(e.requestId===r.id&&(!e.project||e.project===r.projectId))return true;
   if(e.reports?.some(p=>ids.has(p.id))||ids.has(e.source?.replace(/^JV-PJUM-/,'')))return true;
   if((r.settlements||[]).some(t=>t.kind==='refund'&&t.reference&&t.reference===e.bankReference&&t.amount===e.amount&&t.date===e.date))return true;
   // Older manual refunds identify the full UM or PJUM number in the journal description.
   if(!/pengembalian sisa UM/i.test(e.stage||''))return false;
   return [r.number,...r.reports.map(p=>p.number)].some(n=>n&&n.includes('/')&&
    (' '+e.stage+' ').includes(' '+n+' '));
  });
  let posted=0;
  for(const e of links){
   if(allocated.has(e)||!Number.isSafeInteger(e.amount)||e.amount<0)return null;
   allocated.add(e);posted+=e.amount;
  }
  const balance=Math.max(0,r.amount-posted);
  if(missing.includes(r))unreported+=balance;
  else inProcess+=balance;
 }
 return {unreported,inProcess,total:unreported+inProcess};
}
async function read117(env,history,docs){
 try{
  const year=String(history.to||history.closing.asOf).slice(0,4);
  const [raw,journal,data]=await Promise.all([
   q(env,'SELECT setting_value FROM finance_settings WHERE setting_key=?','journal_opening_active:'+year).first(),
   postedJournalSources(env),
   docs??readIntegratedFinance(env,undefined,{register:history,reconcileAdvances:false})
  ]);
  if(!Array.isArray(data?.projects))return null;
  const open=openAdvances117(data,year,journal.entries);
  if(!open)return null;
  const result=reconcile117(year,preciseOpening(JSON.parse(raw?.setting_value||'null')),journal.entries,open.total);
  return result?{...result,unreported:open.unreported/100,inProcess:open.inProcess/100}:null;
 }catch{return null;}
}

export async function canSettleCore(env){
 const raw=await q(env,'SELECT setting_value FROM finance_settings WHERE setting_key=?',historyKey).first();
 const history=JSON.parse(raw?.setting_value||'null');
 if(!history?.closing)return false;
 const current=await read117(env,history);
 if(current?.year!=='2026'||current.difference!==99999770)return false;
 const {entries}=await postedJournalSources(env);
 const core=entries.filter(e=>e.project==='AK_CORE_2025');
 return core.length===2&&core.some(e=>e.date==='2026-02-03'&&e.amount===1499977000&&e.debit.startsWith('117 '))&&
  core.some(e=>e.date==='2026-01-30'&&e.amount===1500000000&&e.credit.startsWith('2131 '));
}

// A single non-posting proposal. No journal, payroll, cash or bank writes.
const coreProposal={
 id:'AK_CORE_2025-PJUM02-v1',
 groups:[
  {title:'A · Penyelesaian PJUM 02/YG_AK/00/25',lines:[
   ['Personel khusus Core Fund',49500000,0],['1201 · Peralatan termasuk pengiriman (usulan)',43059050,0],
   ['Operasional Core Fund',7440720,0],['117 · Uang muka kegiatan',0,99999770]]},
  {title:'B · Pengakuan pendapatan Kaleka',lines:[
   ['2131 · Pendapatan diterima di muka',100000000,0],['Pendapatan hibah Kaleka (klasifikasi menunggu pemeriksaan)',0,100000000]]}
 ]
};
async function coreReview(env,user,history,request){
 if(!financeDashboardAccess(user))fail(403,'Akses khusus Finance dan Direktur.');
 const key='review_only:AK_CORE_2025:PJUM02';
 const raw=(await q(env,'SELECT setting_value FROM finance_settings WHERE setting_key=?',key).first())?.setting_value;
 const saved=raw?JSON.parse(raw):null;
 const owner=financeOwner(user);
 const draft=saved?.draft||coreProposal;
 const state=saved?.state||'pending';
 const next=state==='pending'&&!owner?'review':state==='reviewed'&&owner?'approve':null;
 if(!request)return {draft,state,next,review:saved?.review,approval:saved?.approval};
 if(!next||request.step!==next||request.id!==draft.id)fail(409,'Periksa peran dan status terbaru.');
 const note=String(request.note||'').trim();
 if(note.length<10||note.length>800)fail(400,'Isi catatan 10–800 karakter.');
 const current=await read117(env,history);
 if(current?.year!=='2026'||current.difference!==99999770)fail(409,'Rekonsiliasi berubah. Periksa ulang.');
 const {entries}=await postedJournalSources(env);
 const project=entries.filter(e=>e.project==='AK_CORE_2025');
 if(project.length!==2||!project.some(e=>e.date==='2026-02-03'&&e.amount===1499977000&&e.debit.startsWith('117 '))||
 !project.some(e=>e.date==='2026-01-30'&&e.amount===1500000000&&e.credit.startsWith('2131 ')))fail(409,'Jurnal proyek berubah. Periksa duplikasi.');
 const audit={email:user.email,at:new Date().toISOString(),note};
 const record=JSON.stringify(next==='review'?{draft,state:'reviewed',review:audit}:{...saved,state:'approved',approval:audit});
 const result=await (raw?q(env,'UPDATE finance_settings SET setting_value=? WHERE setting_key=? AND setting_value=?',record,key,raw):
 q(env,'INSERT INTO finance_settings (setting_key,setting_value) VALUES (?,?) ON CONFLICT(setting_key) DO NOTHING',key,record)).run();
 if(result.meta.changes!==1)fail(409,'Status berubah. Muat ulang.');
 return {ok:true};
}

async function postedRegister(env,history,entries,evidence){
 const register=overlayProjects(projectRegister(history,evidence),entries);
 const project=register.projects.find(p=>p.key==='APRIL');
 if(project&&entries.some(e=>e.posted&&e.cashKey==='APRIL'&&e.pkuKey)){
  const stored=await env.DB.prepare('SELECT setting_value FROM finance_settings WHERE setting_key=?').bind(statementKey).first();
  const rows=JSON.parse(stored?.setting_value||'{}').rows||[];
  const {entries:lines,...funds}=dayunFunds(await aprilPostedCash(env,history,rows,entries));
  project.funds=funds;
  project.fundHistory=lines.map(({date,source,amount,stage})=>({date,source,amount,stage}));
 }
 return register;
}
export async function bankImportRoute(req,env,user,payload,ctx){
 if(new URL(req.url).searchParams.get('view')==='restore-preview')return restorePreview(req,env,user);
 if(new URL(req.url).searchParams.get('view')==='receipt-page')return receiptPage(req,env,user);
 const response=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
 // Only the authorized dashboard GET overlaps the private source with D1.
 // Handle failures immediately, including when the register itself is unavailable.
 const base=req.method==='GET'&&!new URL(req.url).search&&financeDashboardAccess(user)
  ?readPayrollBase(env,user).catch(()=>null):null;
 const entries=(await q(env,'SELECT setting_key,setting_value FROM finance_settings WHERE setting_key IN (?,?)',historyKey,updatesKey).all()).results;
 const rawHistory=entries.find(r=>r.setting_key===historyKey)?.setting_value;
 const rawUpdates=entries.find(r=>r.setting_key===updatesKey)?.setting_value;
 const history=rawHistory?JSON.parse(rawHistory):null;
 if(!history?.closing||!rawUpdates)fail(503,'Register aktif belum siap. Tunggu penerbitan awal fitur.');
 if(req.method==='GET'&&new URL(req.url).searchParams.get('view')==='restoration'){
  const saved=await q(env,'SELECT setting_value FROM finance_settings WHERE setting_key=?',restorationKey).first();
  const text=saved?.setting_value||'';
  const owner=financeOwner(user);
  return response({owner,...(owner?{text,revision:await sha(text)}:{}),record:text?parseRestoration(text):null,...restorationBank(history.closing),project:history.closing.projects.find(p=>p.key==='RESTO'),asOf:history.closing.asOf});
 }
 if(req.method==='GET'){
  const closing=history.closing;
  const view=new URL(req.url).searchParams.get('view');
  if(view==='fpar'){
   if(!financeDashboardAccess(user))fail(403,'Akses keuangan diperlukan.');
   return drafts(env,new URL(req.url).searchParams.get('id'),financeOwner(user),user);
  }
  if(view==='disbursement'||view==='project-activity'){
   const analysis=view==='project-activity';
   if(!financeDashboardAccess(user))fail(403,'Akses keuangan diperlukan.');
   const [advances,claims,salaries,statement]=await env.DB.batch([
    env.DB.prepare(analysis?'SELECT * FROM yg_advance_requests ORDER BY seq':'SELECT id,seq,payload,total,status,paid_date,payment_reference,created_at,creator_name FROM yg_advance_requests ORDER BY seq'),
    env.DB.prepare('SELECT '+(analysis?'attachments,':`${officialClaimSQL('yg_expense_claims')} AS official,`)+'id,claim_number,amount,allocation,status,applicant_email,submitted_at,payment_date,payment_reference,applicant_name,title FROM yg_expense_claims WHERE claim_number IS NOT NULL'),
    ...analysis?[]:[
     env.DB.prepare(`SELECT r.id,r.period,r.status,r.total,
      COALESCE((SELECT SUM(p.amount) FROM yg_payroll_payments p WHERE p.request_id=r.id),0) AS realized
      FROM yg_payroll_requests r WHERE r.status IN ('submitted','approved') AND r.cancelled_at IS NULL ORDER BY r.period`),
     env.DB.prepare('SELECT setting_value FROM finance_settings WHERE setting_key=?').bind(statementKey)
    ]
   ]);
   const items=advancePaymentItems(advances.results);
   const bankRows=sheetReport(closing).rows;
   const {matches,blocked}=matchPayments([...items,...claims.results.map(r=>({kind:'KPB',number:r.claim_number,amount:r.amount,paid:r.payment_date,project:r.allocation?financeProject(r.allocation.split('·')[0].trim()):null}))],bankRows,today());
   const matched=new Set(matches.map(m=>m.id));
   for(const item of items){
    item.bankChecked=true;
    if(matched.has(item.id))item.paid=true;
   }
   for(const row of claims.results)items.push({kind:'KPB',id:row.id,name:row.applicant_name,title:row.title,number:row.claim_number,amount:row.amount,
    status:row.status,paid:row.payment_date,from:row.submitted_at.slice(0,10),
    direct:row.applicant_email.toLowerCase()==='rienaprasiddha@yayasangambut.org'});
   const bank=history.rows.map(row=>({...row,id:bankIdentity(row.id)||row.id}));
   const reviewed=reconcileSplit(items,bankRows,check699042,today());
   const reserved=items.filter(i=>i.kind==='UM'&&i.paid&&(matched.has(i.id)||['disbursed','pjum_draft','pjum_returned'].includes(i.status)));
   const splitPaid=[...new Map([...reserved,...reviewed].map(i=>[i.id,i])).values()];
   const queue=disbursement([...items.filter(i=>i.kind!=='UM'||!blocked.has(i.id)),...reviewed],bank,today());
   // Only change labels after bank matching and deduplication by lifetime ID.
   const labels=new Map(claims.results.map(c=>[c.id,c.official]));
   for(const stage of [queue.review,queue.director,queue.ready]){
    for(const entry of stage.items)if(entry.kind==='KPB')entry.number=labels.get(entry.id)??entry.number;
   }
   queue.verify+=blocked.size;
   if(!analysis){
    const last=JSON.parse(statement.results[0]?.setting_value||'{}').rows?.at(-1);
    const collective=await collectivePayroll(env);
    const pending=salaries.results.filter(r=>!collective.some(c=>c.id===r.id&&c.amount===r.total&&!r.realized));
    const forms=await pdRows(env);
    const pdInbox=await inboxPD(env,user,forms);
    for(const pd of pdInbox){
     const stage=pd.stage||'finance';
     pd.mailSent=!!(await env.MEDIA?.head?.('pd-mail-receipts/'+pd.id+'/'+stage+'.json').catch(()=>null));
     try{pd.accounts=await registeredAccounts(env,pd,user);}
     catch{pd.accountIssue=true;}
    }
    const pdHistory=forms.filter(d=>d.completed).map(({id,number,amount,completed})=>({id,number,amount,completed}));
    return response({coreReview:await coreReview(env,user,history).catch(()=>null),account117:await read117(env,history),pdInbox,pdHistory,collective,...payoutSummary(queue,pending,closing.bankClosing,last?.balance,bank,closing.asOf||history.to),
     asOf:closing.asOf||history.to,pkuDate:last?.date});
   }
   const key=new URL(req.url).searchParams.get('project');
   const projectEntries=await pkuEntries(env);
   const register=await postedRegister(env,history,projectEntries);
   const project=register.projects.find(p=>p.key===key);
   if(!project)fail(404,'Proyek tidak ada di register aktif.');
   const id=financeProject(key);
   const saved=await q(env,'SELECT setting_value FROM finance_settings WHERE setting_key=?','project_activity_v1:'+id).first();
   const config=saved?JSON.parse(saved.setting_value):{};
   let activities=config.activities;
   if(!activities){
    const source=await projectSource(env,user,id).catch(()=>null);
    activities=(source?.activities||[]).filter(a=>id!=='APRIL'||a.group!=='JASA');
    if(id==='APRIL')config.source='Pagu termin kegiatan dan jasa APRIL';
   }
   const docs=await readIntegratedFinance(env,undefined,{register:history,reconcileAdvances:false,workflowRows:advances.results});
   const requests=docs.projects.find(p=>p.id===id)?.requests||[];
   const claimIds=new Set(claims.results.filter(r=>financeProject(String(r.allocation||'').split('·')[0].trim())===id).map(r=>r.id));
   const pkuState=await q(env,'SELECT setting_value FROM finance_settings WHERE setting_key=?',statementKey).first();
   const balances=await projectRefunds(env,JSON.parse(pkuState?.setting_value||'{}').rows||[],projectEntries,history.rows,advances.results,
    a=>financeProject(JSON.parse(a.payload||'{}').project_id)===id);
   const withReceipts=id!=='APRIL'&&new URL(req.url).searchParams.get("print")!=="1";
   const openClaims=new Set([...claimIds].filter(k=>!projectEntries.some(e=>e.posted&&e.claimId!=null&&String(e.claimId)===String(k))));
   const summary=activitySummary({withReceipts,project,activities,config,requests,records:docs.records,
    workflows:advances.results,queue,claimIds:openClaims,projectId:id,splitPaid});
   summary.refundWaiting=Math.round(balances.waiting*100);
   summary.refundDraft=Math.round(balances.draft*100);
   if(['CORE25','AK_CORE_2025'].includes(key)){
    summary.account117=await read117(env,history,docs);
    summary.cashClosed=project.closed===true && project.balance===0;
   }
   if(withReceipts){
    await addArchive(env,summary,id);
    if(financeOwner(user)&&['SPMCLS','PENABULU','RESTO'].includes(id)&&await needsPreview(env,id))summary.canRestorePreview=true;
    if(summary.archiveUnavailable&&financeOwner(user))summary.canRecoverArchive=true;
   }
   const paid=claims.results.filter(r=>claimIds.has(r.id)&&r.status==='paid');
   const print=new URL(req.url).searchParams.get("print")==="1";
   const check=['SPMCLS','CORE26','MAEARTH'].includes(id);
   if(!print&&!paid.length&&!check)return response({...summary,asOf:register.asOf,kpb:0,unmappedClaims:0,claimed:[]});
   const {entries}=await postedJournalSources(env);
   let april;
   if(paid.length&&id==='APRIL'){
    const budget=await loadBudget(env);
    const record=await loadAprilClaim(env,budget);
    if(record)april={...record,start:budget.periodStart,end:budget.periodEnd};
   }
   const scoped=entries.map(e=>({...e,project:financeProject(e.project||'')}));
   const activity=paid.length?claimActivity(summary,{...project,key:id},paid,scoped,april,config.claims):
    {...summary,kpb:0,unmappedClaims:0,claimed:[]};
   if(withReceipts&&paid.length)await addClaimReceipts(env,activity,paid,config.aliases);
   const window=projectPostingWindow(scoped,id,register.asOf);
   return response({...activity,asOf:register.asOf,pjumAsOf:window.asOf,tieout:check?projectTieout(window.selected,id,window.asOf,activity):undefined,...(print?{
    position:[project.opening,project.internal??0,project.closeout??0,project.fundingPosition?.outstanding??0],ledger:printLedger(window.selected,id,window.asOf,accountLedger,bankIdentity)
   }:{})});
  }
  if(view==='bank-balances'||view==='unified'){
   if(!financeDashboardAccess(user))fail(403,'Akses keuangan diperlukan.');
   const record=await q(env,'SELECT setting_value FROM finance_settings WHERE setting_key=?',statementKey).first();
   const rows=record?JSON.parse(record.setting_value).rows:[];
   if(view==='unified'){
    const snapshot=await postedJournalSources(env);
    // Keep evidence URLs and source rows on the server. Only the review outcome is serialized.
    const bankRows=new Map();
    const summary=await bankSummary(env,history,snapshot,items=>{for(const item of items)bankRows.set(item.id,item)});
    const report=unifiedBank(history,rows,snapshot.entries,summary);
    const inspect=new URL(req.url).searchParams.get('inspect');
    if(inspect!==null){
     if(!financeOwner(user))fail(403,'Hanya Direktur.');
     const row=report.rows.find(r=>r.id===inspect);
     if(!row)fail(404,'Mutasi tidak ditemukan.');
     const result=await inspectSources(env,{...row,reference:String(row.reference||'').trim().toUpperCase(),clue:clue(row.description)});
     return response({gmail:result.gmail,status:result.status,hits:result.hits,errors:result.errors,checked:result.checked});
    }
    return response({...await attachReviews(env,report,financeOwner(user),bankRows),canInspect:financeOwner(user)});
   }
   const last=rows.at(-1);
   const bintaro=closing.bankClosing,pekanbaru=last?.balance;
   if(!Number.isFinite(bintaro)||!Number.isFinite(pekanbaru)||!last?.date)fail(409,'Register kedua rekening belum lengkap.');
   return response({bintaro,pekanbaru,total:(Math.round(bintaro*100)+Math.round(pekanbaru*100))/100,
    bintaroDate:closing.asOf,pekanbaruDate:last.date,pending:rows.filter(row=>!row.source).length});
  }
  if(view==='finance-consistency'){
   if(!financeDashboardAccess(user))fail(403,'Akses keuangan diperlukan.');
   return response(await financeCashConsistency(env,history));
  }
  if(view==='project-cash'){
   if(!financeDashboardAccess(user))fail(403,'Akses keuangan diperlukan.');
   if(new URL(req.url).searchParams.get('summary')==='1'){
    // Same posted balances and status as the detailed view, without evidence lookup or row payloads.
    const register=await postedRegister(env,history,await pkuEntries(env));
    return response({asOf:register.asOf,projects:register.projects.map(({rows,fundHistory,...totals})=>totals)});
   }
   const [evidence,entriesPKU]=await Promise.all([
    projectEvidenceIndex(env,history,new URL(req.url)),pkuEntries(env)
   ]);
   const register=await postedRegister(env,history,entriesPKU,evidence);
   if(new URL(req.url).searchParams.get('summary')==='documents')
    return response({asOf:register.asOf,projects:register.projects.map(projectDocumentSummary)});
   return response(register);
  }
  if(view==='salary-reserve'){
   if(!financeOwner(user))return response({owner:false});
   const move=closing.transfers.find(t=>t.id===reserveId);
   return response({owner:true,value:closing.asOf.startsWith("2026")?28606500:null,revision:await sha(rawHistory),saved:!!move,amount:move?.value,date:move?.date});
  }
  if(view==='arc3'){
   if(!financeDashboardAccess(user))fail(403,'Akses keuangan diperlukan.');
   const [report,pjum]=await Promise.all([readAramco(env.DB,closing),
    readIntegratedFinance(env,undefined,{reconcileAdvances:false}).then(data=>arcPjum(data,financeOwner(user))).catch(()=>null)]);
   const allocation=closing.transfers.find(t=>t.id===arcSalaryId);
   const closed=closing.liveTransfers?.find(t=>t.from==='ARC3'&&t.to==='YG');
   return response({...report,pjum,closedAt:closed?.date,salary:allocation?{items:allocation.items,value:allocation.value,date:allocation.date}:null,
    revision:financeOwner(user)&&!allocation?await sha(rawHistory):null});
  }
  if(view==='control')return response(await controlReport(env,user,history,rawHistory));
  if(view==='sheet')return response({...await journalSheet(env,user,history,rawHistory),labels:{...Object.fromEntries(closing.projects.map(p=>[p.key,p.name||p.label||p.key])),...labels,DONATION_APRIL:'Donasi Gaji APRIL',STAFF:'Saving gaji',UNSPLIT:'Periksa rincian alokasi'}});
  if(view==='spm-saving-reassignment'){
   if(!financeOwner(user))fail(403,'Akses Direktur diperlukan.');
   const saved=await q(env,'SELECT setting_value FROM finance_settings WHERE setting_key=?',spmReassignmentKey).first();
   return response({revision:await sha(rawHistory),plan:{...spmReassignment,correction:spmReassignmentCorrection},saved:saved?JSON.parse(saved.setting_value):null});
  }
  if(view==='closeouts'){
   if(!financeOwner(user))fail(403,'Akses Direktur diperlukan.');
   return response({revision:await sha(rawHistory),projects:closing.projects.map(p=>({key:p.key,name:labels[p.key]||p.name||p.key,balance:p.balance})),spmManagement:spmManagementStatus(history),moves:closeoutHistory(closing)});
  }
  if(view==='history'){
   const {rows,coverage,from,to}=history;
   const receipts=(await q(env,donationDocumentsQuery).all()).results;
   const byId=new Map(receipts.map(receipt=>[receipt.bankId,receipt]));
   const linked=rows.map(row=>{
    const receipt=byId.get(row.id.split(':').slice(0,2).join(':'));
    if(!receipt||row.date!==receipt.date||row.credit!==receipt.amount*100||row.debit)return row;
    const document=receiptEvidence(receipt,new URL('/finance/donations/'+receipt.id+'/receipt',req.url).href);
    const evidence=(row.evidence??[]).filter(item=>item.url!==document.url && item.label!==document.label);
    return {...row,evidence:[...evidence,document]};
   });
   return response({rows:linked,coverage,from,to});
  }
  if(view==='register')return response({rows:closing.entries.slice(-30).reverse()});
  const detail=view==='saving-detail';
  if(detail&&!financeDashboardAccess(user))fail(403,'Akses keuangan diperlukan.');
  const month=today().slice(0,7);
  // Request-scoped reads only. Never reuse a result across sessions or writes.
  const [source,pk,register]=await Promise.all([
   payrollSource(env,user,month,base?{base,closing}:undefined).catch(()=>null),
   pkuEntries(env),
   q(env,'SELECT setting_value FROM finance_settings WHERE setting_key=?',statementKey).first()
  ]);
  const report=source?await payrollReport(env,user,source).catch(()=>null):null;
  const live=report?.sourceAsOf===closing.asOf&&report.salaryReserve!==null&&report.generalSaving!==null&&report.bankBalance===closing.bankClosing;
  let payroll=null;
  const canReadCoverage=detail&&live&&(financeOwner(user)||user.email?.toLowerCase()===env.PAYROLL_FINANCE_EMAIL?.toLowerCase());
  // Share exactly one notes read within this authorized request, never across users.
  const notes=detail&&live?readBankNotes(env).catch(()=>null):null;
  const [journal,setting,reviewNotes]=await Promise.all([
   notes?bankSummary(env,history,undefined,undefined,notes).catch(()=>null):null,
   canReadCoverage?q(env,"SELECT setting_value FROM finance_settings WHERE setting_key='payroll_coverage_v1'").first():null,
   notes
  ]);
  if(canReadCoverage){
   const archive=source.rows.filter(r=>r.paidAmount>0&&Number(r.year)===Number(source.asOf.slice(0,4))&&dateKey(r.expenseDate)<=source.asOf)
    .map(r=>({id:staffKey(r.staff),date:dateKey(r.expenseDate),period:r.monthKey||dateKey(r.expenseDate).slice(0,7),amount:Number(r.paidAmount)}));
   payroll=staffSaving(report,JSON.parse(setting?.setting_value||'{}'),archive,month);
  }
  const pending=(cents(closing.pendingStaffCash||0)-cents(live?report.donationPendingUsed||0:0))/100;
  const second=register?JSON.parse(register.setting_value).rows:[];
  const latest=second.at(-1);
  const refundPending=await pendingPkuRefunds(env,second,pk,history.rows).catch(()=>null);
  const combinedBank=latest?(cents(closing.bankClosing)+cents(latest.balance))/100:closing.bankClosing;
  const pkuInfo={balance:latest?.balance??0,count:second.length,date:latest?.date,
   pending:second.filter(r=>!r.source).length,projectDelta:businessDelta(pk.filter(e=>e.cashKey!=='YG'&&!e.internalTransfer))};
  let audit=null;
  let evidenceCounts=null,reviewIndex=null;
  const extraSaving=[];
  if(detail&&live){
   try{
    const linked=new Set();
    let donations=0;
    for(const row of second){
     if(!row.source||linked.has(row.source))continue;
     linked.add(row.source);
     const d=report.donations?.find(item=>'JV-DON-'+item.id===row.source&&item.date===row.date&&cents(item.amount)===cents(row.credit)&&!item.bankMatched);
     const entry=pk.find(e=>e.posted&&e.source===row.source&&e.pkuKey===row.key);
     if(d)donations+=cents(d.amount);
     const amount=d?d.allocations.filter(a=>a.kind==='general').reduce((n,a)=>n+a.amount,0):
      entry?.cashKey==='YG'?row.credit-row.debit:0;
     if(amount)extraSaving.push({date:row.date,description:'Pekanbaru · '+row.description,source:row.source,amount});
    }
    const info={...pkuInfo,donations,book:donations+businessDelta(pk),unique:linked.size};
    if(!journal)throw Error("Ringkasan jurnal belum tersedia.");
    evidenceCounts=journal.evidenceCounts;
    if(reviewNotes&&financeDashboardAccess(user))reviewIndex=await bankReviewIndex(env,history,reviewNotes).catch(()=>null);
    audit=savingAudit(closing,report,source,staffKey,journal,projectRegister(history).projects,pending,info);
   }catch{audit=null;} // Keep balances accessible, never report a failed check as matched.
  }
  const adj=key=>businessDelta(pk,key)/100;
 const funds=dayunFunds(await aprilPostedCash(env,history,second,pk));
 const displayProjects=[...closing.projects];
 if(pk.some(e=>e.posted&&e.cashKey===jpikId)&&!displayProjects.some(p=>p.key===jpikId))
  displayProjects.push({key:jpikId,name:jpikName,balance:0});
  return response({to:history.to,closing:{
   allocationReady:!!live,refundPending,combinedBank,pekanbaruDate:pkuInfo.date,pekanbaruBalance:pkuInfo.balance,pekanbaruCount:pkuInfo.count,pekanbaruPending:pkuInfo.pending,...(detail?{audit,extraSaving,evidenceCounts,reviewIndex}:{}),
   ...(detail?{payroll,entries:closing.entries.map(({index,date,description,reference,debit,credit,balance,allocations,bankAllocations})=>({index,date,description,reference,debit,credit,balance,allocations,bankAllocations}))}:{}),
   canTransfer:financeOwner(user),penabuluReceipts:penabuluReceipts(closing),asOf:closing.asOf,bankClosing:closing.bankClosing,projectCash:closing.projectCash+pkuInfo.projectDelta/100,transactionCount:closing.transactionCount,projects:displayProjects.map(p=>({...p,balance:p.balance+adj(p.key),...(p.key==='APRIL'?{fundAdvance:funds.advance/100,fundReview:funds.review}:{}),...(p.key==='SPMCLS'?{bookedAdvance:spmManagementStatus(history).remaining}:{}),name:labels[p.key]||p.name||p.label||p.key})),staffAdvance:(live?report.staff:closing.staff||[]).reduce((total,s)=>total+Math.max(0,-s.position),0),salaryReserve:live?report.salaryReserve:closing.staffCash,generalSaving:live?report.generalSaving:closing.ygCash,pendingStaffCash:pending}});
 }
 if(req.method!=='POST')fail(405,'Metode tidak didukung.');
 if(req.headers.get('Origin')!==env.APP_ORIGIN)fail(403,'Asal permintaan tidak valid.');
 if(new URL(req.url).searchParams.get('view')==='fpar-sign'){
  if(!financeDashboardAccess(user))fail(403,'Akses keuangan diperlukan.');
  const id=await signPD(env,user,await req.formData());
  ctx?.waitUntil(notifyPD(env,id));
  return Response.redirect(new URL('/finance/bank/api?view=fpar&id='+encodeURIComponent(id),req.url).href,303);
 }
 const data=await payload(req);
 if(data?.action==='core-review-only')return response(await coreReview(env,user,history,data));
 if(data?.action==='recover-receipt-index'){
  if(!financeOwner(user)||!financeDashboardAccess(user))fail(403,'Hanya Direktur.');
  if(!await recoverIndex(env,data.index))fail(409,'Indeks tidak sesuai dengan arsip terverifikasi.');
  return response({ok:true});
 }
 if(data?.action==='fpar-signature'){
  const result=await requestPD(env,user,data);
  ctx?.waitUntil(notifyPD(env,data.id));
  return response(result);
 }
 if(data?.action==='fpar-draft'){
  if(!financeDashboardAccess(user))fail(403,'Akses keuangan diperlukan.');
  return saveDraft(env,user,data.amount,history.closing.bankClosing,statementKey);
 }
 if(data?.action==='salary-reserve'){
  if(!financeOwner(user))fail(403,'Hanya Direktur.');
  if(data.revision!==await sha(rawHistory)||data.value!==28606500)fail(409,'Muat ulang posisi gaji.');
  const report=await payrollReport(env,user);
  const staff=report.staff.filter(s=>s.id==='staff:riena-rachmatillah');
  if(!history.closing.asOf.startsWith('2026')||report.sourceAsOf!==history.closing.asOf||
    report.bankBalance!==history.closing.bankClosing||staff.length!==1||staff[0].position!==-6606500||
    staff[0].monthlySalary!==5500000||!(report.generalSaving>=data.value))fail(409,'Posisi gaji atau kas berubah. Periksa kembali.');
  const now=new Date();
  applyTransfer(history.closing,{id:reserveId,from:'YG',to:'STAFF',actor:user.email,createdAt:now.toISOString(),
    date:now.toLocaleDateString('sv-SE',{timeZone:'Asia/Jakarta'}),cutoff:history.closing.transactionCount,
    value:data.value,items:[{name:'Riena Rachmatillah',amount:data.value}],
    reason:'Saving Umum YG · Penyelesaian talangan dan cadangan gaji empat bulan'});
  const result=await q(env,'UPDATE finance_settings SET setting_value=? WHERE setting_key=? AND setting_value=?',JSON.stringify(history),historyKey,rawHistory).run();
  if(!result.meta.changes)fail(409,'Register berubah. Periksa kembali.');
  return response({saved:true});
 }
 if(data?.action==='approve-archive'){
  if(!financeOwner(user))fail(403,'Hanya Direktur dapat menyetujui arsip.');
  const snapshot=await readIntegratedFinance(env,undefined,{reconcileAdvances:false});
  const candidates=arcPjum(snapshot,true)?.requests.filter(r=>r.approval&&r.approval.report===data.approval?.report)||[];
  const item=candidates[0]?.approval;
  if(candidates.length!==1||!item||Object.keys(item).some(k=>item[k]!==data.approval[k]))fail(409,'Status atau nilai arsip berubah. Muat ulang rekap.');
  const decision={...item,actor:user.email,at:new Date().toISOString()};
  const result=await env.DB.batch([
   q(env,"INSERT OR IGNORE INTO finance_settings(setting_key,setting_value) VALUES(?,?)",'archive_director_approval:'+item.report,JSON.stringify(decision)),
   q(env,"INSERT INTO audit(actor,action,target,created_at) SELECT ?, 'archive_pjum_approve', ?, CURRENT_TIMESTAMP WHERE changes()=1",user.id,item.report)
  ]);
  if(result[0].meta.changes!==1)fail(409,'Keputusan sudah tercatat. Muat ulang rekap.');
  return response({saved:true});
 }
 if(data?.action==='contract')return response(await writeContract(env,user,data,history.closing));
 if(data?.action==='restoration'){
  if(!financeOwner(user))fail(403,'Akses Direktur diperlukan.');
  const old=(await q(env,'SELECT setting_value FROM finance_settings WHERE setting_key=?',restorationKey).first())?.setting_value||'';
  if(data.revision!==await sha(old))fail(409,'Data berubah. Muat ulang halaman.');
  try{parseRestoration(data.text);}catch(e){fail(400,e.message);}
  const op=old?q(env,'UPDATE finance_settings SET setting_value=? WHERE setting_key=? AND setting_value=?',data.text,restorationKey,old):q(env,'INSERT OR IGNORE INTO finance_settings(setting_value,setting_key) VALUES(?,?)',data.text,restorationKey);
  const version=crypto.randomUUID();
  const result=await env.DB.batch([op,
   q(env,"INSERT INTO finance_settings(setting_key,setting_value) SELECT ?,? WHERE changes()=1",'contract_version:'+version,JSON.stringify({key:'RESTO',actor:user.id,at:new Date().toISOString(),before:old,after:data.text})),
   q(env,"INSERT INTO audit(actor,action,target,created_at) SELECT ?, 'restoration_update', ?, CURRENT_TIMESTAMP WHERE changes()=1",user.id,version)]);
  if(result[0].meta.changes!==1)fail(409,'Data sudah berubah.');
  return response({saved:true});
 }

 if(data?.action==='journal')return response(await postSheet(env,user,history,rawHistory,data));
 if(data?.action==='arc-salary'){
  if(!financeOwner(user))fail(403,'Akses Direktur diperlukan.');
  if(data.revision!==await sha(rawHistory))fail(409,'Data berubah. Muat ulang halaman.');
  const report=await readAramco(env.DB,history.closing);
  if(!report.rows.some(r=>r.date==='2026-12-18'&&r.grant&&r.amount===19090383875&&r.invoice?.number==='12/YG-GEC/26'&&r.invoice.final))
   fail(409,'Invoice final belum cocok.');
  const next=planArcSalary(history,user,data);
  const result=await q(env,"UPDATE finance_settings SET setting_value=? WHERE setting_key=? AND setting_value=?",JSON.stringify(next),historyKey,rawHistory).run();
  if(!result.meta.changes)fail(409,'Register berubah. Periksa kembali.');
  return response({saved:true});
 }
 if(data?.action==='spm-saving-reassignment-correction'){
  if(!financeOwner(user))fail(403,'Akses Direktur diperlukan.');
  if(data.revision!==await sha(rawHistory))fail(409,'Register berubah. Muat ulang halaman.');
  const previous=(await q(env,'SELECT setting_value FROM finance_settings WHERE setting_key=?',spmReassignmentKey).first())?.setting_value;
  const record=previous?JSON.parse(previous):null;
  if(!record||record.correction)fail(409,'Pengalihan belum tercatat atau koreksi sudah dibukukan.');
  const report=await payrollReport(env,user);
  const riandra=report.staff.find(row=>row.id===staffKey(spmReassignment.from));
  const riena=report.staff.find(row=>row.id===staffKey(spmReassignment.to));
  if(report.sourceAsOf!=='2026-12-20'||report.bankBalance!==history.closing.bankClosing||
    riandra?.position!==spmReassignment.reserve||riena?.position!==44337000)
   fail(409,'Saldo staf berubah. Periksa laporan gaji.');
  const at=new Date();
  const correction={amount:spmReassignmentCorrection,actor:user.email,createdAt:at.toISOString(),
   date:at.toLocaleDateString('sv-SE',{timeZone:'Asia/Jakarta'}),reason:'Cadangan THR Riandra setelah gaji Desember 2026'};
  const result=await q(env,`UPDATE finance_settings SET setting_value=? WHERE setting_key=? AND setting_value=?
   AND EXISTS (SELECT 1 FROM finance_settings WHERE setting_key=? AND setting_value=?)`,
   JSON.stringify({...record,correction}),spmReassignmentKey,previous,historyKey,rawHistory).run();
  if(result.meta.changes!==1)fail(409,'Register berubah atau koreksi sudah dibukukan.');
  return response({saved:true});
 }
 if(data?.action==='spm-saving-reassignment'){
  if(!financeOwner(user))fail(403,'Akses Direktur diperlukan.');
  if(data.revision!==await sha(rawHistory))fail(409,'Register berubah. Muat ulang halaman.');
  const report=await payrollReport(env,user);
  const from=report.staff.find(row=>row.id===staffKey(spmReassignment.from));
  const to=report.staff.find(row=>row.id===staffKey(spmReassignment.to));
  if(!spmManagementStatus(history).allocation||report.sourceAsOf!=='2026-12-20'||report.bankBalance!==history.closing.bankClosing||
     from?.position!==spmReassignment.previousBalance||from.monthlySalary!==spmReassignment.monthlySalary||
     !Number.isSafeInteger(to?.position)||to.position<0)
    fail(409,'Alokasi atau saldo staf berubah. Periksa laporan gaji sebelum meneruskan.');
  const at=new Date();
  const record={...spmReassignment,sourceAsOf:report.sourceAsOf,date:at.toLocaleDateString('sv-SE',{timeZone:'Asia/Jakarta'}),
   nextSpmManagementRecipient:spmReassignment.to,actor:user.email,createdAt:at.toISOString()};
  const result=await q(env,`INSERT OR IGNORE INTO finance_settings (setting_key,setting_value)
   SELECT ?,? WHERE EXISTS(SELECT 1 FROM finance_settings WHERE setting_key=? AND setting_value=?)`,
   spmReassignmentKey,JSON.stringify(record),historyKey,rawHistory).run();
  if(result.meta.changes!==1)fail(409,'Pengalihan telah tercatat atau register berubah.');
  return response({saved:true});
 }
 if(['spm-management-allocate','spm-management-repay'].includes(data?.action)){
  if(data.revision!==await sha(rawHistory))fail(409,'Data berubah. Muat ulang halaman.');
  const next=planSpmManagement(history,user,data.action);
  const result=await q(env,'UPDATE finance_settings SET setting_value=? WHERE setting_key=? AND setting_value=?',JSON.stringify(next),historyKey,rawHistory).run();
  if(!result.meta.changes)fail(409,'Register berubah. Periksa kembali.');
  return response({saved:true});
 }
 if(data?.action==='closeout'){
  if(data.revision!==await sha(rawHistory))fail(409,'Data berubah. Muat ulang halaman.');
  const next=planTransfer(history,user,data);
  const result=await q(env,"UPDATE finance_settings SET setting_value=? WHERE setting_key=? AND setting_value=?",JSON.stringify(next),historyKey,rawHistory).run();
  if(!result.meta.changes)fail(409,'Data berubah. Muat ulang halaman.');
  return response({saved:true});
 }
 if(!['preview','save'].includes(data?.action))fail(400,'Pilih pratinjau atau simpan.');
 const [workflows,donations]=await Promise.all([q(env,'SELECT * FROM yg_advance_requests ORDER BY seq').all(),savedDonations(env)]);
 const advances=integrateFinance([],workflows.results,null).records;
 const projects=[...history.closing.projects.map(p=>({key:p.key,label:labels[p.key]||p.name||p.label||p.key})),...['YG','STAFF_PENDING'].map(key=>({key,label:labels[key]}))];
 if(projects.some(p=>p.key==='APRIL'))projects.push({key:'APRIL_SERVICES',label:'APRIL Dayun · Dana Jasa'},{key:'APRIL_ACTIVITIES',label:'APRIL Dayun · Dana Kegiatan'});
 const draft=planBankRows(parseMandiriPaste(data.text),history.closing).map(row=>isCheck699042(row)?{...row,bucket:check699042.key}:suggest(row,projects,advances,donations));
 if(draft.some(r=>donations.some(({payload:p})=>p.businessAccount&&r.credit>0&&
   (normalize(r.reference)===normalize(p.reference)||r.date===p.date&&cents(r.credit)===cents(p.amount)))))
  fail(409,'Verifikasi rekening asal. Donasi Tabungan Bisnis tidak dapat diimpor ke register Bintaro.');
 if(draft.some(isCheck699042))projects.push({key:check699042.key,label:check699042.label});
 const paymentItems=[...advancePaymentItems(workflows.results).filter(p=>!p.reference?.startsWith('PKU:')),...await paidClaimItems(env,draft.filter(r=>r.status==='new'&&!isCheck699042(r)))];
 for(const [i,row] of draft.entries()){
  if(row.status!=='new'||isCheck699042(row)||!row.debit)continue;
  const combined=combinedAllocation(paymentItems,{...row,debit:cents(row.debit)});
  if(!combined||!combined.allocations.every(a=>projects.some(p=>p.key===a.bucket)))continue;
  // Bind the preview choice to the exact document set and allocations.
  row.combined=combined;
  row.bucket='UM_GROUP_'+i+'_'+(await sha(JSON.stringify(combined))).slice(0,16);
  row.um=combined.docs.join(' + ');
  projects.push({key:row.bucket,label:'UM gabungan · '+combined.allocations.map(a=>a.bucket+' Rp'+(-a.amount).toLocaleString('id-ID')).join(' + ')});
 }
 const plans=[];
 let account;
 for(const row of draft){
  const tag=identify(row);
  if(!tag)continue;
  if(!financeOwner(user)&&(!env.PAYROLL_FINANCE_EMAIL||env.PAYROLL_FINANCE_EMAIL.toLowerCase()!==user.email.toLowerCase()))fail(403,'Perlu akses Direktur atau Finance.');
  const checkPattern=new RegExp('(?:^|\\D)0*'+tag.check+'(?:\\D|$)');
  if(plans.some(p=>p.doc.check===tag.check)||history.closing.entries.some(e=>e.debit&&checkPattern.test(e.description+' '+e.reference)))fail(409,'Nomor cek sudah digunakan.');
  const docs=tag.pay?(await q(env,"SELECT r.id,r.period,r.items,r.version,r.created_at,r.status,r.total,(SELECT COUNT(*) FROM yg_payroll_payments p WHERE p.request_id=r.id) payments FROM yg_payroll_requests r WHERE period=? AND status='approved' AND cancelled_at IS NULL",row.date.slice(0,7)).all()).results:advancePaymentItems(workflows.results);
  const doc=matchDocument(row,tag,docs,staffKey);
  if(plans.some(p=>p.doc.id===doc.id))fail(409,'Dokumen sudah digunakan.');
  if(tag.pay){
   projects.push({key:doc.bucket,label:'Saving gaji · '+doc.number+' · cek '+doc.check});
  }else doc.version=workflows.results.find(r=>r.id===doc.id).version;
  row.bucket=doc.bucket;
  row.um=tag.pay?'Gaji kolektif '+doc.number:doc.number;
  plans.push({row,doc});
 }
 const revision=plans.length?await sha(rawHistory+JSON.stringify(plans)):await sha(rawHistory);
 if(data.action==='preview')return response({rows:draft,projects,revision,balance:history.closing.bankClosing});
 if(data.revision!==revision)fail(409,'Register sudah berubah. Periksa ulang sebelum menyimpan.');
 const rows=draft.filter(row=>row.status==='new');
 if(!rows.length)return response({saved:0,balance:history.closing.bankClosing});
 if(rows.some(row=>String(data.choices?.[row.key]).startsWith('UM_GROUP_')&&(!row.combined||row.bucket!==data.choices[row.key])))fail(409,'Alokasi UM berubah. Ulangi pratinjau.');
 if(!data.choices||rows.some(row=>isCheck699042(row)?data.choices[row.key]!==check699042.key:data.choices[row.key]===check699042.key||row.debit>0&&data.choices[row.key]==='STAFF_PENDING'||!projects.some(p=>p.key===data.choices[row.key])||row.bucket&&(row.um||row.donation)&&data.choices[row.key]!==row.bucket&&!(row.bucket==='APRIL'&&['APRIL_SERVICES','APRIL_ACTIVITIES'].includes(data.choices[row.key]))))fail(400,'Pilih pos dana untuk setiap mutasi baru.');
 for(const row of rows){
  const plan=plans.find(p=>p.row===row);
  if((plan&&data.choices[row.key]!==plan.doc.bucket)||(!plan&&String(data.choices[row.key]).startsWith('PAYROLL_')))fail(409,'Pos tidak sesuai dengan formulir.');
 }
 if(plans.length){
  const {entries}=await postedJournalSources(env);
  for(const plan of plans){
   plan.index=history.closing.entries.length+rows.indexOf(plan.row);
   if(entries.some(e=>e.requestId===plan.doc.id||e.date===plan.row.date&&e.amount===cents(plan.row.debit)&&e.credit==='1102 · Bank'))fail(409,'Pembayaran telah dijurnal. Periksa sumber.');
  }
  if(plans.some(p=>p.doc.pay))account=(await readPayrollBase(env,user)).bank.account;
 }
 const previousUpdates=JSON.parse(rawUpdates);
 if(previousUpdates.some(update=>update.row.archiveIndex>=history.closing.entries.length))fail(409,'Register memiliki impor yang sedang diterapkan. Periksa kembali setelah register sinkron.');
 const result=appendLiveBank(history,rows,data.choices,user.email);
 // The two private settings are updated in one compare-and-swap statement.
 const sql='WITH matches AS MATERIALIZED (SELECT COUNT(*) AS total FROM finance_settings WHERE (setting_key=? AND setting_value=?) OR (setting_key=? AND setting_value=?)) UPDATE finance_settings SET setting_value=CASE setting_key WHEN ? THEN ? ELSE ? END WHERE setting_key IN (?,?) AND (SELECT total FROM matches)=2 AND (SELECT COUNT(*) FROM finance_settings WHERE setting_key GLOB \'journal_manual:*\' AND json_extract(setting_value,\'$.businessAccount\') IS NOT NULL)=?';
 const snapshot=JSON.stringify(result.history);
 const links=[];
 const repeats=new Set(rows.filter((row,i)=>row.donation&&rows.findIndex(other=>other.donation===row.donation)!==i).map(row=>row.donation));
 for(const [i,row] of rows.entries()){
  if(!row.donation||repeats.has(row.donation))continue;
  const donor=donations.find(d=>d.id===row.donation);
  const bankId=row.date.slice(0,4)+':'+result.updates[i].row.archiveIndex;
  links.push(q(env,"UPDATE yg_donations SET payload=json_set(payload,'$.bankId',?),version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND version=? AND json_extract(payload,'$.bankId') IS NULL AND EXISTS(SELECT 1 FROM finance_settings WHERE setting_key=? AND setting_value=?)",bankId,donor.id,donor.version,historyKey,snapshot));
 }
 const saved=await env.DB.batch([
  q(env,sql,historyKey,rawHistory,updatesKey,rawUpdates,historyKey,snapshot,JSON.stringify([...previousUpdates,...result.updates]),historyKey,updatesKey,donations.filter(d=>d.payload.businessAccount).length),
  q(env,"INSERT INTO audit(actor,action,target,created_at) SELECT ?, 'bank_import', ?, CURRENT_TIMESTAMP WHERE changes()=2",user.id,crypto.randomUUID()),
  ...(plans.length?[q(env,"SELECT CASE WHEN changes()=1 THEN 1 ELSE json('stale register') END AS matched"),...postingBatch(env,user,plans,account,result.history)]:[]),
  ...links,
  queueEvidence(env,rows.map((r,i)=>ticket('BTR',r.date.slice(0,4)+':'+result.updates[i].row.archiveIndex,r)),historyKey,snapshot),
 ]);
 if(![2,3].includes(saved[0].meta.changes))fail(409,'Register sudah berubah. Periksa ulang sebelum menyimpan.');
 ctx?.waitUntil(reconcileAdvanceDisbursements(env,result.history).catch(()=>{}));
 return response({saved:rows.length,balance:result.history.closing.bankClosing,asOf:result.history.closing.asOf});
}

// Read-only projection. Core Fund 2025 was settled in the imported register,
// before the close: prefix and live transfer cutoff were introduced.
function closeoutHistory(c){
 const moves=c.transfers.filter(t=>t.to==='YG'&&!t.bankId&&(t.id?.startsWith?.('close:')||t.cutoff));
 const core=k=>k==='CORE25'||k==='AK_CORE_2025';
 const p=c.projects.find(x=>core(x.key));
 const legacy=c.transfers.filter(t=>core(t.from)&&t.to==='YG'&&Number(t.value)===230);
 const reason='Donasi internal saldo akhir Core Fund 2025 ke Saving Umum YG';
 if(!moves.some(t=>core(t.from)) && legacy.length===1){
  const t=legacy[0];
  moves.push({...t,date:t.date||'Arsip',reason:t.reason?reason+' · '+t.reason:reason});
 }else if(p && !legacy.length && !c.transfers.some(t=>core(t.from)) &&
   p.balance===0 && p.incoming===15000000 && p.outgoing===14999770 &&
   (p.opening??0)===0 && /ditutup.*saving umum/i.test(p.status||'')){
  moves.push({from:p.key,date:'Arsip',value:p.incoming-p.outgoing,reason});
 }
 return moves.map(({from,date,value,reason})=>({from,date,value,reason}));
}
