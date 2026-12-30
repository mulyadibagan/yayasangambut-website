import {pjumDetail,verifiedRefundCredit} from './advances.mjs';
import {cleanPjum,matchPjum} from './pjum-match.mjs';
import {financeProject,savingGatheringAdvanceId} from './finance-integration.mjs';
import {bankIdentity,pjumRecognition,pjumBankEntries} from './finance-monthly-sources.mjs';
import {today} from './pjum-evidence.mjs';
const actor='bank-reconciliation@system.invalid';
const day=86400000;
const lastSubmit="SELECT id FROM yg_advance_events WHERE request_id=yg_advance_requests.id AND action='report_submit' ORDER BY version DESC LIMIT 1";
const revision='SELECT coalesce(max(seq),0) FROM yg_book_log';
const ref=v=>String(v||'').trim().toUpperCase().replace(/^(CK|JM)[ -]*/,'').replace(/^0+(?=\d+$)/,'');
export function phase(submitted,now){
 const elapsed=now-Date.parse(submitted);
 return elapsed>=2*day?48:elapsed>=day?24:0;
}
export async function remind(db,row,at){
 const report=JSON.parse(row.report);
 const number=String(report.report_number||row.id).replace(/[\r\n]+/g,' ').slice(0,90);
 const payload={action:'sendPjumSubmission',recipient:'rienaprasiddha@yayasangambut.org',
  number:'Pengingat 24 jam · '+number,amount:row.actual,advanceAmount:row.total,requestId:row.id,
  notificationKey:'pjum:'+crypto.randomUUID(),reminderFor:row.submission};
 return db.prepare(`INSERT INTO yg_pjum_review_emails(id,request_id,payload,next_attempt_at)
 SELECT ?,id,?,? FROM yg_advance_requests WHERE id=? AND status='pjum_submitted' AND version=? AND (?)=(${lastSubmit})
 ON CONFLICT(id) DO NOTHING`).bind('reminder24:'+row.submission,JSON.stringify(payload),at,row.id,row.version,row.submission).run();
}
// Reviewed attachment manifests bind the exact bytes and page sequence to one workflow.
// Never treat arbitrary unused pages as supporting documents.
const manifests=new Map([
 ['b4397146-3c90-42a0-993e-289c778374a7',{
  count:22,active:'9c857a384a6978038d337f87f7734257dcc31e4a33649a5213ae035dd3087dd3',
  archive:'2535677ad1c21a1f60093915d5fa35eeb88cae06bf3f1721070c9766ba31e17c',
  pages:30,role:'source_archive'}],
 [savingGatheringAdvanceId,{
  count:13,active:'d8fe3222597856308003ef2b1dfdd63e2e4c23b40fa33c58945838681a44c40f',
  pages:20,role:'attachment_receipt_01'}]
]);
export async function mapSupportingPages(env,row,data){
 const spec=manifests.get(row.id),items=data.report?.items,unused=data.checks?.unused;
 if(!spec||!unused?.length||items?.length!==spec.count)return;
 const active=items[0].file_id;
 if(!active||items.some((it,i)=>it.file_id!==active||it.page!==i+1||Number(it.receipt_no)!==i+1))return;
 const first=spec.archive?1:spec.count+1,source=unused[0].file_id;
 if((source!==active)!==!!spec.archive||unused.length!==spec.pages-first+1||
    unused.some((v,i)=>v.file_id!==source||v.page!==first+i))return;
 const keys=await env.DB.prepare("SELECT id,storage_key FROM yg_advance_files WHERE request_id=? AND purpose='pjum' AND mime='application/pdf' AND id IN (?,?)").bind(row.id,active,source).all();
 for(const f of new Set([active,source])){
  const key=keys.results.find(v=>v.id===f)?.storage_key;
  if(!key)return;
  const obj=await env.MEDIA.get(key);
  if(!obj)return;
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await obj.arrayBuffer())),v=>v.toString(16).padStart(2,'0')).join('');
  if(digest!==(f===active?spec.active:spec.archive))return;
 }
 data.supportingPages={file:source,first,last:spec.pages,role:spec.role,active};
}
function mapped(data,p){
 const m=data.supportingPages;
 return (m&&p.file_id===m.file&&p.page>=m.first&&p.page<=m.last)||
  data.ocr?.some(o=>o.file_id===p.file_id&&o.page===p.page&&o.result?.document_type==='spk');
}
async function deadlineDetail(env,row){
 const data=await pjumDetail(env,row);
 try{await mapSupportingPages(env,row,data);}catch{console.warn('PJUM attachment verification unavailable',row.id);}
 return data;
}
export function evidenceReady(row,data){
 const {report,checks,drive,files}=data;
 // A review is bound to the exact receipt by receiptChecks. Keep original OCR for audit.
 if(!checks?.complete||checks.unresolved||checks.rows.length!==report.items.length)return false;
 const extra=checks.unused||[];
 if(extra.some(p=>!mapped(data,p)))return false;
 let warnings=extra.length;
 for(const c of checks.rows){
  if(c.issues.length||c.result?.document_type==='spk')return false;
  if(c.resolved&&c.manual?.status==='matched'&&c.manual.actor_email&&c.manual.created_at){
   if(c.comparisons.some(v=>v.field==='amount'&&v.status==='Berbeda'))return false;
   warnings+=c.warnings.length;
  }else if(!c.read||c.warnings.length||c.notes.length||c.comparisons.some(v=>v.status!=='Cocok'))return false;
 }
 const reviewed={...checks,rows:checks.rows.map(c=>c.resolved?{...c,notes:[]}:c),matched:checks.rows.length,warnings:checks.warnings-warnings};
 if(!cleanPjum(report,reviewed,row.actual)||
    !files.some(f=>f.purpose==='pjum'&&/\.xlsx$/i.test(f.filename))||!drive.enabled)return false;
 return files.filter(f=>['pjum','settlement'].includes(f.purpose)).every(f=>
  drive.files.some(x=>x.file_id===f.id&&x.status==='archived'&&x.web_url));
}
// A short/blank statement reference is not a transaction ID. Accept the physical
// credit only with the archived proof matched by postedAdvanceRefund, the
// register settlement, and one posted Bank -> UM line (checked again below).
function journalCredit(row,data,history,all,asOf,u,r,project){
 const proof=data.postedRefund,bank=bankIdentity(proof?.bankId);
 if(!bank||!proof.posting||!proof.journalId||proof.amount*100!==u.refund||
    !data.files.some(f=>f.purpose==='settlement')||u.settlements?.length!==1)return;
 const [settled]=u.settlements;
 if(settled.kind!=='refund'||settled.reportId!==r.id||settled.date!==proof.date||settled.amount!==u.refund)return;
 const parts=history.rows.filter(b=>bankIdentity(b.id)===bank),b=parts[0];
 if(parts.length!==1||b.dateIssue||b.date!==proof.date||b.date<row.paid_date||b.date>asOf||
    financeProject(b.project)!==project||b.credit!==u.refund||b.debit!==0||
    ref(b.reference)!==ref(settled.reference))return;
 if((history.verifiedReturns||[]).some(l=>String(l.index)===bank.split(':')[1]||l.umId===u.id||l.pjumId===r.id))return;
 const reference='MANDIRI:'+bank;
 if(all.some(x=>x.id!==row.id&&x.settlement_reference&&
   [ref(reference),ref(b.reference),ref(proof.journalId)].includes(ref(x.settlement_reference))))return;
 return {credit:b,reference};
}
export function plan(row,data,all,history,input,asOf,blocked=()=>{}){
 return buildPlan(row,data,all,history,input,asOf,blocked,false);
}
// Post only newly settled excess claims. The original payment stays untouched.
export function reimbursementPlan(row,data,all,history,input,asOf){
 const project=financeProject(data.payload.project_id),id='UM-WORKFLOW-'+row.id,reportId='PJUM-WORKFLOW-'+row.id;
 const {register,entries,documents}=input;
 const delta=(row.actual-row.total)*100;
 const settled=data.events?.find(e=>e.action==='settle'&&e.version===row.version&&e.actor_email.toLowerCase()==='rienaprasiddha@yayasangambut.org')?.snapshot;
 if(row.legacy_id||row.status!=='closed'||!row.approval_id||!settled?.verifiedPostingV1||settled.direction!=='reimbursement'||
    !Number.isSafeInteger(delta)||delta<=0||settled.amount*100!==delta||settled.reference!==row.settlement_reference||
    !/[A-Z1-9]/.test(ref(settled.reference))||ref(settled.reference)==='99101'||ref(settled.reference)===ref(row.payment_reference)||
    !data.report.report_number||!data.files.some(f=>f.purpose==='pjum'&&/\.pdf$/i.test(f.filename))||
    !data.files.some(f=>f.purpose==='settlement')||!evidenceReady(row,data)||
    /jasa tim|honorarium|payroll|gaji|sewa|aset tetap/i.test(data.payload.activity||'')||
    data.report.items.some(i=>/^APRIL-JASA-UM/i.test(i.activity_code||'')))return;
 const claims=register.projects.filter(p=>p.id===project).flatMap(p=>p.requests).filter(u=>u.id===id);
 const u=claims[0],r=u?.reports?.[0],s=u?.settlements?.[0];
 if(claims.length!==1||!u.paid||u.amount!==row.total*100||u.approved!==row.actual*100||u.refund||u.draft||u.underReview||
    u.reimbursement!==delta||u.reports.length!==1||!r?.approved||!r.submitted||r.workflowStatus!=='closed'||r.id!==reportId||
    r.number!==data.report.report_number||r.date!==data.report.report_date||r.amount!==u.approved||r.url!=='/finance/advances?id='+row.id||
    u.settlements?.length!==1||s.kind!=='reimbursement'||s.reportId!==r.id||s.amount!==delta||s.date!==settled.date||
    ref(s.reference)!==ref(settled.reference)||s.date>asOf||register.warnings?.some(w=>[id,reportId].includes(w.id)))return;
 const date=new Date(r.approvalDate).toLocaleDateString('sv-SE',{timeZone:'Asia/Jakarta'});
 if(!/^\d{4}-\d\d-\d\d$/.test(date)||date<r.date||date>s.date)return;
 const both=[ref(row.payment_reference),ref(s.reference)];
 if(all.some(x=>x.id!==row.id&&[x.payment_reference,x.settlement_reference].some(v=>v&&both.includes(ref(v))))||
    register.claims?.some(c=>c.payment_reference&&both.includes(ref(c.payment_reference))))return;
 const banks=history.rows;
 const pick=(reference,day,amount)=>{
  const list=banks.filter(b=>!b.dateIssue&&b.date===day&&financeProject(b.project)===project&&b.debit===amount&&b.credit===0&&
   [b.reference,/\b(?:CK|JM)[ -]+(\d+)/i.exec(b.description)?.[1]].some(v=>ref(v)===ref(reference)));
  const key=bankIdentity(list[0]?.id);
  if(list.length===1&&key&&banks.filter(b=>bankIdentity(b.id)===key).length===1)return key;
 };
 const p=pick(row.payment_reference,row.paid_date,u.amount),b=pick(s.reference,s.date,delta);
 if(!p||!b||p===b||!/[A-Z1-9]/.test(ref(row.payment_reference))||ref(row.payment_reference)==='99101'||row.paid_date>r.date||
    register.allocationIssues?.some(x=>[p,b].includes(x.bank)))return;
 const payments=entries.filter(e=>bankIdentity(e.bankId)===p),paid=payments[0];
 if(payments.length!==1||!paid.posted||!paid.source||!documents.get(paid)?.size||paid.date!==row.paid_date||paid.amount!==u.amount||
    financeProject(paid.project)!==project||paid.debit!=='117 · Uang muka kegiatan'||paid.credit!=='1102 · Bank'||paid.requestId&&paid.requestId!==id)return;
 if(register.projects.some(g=>g.requests.some(other=>other.id!==id&&
  [other.paymentReference,...(other.settlements||[]).map(m=>m.reference)].some(v=>v&&both.includes(ref(v))))))return;
 if(entries.some(e=>e!==paid&&(bankIdentity(e.bankId)===b||e.requestId===id||e.reports?.some(t=>t.id===r.id||t.url===r.url)||
   e.relatedMovements?.some(v=>[p,b].includes(bankIdentity(v)))||e.source?.startsWith('JV-PJUM-'+r.id)||
   !e.bankId&&((e.date===s.date&&e.credit==='1102 · Bank'&&e.amount===delta)||
   financeProject(e.project)===project&&[delta,u.amount,r.amount].includes(e.amount)&&e.debit?.startsWith('5')))))return;
 const lines=pjumRecognition({id:project},u,date,paid);
 const bank=pjumBankEntries({id:project},u,new Map([[b,banks.find(v=>bankIdentity(v.id)===b)]]),lines);
 if(lines.length!==2||bank.length!==1||lines[1].amount!==delta||bank[0].amount!==delta)return;
 return {line:lines[0],lines:lines.map(e=>({...e,reviewedRealization:true,relatedMovements:[p,b]})),bank:bank[0]};
}

export function buildPlan(row,data,all,history,input,asOf,blocked,approvedByDirector){

 if(!evidenceReady(row,data)){
  const c=data.checks;
  if(!c?.complete||c.unresolved)return void blocked('Kuitansi belum lengkap atau belum dikonfirmasi');
  if(c.rows.some(x=>x.comparisons.some(v=>v.field==='amount'&&v.status==='Berbeda')))return void blocked('Nominal kuitansi berbeda dari laporan');
  if(c.unused?.some(p=>!mapped(data,p)))return void blocked('Ada halaman belum dipetakan sebagai kuitansi atau SPK');
  return void blocked('Periksa arsip Drive, Excel, total dan konfirmasi kuitansi');
 }
 if(row.actual>row.total&&approvedByDirector)return reimbursementPlan(row,data,all,history,input,asOf);
 if(row.status!==(approvedByDirector?'closed':'pjum_submitted')||!row.payment_reference||(!approvedByDirector&&row.settlement_reference)||
    row.actual>row.total||all.some(x=>x.id!==row.id&&ref(x.payment_reference)===ref(row.payment_reference)))return void blocked('Status, referensi pencairan atau bukti belum memenuhi syarat');
 const id=row.legacy_id||'UM-WORKFLOW-'+row.id,reportId='PJUM-WORKFLOW-'+row.id;
 const project=financeProject(data.payload.project_id),date=data.report.report_date;
 const {register,entries,documents}=input;
 if(!project||!date||!row.paid_date||!data.report.report_number||!data.report.items.length)return void blocked('Proyek, tanggal atau nomor PJUM belum lengkap');
 const requests=register.projects.filter(p=>p.id===project).flatMap(p=>p.requests).filter(u=>u.id===id);
 const u=requests[0],r=u?.reports[0];
 if(requests.length!==1||!u.paid||u.reports.length!==1||r.id!==reportId||!r.submitted||!!r.approved!==approvedByDirector||r.date!==date||
    u.amount!==row.total*100||r.amount!==row.actual*100||u.underReview!==(approvedByDirector?0:r.amount)||u.draft||(approvedByDirector?u.approved!==r.amount:!!u.approved)||
    u.refund!==u.amount-r.amount||u.reimbursement||register.warnings?.some(x=>[id,reportId].includes(x.id)))return void blocked('Register UM, realisasi atau saldo pengembalian belum konsisten');
 if(approvedByDirector&&(r.workflowStatus!=='closed'||!r.url||r.number!==data.report.report_number||r.url!=='/finance/advances?id='+row.id||
    !data.files.some(f=>f.purpose==='pjum'&&/\.pdf$/i.test(f.filename))||
    entries.some(e=>financeProject(e.project)===project&&e.amount===r.amount&&e.debit?.startsWith('5'))))
  return void blocked('Verifikasi dokumen dan jurnal terkait');
 const linked=u.refund?journalCredit(row,data,history,all,asOf,u,r,project):null;
 const refund=linked?.credit||(u.refund?verifiedRefundCredit(row,data,history,all,asOf):null);
 if(u.refund&&!refund)return void blocked('Bukti pengembalian belum cocok dengan satu kredit bank');
 const proof={id:reportId,parentUmId:id,project,actualAmount:row.actual,advanceAmount:row.total,submittedAt:date,
  ...(refund?{bankStatus:'Cocok',bankAmount:u.refund/100,bankDate:refund.date,bankReference:refund.reference}:{})};
 const match=matchPjum({id,project,paymentDate:row.paid_date,paymentReference:row.payment_reference,advanceAmount:row.total},proof,history,financeProject,asOf,linked?.credit);
 if(!match||match.refund!==(refund?.id??null))return void blocked('Referensi pencairan atau pengembalian belum cocok dengan mutasi');
 const refs=[match.payment,match.refund].filter(Boolean).map(bankIdentity);
 if(refs.some(x=>!x)||new Set(refs).size!==refs.length)return void blocked('ID mutasi tidak valid atau dipakai dua kali');
 if(register.allocationIssues?.some(x=>refs.includes(x.bank)))return void blocked('Alokasi mutasi bermasalah');
 const checked=(bank,amount,dr,cr,date)=>{
  const list=entries.filter(e=>bankIdentity(e.bankId)===bank),e=list[0];
  return list.length===1&&e.posted&&e.date===date&&e.amount===amount&&financeProject(e.project)===project&&
   e.debit===dr&&e.credit===cr&&(!e.requestId||e.requestId===id)&&documents.get(e)?.size&&e;
 };
 const account='117 · Uang muka kegiatan',bank='1102 · Bank';
 const paid=checked(refs[0],u.amount,account,bank,row.paid_date);
 if(!paid?.source)return void blocked('Jurnal pencairan belum cocok dengan bukti, akun atau UM');
 if(refund&&checked(refs[1],u.refund,bank,account,refund.date)?.source!==data.postedRefund.journalId)
  return void blocked('Jurnal pengembalian belum cocok dengan bukti, akun atau UM');
 if(entries.some(e=>e.source==='JV-PJUM-'+reportId||e.reports?.some(x=>x.id===reportId||x.url&&x.url===r.url)||
  e.relatedMovements?.some(v=>refs.includes(bankIdentity(v)))||!e.bankId&&(e.requestId===id||
   financeProject(e.project)===project&&e.amount===r.amount&&(e.credit===account||e.debit==='5201 · Beban kegiatan program'))))return void blocked('Kemungkinan jurnal realisasi atau mutasi ganda');
 const approved={...u,approved:r.amount,reports:[{...r,approved:true,status:'Disetujui',workflowStatus:'closed'}]};
 let [line]=pjumRecognition({id:project},approved,date,paid);
 if(project==='YG'&&row.id===savingGatheringAdvanceId&&r.amount===2922041300&&refs[0]==='2026:144'&&refs[1]==='2026:158')
  line={source:'JV-PJUM-'+reportId,kind:'pjum',requestId:id,project,date,advance:u.number,url:u.url,reports:approved.reports,
   stage:'Realisasi PJUM',amount:r.amount,debit:'5201 · Beban kegiatan program',credit:account};
 if(approvedByDirector&&line){
  const items=data.report.items;
  const service=i=>/^APRIL-JASA-UM/i.test(i.activity_code||'');
  if(project==='APRIL'&&items.every(service))line.debit='522 · Beban jasa profesional';
  else if(items.some(service)||/jasa tim|honorarium|payroll|gaji|sewa|aset tetap/i.test(data.payload.activity||''))return void blocked('Periksa akun khusus');
 }
 if(!line)return void blocked('Belum ada aturan jurnal untuk pasangan UM dan PJUM ini');
 return {line:{...line,relatedMovements:refs,reviewedRealization:true,...(data.supportingPages?{supportingPages:data.supportingPages}:{})},reference:linked?.reference??refund?.reference??null};
}

export async function commit(db,row,{line,reference},at,rev,links){
 if(phase(row.submittedAt,Date.parse(at))!==48)return false;
 const event=crypto.randomUUID(),key='journal_pjum_posting:'+line.requestId;
 const note='Persetujuan otomatis 48 jam · '+line.source;
 const snapshot={source:'automatic_pjum_48h',submission:row.submission,submittedAt:row.submittedAt,
  actual:row.actual,advance:row.total,refs:line.relatedMovements,reference,journal:line.source,note};
 // D1 rolls the entire batch back on an insert constraint or period lock.
 const result=await db.batch([
  db.prepare(`UPDATE yg_advance_requests SET version=version+1,last_event=?,updated_at=?,status='closed',note=?,settlement_reference=?
   WHERE id=? AND version=? AND status='pjum_submitted' AND settlement_reference IS NULL
   AND ?=(${lastSubmit}) AND ?=(${revision})
   AND (SELECT setting_value FROM finance_settings WHERE setting_key='finance_reconciliation_v1') IS ?
   AND NOT EXISTS(SELECT 1 FROM yg_close WHERE month=?)
   AND NOT EXISTS(SELECT 1 FROM finance_settings WHERE setting_key=?)
   AND NOT EXISTS(SELECT 1 FROM yg_advance_requests other WHERE other.id<>yg_advance_requests.id AND other.settlement_reference=?)`)
   .bind(event,at,note,reference,row.id,row.version,row.submission,rev,links,line.date.slice(0,7),key,reference),
  db.prepare(`INSERT INTO yg_advance_events(id,request_id,actor_email,action,version,snapshot,created_at)
   SELECT ?,id,?,'report_approve',version,?,updated_at FROM yg_advance_requests WHERE id=? AND last_event=?`)
   .bind(event,actor,JSON.stringify(snapshot),row.id,event),
  db.prepare(`INSERT INTO finance_settings(setting_key,setting_value)
   SELECT ?,? FROM yg_advance_requests WHERE id=? AND last_event=?`)
   .bind(key,JSON.stringify([{...line,posted:true,postedBy:actor,postedAt:at}]),row.id,event)
 ]);
 return result[0].meta.changes===1;
}
export async function runDeadlines(env,now,install,read){
 const db=env.DB,at=new Date(now).toISOString();
 const {results:pending}=await db.prepare(`SELECT r.*,e.id AS submission,e.created_at AS submittedAt,
  EXISTS(SELECT 1 FROM yg_pjum_review_emails WHERE id='reminder24:'||e.id) AS reminded
  FROM yg_advance_requests r JOIN yg_advance_events e ON e.request_id=r.id AND e.action='report_submit'
  WHERE r.status='pjum_submitted' AND e.version=(SELECT MAX(version) FROM yg_advance_events WHERE request_id=r.id AND action='report_submit')
  AND e.created_at<=? ORDER BY e.created_at,r.id`).bind(new Date(now-day).toISOString()).all();
 if(!pending.length)return;
 const due=pending.filter(r=>phase(r.submittedAt,now)===48);
 // Stagger repeat checks, including when a report cannot pass automatically.
 const slot=Math.floor(now/300000);
 const batch=due.length?Array.from({length:Math.min(3,due.length)},(_,i)=>due[(slot*3+i)%due.length]):[];
 for(const r of pending)if(!r.reminded&&phase(r.submittedAt,now)>=24)await remind(db,r,at);
 if(!batch.length)return;
 const eligible=[];
 for(const row of batch){
  const data=await deadlineDetail(env,row);
  if(evidenceReady(row,data))eligible.push({row,data});
  else console.warn('PJUM 48h: evidence blocked',row.id,data.checks?.unresolved,data.checks?.unused?.length);
 }
 if(!eligible.length)return;
 await install(db);
 const {rev}=await db.prepare('SELECT ('+revision+') AS rev').first();
 const links=(await db.prepare("SELECT setting_value FROM finance_settings WHERE setting_key='finance_reconciliation_v1'").first())?.setting_value??null;
 const config=JSON.parse(links||'{}');
 const input=await read(env,new URL('/finance/controls',env.APP_ORIGIN));
 const history={rows:input.rows,verifiedReturns:[...(config.umReturns||[]),...(config.reportedUmReturns||[])]};
 const all=(await db.prepare('SELECT id,payment_reference,settlement_reference FROM yg_advance_requests').all()).results;
 for(const {row,data} of eligible){
  const decision=plan(row,data,all,history,input,today());
  if(!decision){console.warn("PJUM 48h: register or journal mismatch",row.id);continue;}
  if(await commit(db,row,decision,at,rev,links))break; // refresh register after any write
 }
}

// Read only. Use the same gates as the scheduled task and never call commit or remind.
export async function deadlineReview(env,waiting,input,closed,now=Date.now()){
 const due=waiting.filter(w=>phase(w.submitted,now)===48).slice(0,5);
 if(!due.length)return;
 const db=env.DB;
 try{
  const all=(await db.prepare('SELECT id,payment_reference,settlement_reference FROM yg_advance_requests').all()).results;
  const links=await db.prepare("SELECT setting_value FROM finance_settings WHERE setting_key='finance_reconciliation_v1'").first();
  const config=JSON.parse(links?.setting_value||'{}');
  const history={rows:input.rows,verifiedReturns:[...(config.umReturns||[]),...(config.reportedUmReturns||[])]};
  for(const w of due){
   try{
    const row=await db.prepare("SELECT * FROM yg_advance_requests WHERE id=? AND status='pjum_submitted'").bind(w.id).first();
    if(!row){w.reason='Status berubah, muat ulang';continue;}
    const data=await deadlineDetail(env,row);
    const decision=plan(row,data,all,history,input,today(),reason=>{w.reason=reason;});
    if(!decision)continue;
    const key='journal_pjum_posting:'+decision.line.requestId;
    const prior=await db.prepare('SELECT 1 AS present FROM finance_settings WHERE setting_key=?').bind(key).first();
    w.reason=prior?'Jurnal PJUM sudah ada, periksa status':
     closed.some(c=>c.month===decision.line.date.slice(0,7))?'Periode sudah ditutup':'Lolos pemeriksaan awal, menunggu proses otomatis';
   }catch{w.reason='Pemeriksaan data PJUM gagal';}
  }
 }catch{for(const w of due)w.reason='Register tidak tersedia untuk pemeriksaan';}
}

// Approval, proof and settlement are independent. Re-read all three before posting.
const approvedRows=condition=>`SELECT r.*,e.id AS approval_id,e.actor_email AS approver
 FROM yg_advance_requests r JOIN yg_advance_events e ON e.request_id=r.id
 AND e.action='report_approve' AND lower(e.actor_email)='mulyadi@yayasangambut.org'
 AND e.version=(SELECT max(version) FROM yg_advance_events WHERE request_id=r.id AND action='report_approve')
 WHERE r.status='closed' AND r.actual>0 AND ${condition}
 AND NOT EXISTS(SELECT 1 FROM yg_advance_events x WHERE x.request_id=r.id AND x.version>e.version
  AND x.action IN ('report','report_return','report_submit','report_check'))
 AND NOT EXISTS(SELECT 1 FROM finance_settings WHERE setting_key='journal_pjum_posting:'||coalesce(nullif(r.legacy_id,''),'UM-WORKFLOW-'||r.id))`;

const directorRows=approvedRows('r.actual<=r.total');
const insertRows=rows=>`INSERT INTO finance_settings(setting_key,setting_value)
 SELECT ?1,?2 WHERE EXISTS(SELECT 1 FROM (${rows}) WHERE id=?3 AND version=?4 AND approval_id=?5)
 AND (${revision})=?6
 AND (SELECT setting_value FROM finance_settings WHERE setting_key='finance_reconciliation_v1') IS ?7
 AND NOT EXISTS(SELECT 1 FROM yg_close WHERE month=?8)
 AND NOT EXISTS(SELECT 1 FROM finance_settings WHERE setting_key=?1)`;

export const insertApproved=insertRows(directorRows);
// Only a new Finance settlement can opt into this path. No historical backfill.
const excessRows=approvedRows(`r.actual>r.total AND r.legacy_id IS NULL AND EXISTS(
 SELECT 1 FROM yg_advance_events f WHERE f.request_id=r.id AND f.action='settle' AND f.version=r.version AND f.version>e.version
 AND lower(f.actor_email)='rienaprasiddha@yayasangambut.org' AND json_extract(f.snapshot,'$.verifiedPostingV1')=1)`);
export const insertExcess=insertRows(excessRows)+`
 AND NOT EXISTS(SELECT 1 FROM yg_close WHERE month=?9)
 AND NOT EXISTS(SELECT 1 FROM finance_settings WHERE setting_key=?10)
 AND (SELECT setting_value FROM finance_settings WHERE setting_key='finance_bank_history_v1')=?11`;
export const insertPayment=`INSERT INTO finance_settings(setting_key,setting_value)
 SELECT ?1,?2 WHERE EXISTS(SELECT 1 FROM finance_settings WHERE setting_key=?3 AND setting_value=?4)`;
export async function storeExcess(db,row,decision,rev,links,raw,stamp){
 const key='journal_pjum_posting:'+decision.line.requestId;
 const payment='journal_bank_posting:'+bankIdentity(decision.bank.bankId);
 const token=crypto.randomUUID();
 const value=JSON.stringify(decision.lines.map(e=>({...e,...stamp,postingToken:token})));
 const result=await db.batch([
  db.prepare(insertExcess).bind(key,value,row.id,row.version,row.approval_id,rev,links,decision.line.date.slice(0,7),decision.bank.date.slice(0,7),payment,raw),
  db.prepare(insertPayment).bind(payment,JSON.stringify({...decision.bank,...stamp,postingToken:token}),key,value)
 ]);
 return result[0].meta.changes&&result[1].meta.changes;
}

export async function postApproved(env,install,read,id=null,now=Date.now()){
 const db=env.DB;
 const {results:rows}=await db.prepare('SELECT * FROM ('+directorRows+' UNION ALL '+excessRows+') WHERE (?1 IS NULL OR id=?1) ORDER BY seq').bind(id).all();
 if(!rows.length)return;
 await install(db);
 const {rev}=await db.prepare('SELECT ('+revision+') AS rev').first();
 const links=(await db.prepare("SELECT setting_value FROM finance_settings WHERE setting_key='finance_reconciliation_v1'").first())?.setting_value??null;
 const bankRaw=rows.some(r=>r.actual>r.total)?(await db.prepare("SELECT setting_value FROM finance_settings WHERE setting_key='finance_bank_history_v1'").first())?.setting_value:null;
 const config=JSON.parse(links||'{}');
 const all=(await db.prepare('SELECT id,payment_reference,settlement_reference FROM yg_advance_requests').all()).results;
 let input;
 for(let n=0;n<Math.min(3,rows.length);n++){
  const row=rows[(Math.floor(now/300000)+n)%rows.length];
  try{
   const data=await deadlineDetail(env,row);
   if(!evidenceReady(row,data))continue;
   input??=await read(env,new URL('/finance/controls',env.APP_ORIGIN));
   const history={rows:input.rows,verifiedReturns:[...(config.umReturns||[]),...(config.reportedUmReturns||[])]};
   const decision=buildPlan(row,data,all,history,input,today(),reason=>console.warn('PJUM Director',row.id,reason),true);
   if(!decision)continue;
   const line=decision.line;
   if(decision.bank){
    if(bankRaw&&await storeExcess(db,row,decision,rev,links,bankRaw,{posted:true,postedAt:new Date().toISOString(),postedBy:actor,approvalEvent:row.approval_id,approvedBy:row.approver}))return line.source;
    continue;
   }
   const value=JSON.stringify([{...line,posted:true,postedAt:new Date().toISOString(),postedBy:actor,
    approvalEvent:row.approval_id,approvedBy:row.approver}]);
   const result=await db.prepare(insertApproved).bind('journal_pjum_posting:'+line.requestId,value,
    row.id,row.version,row.approval_id,rev,links,line.date.slice(0,7)).run();
   if(result.meta.changes)return line.source;
  }catch{console.warn('PJUM Director: periksa kontrol pembukuan',row.id);}
 }
}
