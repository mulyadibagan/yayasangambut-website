import {annualSeries} from './annual-advance.mjs';
import {reportName} from './report-archive.mjs';
import {receiptJob} from './receipt-queue.mjs';
import {matchPayments} from './advance-payment-match.mjs';
import {sheetReport} from './finance-sheet.mjs';
export {detail as pjumDetail};
import {financeProject,advanceProjectCode,officialAdvanceNumber,lastOriginalAdvanceSequence,readIntegratedFinance,savingGatheringAdvanceId} from './finance-integration.mjs';
import {advanceFilename} from './advance-filename.mjs';
import {reviewMessageId,queueUmReview,queuePjumSubmissionEmail,queueUmApprovalEmail,queuePjumReviewEmail,sendPjumReviewEmails} from './pjum-review-email.mjs';
import {advanceDriveStatus,archiveAdvanceFile,syncAdvanceDrive,savePrintWorkbook} from './advance-drive.mjs';
import {pkuEntries,overlayProjects} from './pku-ledger.mjs';
import {jpikAccess,jpikId,jpikCash,jpikPic} from './jpik-gci.mjs';
import {advanceProjects,projectSource,projectCommitments,checkJpikCommitment,linkAdvanceProject} from './advance-projects.mjs';
import {fail,now} from './core.mjs';
import {staffBank} from './payroll-staff-bank.mjs';
import {payrollSource,staffKey} from './payroll-data.mjs';
import {aprilCashAccess,financeOwner} from './finance-access.mjs';
import {advancesPage} from './advances-page.mjs';
import {legacySource} from './advance-legacy.mjs';
import {receiptReviewKey,receiptChecks,receiptImage,scanBatch,receiptPageCount,today} from './pjum-evidence.mjs';
import {loadBudget,saveBudget,budgetPage} from './project-budget.mjs';
import {loadAprilClaim,saveAprilClaim} from './april-activity-claims.mjs';
import {dayunWorkplanPage,loadDayunSchedule,projectDayunTimeline} from './dayun-workplan.mjs';

const applicantNames=new Map([
 ['mulyadi@yayasangambut.org','Mulyadi'],
 ['zamharier@yayasangambut.org','Zamharir'],
 ['rafimerbamas@yayasangambut.org','Rafi Merbamas'],
 ['rienaprasiddha@yayasangambut.org','Riena Rachmatillah']
]);
const applicants=new Set(applicantNames.keys());
async function applicantAccount(env,user){
 const name=applicantNames.get(user.email.toLowerCase());
 let record=await staffBank(env,name);
 if(!record?.account){
  const history=await q(env,`SELECT item.value AS recipient FROM yg_payroll_requests r,json_each(r.items) item
   WHERE r.cancelled_at IS NULL AND json_extract(item.value,'$.staff_id')=?
   AND length(trim(json_extract(item.value,'$.account')))>0 ORDER BY r.created_at DESC LIMIT 1`,staffKey(name)).first();
  if(history)record=JSON.parse(history.recipient);
 }
 if(!record?.account){
  try{record=(await payrollSource(env,user)).profiles?.profiles?.[name];}
  catch(error){if(error.status!==503)throw error;}
 }
 return record?.account?{bank:record.bank||'',account:record.account,account_name:record.account_name||name}:null;
}
export const advanceAccess=u=>!!u&&!u.disabled&&applicants.has(u.email?.toLowerCase());

const dayunRequestId='23763bf4-7376-4219-87fd-b783fe1858a1';
const dayunWorkbookId='1eEe3SyFtocAXLpm98VcdREhFLLceoRpO';
async function syncDayunReview(env,row){
 const {driveAccess}=await import('./agenda-drive.mjs');
 const {unzipSync,zipSync,strFromU8,strToU8}=await import('fflate');
 const {access}=await driveAccess(env);
 const headers={Authorization:'Bearer '+access};
 const fileUrl=id=>'https://www.googleapis.com/drive/v3/files/'+id+'?alt=media&supportsAllDrives=true';
 const workbook=await fetch(fileUrl(dayunWorkbookId),{headers});
 if(!workbook.ok||!workbook.headers.get('etag'))throw Error('Excel Drive belum dapat disinkronkan.');
 const files=unzipSync(new Uint8Array(await workbook.arrayBuffer()));
 const drawing='xl/drawings/drawing1.xml',rels='xl/drawings/_rels/drawing1.xml.rels';
 let shapes=strFromU8(files[drawing]),links=strFromU8(files[rels]);
 const anchor=shapes.match(/<xdr:oneCellAnchor>[\s\S]*?<\/xdr:oneCellAnchor>/)?.[0];
 if(!anchor)throw Error('Format gambar Excel berubah.');
 const events=(await detail(env,row)).events;
 const submission=events.filter(e=>e.action==='submit').at(-1);
 const returned=events.filter(e=>e.action==='return').at(-1);
 const current=submission&&(!returned||returned.version<submission.version);
 for(const [action,email,asset,col,id] of [
 ['check','rienaprasiddha@yayasangambut.org','1IKf9J2tf_mOUuae5UGnBmu0Q3YsyD0pw',2,801],
 ['approve','mulyadi@yayasangambut.org','1NqmkpEVt1U2yuwfyPV9K1I_hRfzf6sEB',4,802]]){
  const name='yg-review-'+action,ref='rIdYG'+id;
  shapes=shapes.replace(/<xdr:oneCellAnchor>[\s\S]*?<\/xdr:oneCellAnchor>/g,part=>part.includes('name="'+name+'"')?'':part);
  links=links.replace(/<Relationship\s[^>]*\/>/g,part=>part.includes('Id="'+ref+'"')?'':part);
  delete files['xl/media/'+name+'.png'];
  const event=current&&events.find(e=>e.version>submission.version&&e.action===action&&e.actor_email.toLowerCase()===email);
  if(!event)continue;
  const image=await fetch(fileUrl(asset),{headers});
  if(!image.ok)throw Error('Gambar tanda tangan belum dapat dibaca.');
  const bytes=new Uint8Array(await image.arrayBuffer());
  if(bytes[0]!==137||bytes[1]!==80)throw Error('Gambar tanda tangan tidak valid.');
  files['xl/media/'+name+'.png']=bytes;
  const dimensions=new DataView(bytes.buffer),w=dimensions.getUint32(16),h=dimensions.getUint32(20),scale=Math.min(140/w,80/h);
  const shape=anchor.replace(/<xdr:col>\d+/, '<xdr:col>'+col).replace(/<xdr:row>\d+/,'<xdr:row>25').replace(/<xdr:ext [^>]+\/>/,'<xdr:ext cx="'+Math.round(w*scale*9525)+'" cy="'+Math.round(h*scale*9525)+'"/>').replace(/<xdr:cNvPr [^>]+\/>/,'<xdr:cNvPr id="'+id+'" name="'+name+'"/>').replace(/r:embed="[^"]+"/,'r:embed="'+ref+'"');
  shapes=shapes.replace('</xdr:wsDr>',shape+'</xdr:wsDr>');
  links=links.replace('</Relationships>','<Relationship Id="'+ref+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/'+name+'.png"/></Relationships>');
 }
 files[drawing]=strToU8(shapes);files[rels]=strToU8(links);
 const latest=await read(env,row.id);
 if(latest.version!==row.version)return;
 const saved=await fetch('https://www.googleapis.com/upload/drive/v3/files/'+dayunWorkbookId+'?uploadType=media&supportsAllDrives=true',{method:'PATCH',headers:{...headers,'If-Match':workbook.headers.get('etag'),'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'},body:zipSync(files)});
 if(!saved.ok)throw Error('Perubahan Excel belum tersimpan di Drive.');
}

export const advanceFinance=u=>advanceAccess(u)&&u.email.toLowerCase()==='rienaprasiddha@yayasangambut.org';
const director=u=>advanceAccess(u)&&financeOwner(u);
const manager=u=>director(u)||advanceFinance(u);
const q=(env,sql,...args)=>env.DB.prepare(sql).bind(...args);
const json=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
async function binary(req){const reader=req.body?.getReader();if(!reader)fail(400,'Berkas kosong.');const parts=[];let size=0;while(true){const r=await reader.read();if(r.done)break;size+=r.value.length;if(size>5*1024*1024){await reader.cancel();fail(413,'Berkas maksimal 5 MB.');}parts.push(r.value);}if(!size)fail(400,'Berkas kosong.');const bytes=new Uint8Array(size);let p=0;for(const b of parts){bytes.set(b,p);p+=b.length;}return bytes;}
const string=(v,max=500,required=true)=>{if(typeof v!=='string'||v.length>max||(required&&!v.trim()))fail(400,'Lengkapi isian teks sesuai batas yang tersedia.');return v.trim();};
function date(v){if(typeof v!=='string'||!/^20\d{2}-\d{2}-\d{2}$/.test(v)||Number.isNaN(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)fail(400,'Tanggal tidak valid.');return v;}
function amount(v,zero=false){if(!Number.isSafeInteger(v)||v<(zero?0:1)||v>10000000000)fail(400,'Nominal harus rupiah bulat dan tidak melebihi Rp10 miliar.');return v;}
export function advanceInput(body,report=false){
 if(!body||typeof body!=='object'||Array.isArray(body))fail(400,'Data pengajuan tidak valid.');
 if(!Array.isArray(body.items)||!body.items.length||body.items.length>100)fail(400,'Isi 1-100 rincian biaya.');
 let total=0;
 const items=body.items.map(row=>{
  if(!row||typeof row!=='object')fail(400,'Rincian biaya tidak valid.');
  const description=string(row.description),unit=string(row.unit,60),quantity=row.quantity,days=row.days,rate=amount(row.rate,report);
  if(!Number.isFinite(quantity)||quantity<=0||quantity>1000000||Math.abs(Math.round(quantity*100)-quantity*100)>0.000001||!Number.isSafeInteger(days)||days<1||days>3660)fail(400,'Volume maksimal dua desimal dan hari harus bilangan bulat positif.');
  const times=row.times??1;if(!Number.isSafeInteger(times)||times<1||times>3660)fail(400,'Frekuensi harus bilangan bulat positif.');
  const subtotal=Math.round(quantity*days*times*rate);amount(subtotal,report);total+=subtotal;
  return {description,unit,quantity,days,times,rate,subtotal,...(row.activity_code?{activity_code:string(row.activity_code,80)}:{}),...(report?{date:date(row.date),receipt_no:string(row.receipt_no||'',80,false),recipient:string(row.recipient||'',240,false),file_id:string(row.file_id||'',80,false),page:Number.isSafeInteger(row.page)&&row.page>0&&row.page<=100?row.page:null}:{})};
 });
 amount(total,report);
 if(report)return {schema:2,items,total,report_date:date(body.report_date||today()),report_number:string(body.report_number||'',160,false),notes:string(body.notes||'',4000,false)};
 const start=date(body.start),end=date(body.end);if(end<start)fail(400,'Tanggal akhir mendahului tanggal mulai.');
 return {project_id:body.project_id?string(body.project_id,40):'',bank:string(body.bank||'',80,false),account:string(body.account||'',80,false),account_name:string(body.account_name||'',160,false),project:string(body.project,160),activity:string(body.activity,240),location:string(body.location,240),start,end,notes:string(body.notes||'',4000,false),items,total};
}
const own=(u,row)=>row.creator===u.id;
function visible(u,row){if(!manager(u)&&!own(u,row))fail(403,'Pengajuan hanya dapat dibuka pengaju, Bagian Keuangan, dan Direktur.');}
const number=row=>row.legacy_id?JSON.parse(row.payload).legacy.number:'UM-'+row.created_at.slice(0,4)+'-'+String(row.seq).padStart(5,'0');
function serialize(row){return {...row,number:number(row),payload:JSON.parse(row.payload),report:row.report?JSON.parse(row.report):null};}
async function read(env,id){const r=await q(env,'SELECT * FROM yg_advance_requests WHERE id=?',id).first();if(!r)fail(404,'Pengajuan tidak ditemukan.');return r;}
const aprilOrdinal=`CASE WHEN yg_advance_requests.seq<=${lastOriginalAdvanceSequence} AND json_extract(payload,'$.project_id')='APRIL' AND legacy_id IS NULL THEN (SELECT COUNT(*) FROM yg_advance_requests a WHERE a.seq<=yg_advance_requests.seq AND json_extract(a.payload,'$.project_id')='APRIL') END AS april_ordinal`;
async function numberedAdvance(env,row){
 const record=serialize(row);
 if(row.legacy_id)return record;
 let ordinal=row.april_ordinal;
 if(ordinal===undefined&&row.seq<=lastOriginalAdvanceSequence&&record.payload.project_id==='APRIL'){
  ordinal=(await q(env,'SELECT '+aprilOrdinal+' FROM yg_advance_requests WHERE id=?',row.id).first()).april_ordinal;
 }
 const documentNumber=officialAdvanceNumber(row,record.payload,ordinal);
 if(!documentNumber)return record;
 const [sequence,code]=documentNumber.split('/');
 const numbered={...record,number:documentNumber,document_number:documentNumber};
 return {...numbered,download_filename:code==='YG-APRDYN'?advanceFilename(numbered,Number(sequence)):'UM_'+documentNumber.replaceAll('/','_')+'.xlsx'};
}
async function numberRegister(env){
 const rows=(await env.DB.prepare('SELECT * FROM yg_advance_requests ORDER BY seq').all()).results;
 const {records}=await readIntegratedFinance(env,undefined,{reconcileAdvances:false,workflowRows:rows});
 // A draft has no official PJUM number. Include previously submitted returns even
 // when an archived parent has been excluded from the integrated view.
 const entries=records.filter(r=>!String(r.id).startsWith('PJUM-WORKFLOW-'));
 for(const row of rows){
  const p=JSON.parse(row.payload);
  if(p.document_number)entries.push({type:'UM',documentNumber:p.document_number});
  if(row.report&&row.status!=='pjum_draft')entries.push({type:'PJUM',documentNumber:JSON.parse(row.report).report_number});
 }
 const submitted=(await env.DB.prepare("SELECT request_id,json_extract(snapshot,'$.report_number') AS n FROM yg_advance_events WHERE action='report_submit' ORDER BY version").all()).results;
 for(const e of submitted)if(e.n)entries.push({type:'PJUM',documentNumber:e.n});
 return {entries,submitted,stamp:rows.reduce((s,r)=>s+r.version,0)};
}
function seriesFor(project){
 const id=financeProject(project);
 return advanceProjectCode(id==='APRDYN'?'APRIL':id);
}
async function numberingView(env,u){
 const {entries}=await numberRegister(env),at=now();
 const rows=advanceProjects.filter(p=>jpikPic(u)?[jpikId,'APRIL'].includes(p.id):p.id!==jpikId||jpikAccess(u)).map(p=>{
  const values=['UM','PJUM'].map(kind=>annualSeries(entries,kind,advanceProjectCode(p.id),at));
  return '<tr><td>'+p.name+'</td>'+values.map(v=>'<td>'+v.next+'<br><small>Terpakai '+(v.used.join(', ')||'belum ada')+'</small></td>').join('')+'</tr>';
 });
 return new Response('<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Nomor UM dan PJUM</title><link rel="stylesheet" href="/advances.css"><main><a href="/finance/advances/">Kembali ke pengajuan</a><h1>Nomor berikutnya per proyek</h1><p>Nomor ditetapkan saat pertama diajukan (WIB). Pratinjau ini tidak memesan nomor. Revisi tetap memakai nomor semula.</p><div class="panel scroll"><table><thead><tr><th>Proyek</th><th>UM</th><th>PJUM</th></tr></thead><tbody>'+rows.join('')+'</tbody></table></div></main></html>',{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store'}});
}
const workbookMime='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
// Only submissions made with this archive policy are retried automatically.
async function officialWorkbook(env,row,submission){
 const record=await numberedAdvance(env,row);
 if(!record.document_number||row.legacy_id||['draft','returned','cancelled'].includes(row.status))return null;
 const existing=await q(env,"SELECT * FROM yg_advance_files WHERE request_id=? AND purpose='um' AND mime=? ORDER BY created_at DESC",row.id,workbookMime).all();
 const previous=existing.results[0];
 if(!submission)return previous;
 if(existing.results.length>1||previous&&!previous.storage_key.startsWith('advance-print/'))return null;
 if(previous?.storage_key==='advance-print/'+row.id+'/submitted-'+submission+'.xlsx')return previous;
 const book=await generatedUmWorkbook(env,row);
 const file=await savePrintWorkbook(env,row,{email:row.creator_email},book,workbookMime,submission,previous);
 if(previous){
  const result=await archiveAdvanceFile(env,file,{previous});
  if(!result.url)return null;
 }
 return file;
}
export async function syncOfficialUm(env,id=null){
 if(!env.FINANCE_DRIVE_FOLDER_ID||!env.MEDIA)return;
 const rows=await q(env,`SELECT r.*,(SELECT max(v.version) FROM yg_advance_events v WHERE v.request_id=r.id AND v.action IN ('submit','check','approve')) AS submission FROM yg_advance_requests r JOIN yg_advance_events e ON e.request_id=r.id
 WHERE e.action='submit' AND json_extract(e.snapshot,'$.archiveUm')=1
 AND e.version=(SELECT max(version) FROM yg_advance_events WHERE request_id=r.id AND action='submit')
 AND r.status NOT IN ('draft','returned','cancelled') AND r.legacy_id IS NULL
 AND NOT EXISTS(SELECT 1 FROM yg_advance_files f WHERE f.request_id=r.id AND f.purpose='um' AND
 (f.storage_key='advance-print/'||r.id||'/submitted-'||(SELECT max(v.version) FROM yg_advance_events v WHERE v.request_id=r.id AND v.action IN ('submit','check','approve'))||'.xlsx' OR (f.mime=? AND f.storage_key NOT LIKE 'advance-print/%')))
 AND NOT EXISTS(SELECT 1 FROM yg_advance_drive d WHERE d.request_id=r.id AND d.retry_at>?)
 `+(id?' AND r.id=?':'')+' ORDER BY e.created_at LIMIT 3',workbookMime,Date.now(),...(id?[id]:[])).all();
 for(const row of rows.results){
  try{
   const file=await officialWorkbook(env,row,row.submission);
   if(file)await syncAdvanceDrive(env,row.id);
  }catch{console.warn('Retry arsip UM',row.id);}
 }
}
async function generatedUmWorkbook(env,row){
  const template=await env.ASSETS.fetch(new Request(env.APP_ORIGIN+'/um-template-yg.xlsx'));
  if(!template.ok)fail(503,'Template Excel UM belum tersedia.');
  const {advanceExcel}=await import('./advance-excel.mjs');
  const request=await detail(env,row);
  const {advanceSignatures}=await import('./advance-signatures.mjs');
  const bytes=advanceExcel(new Uint8Array(await template.arrayBuffer()),request,await advanceSignatures(env,request));
  const filename=request.download_filename||advanceFilename(request);
  return {bytes,filename};
}
async function postedAdvanceRefund(env,record,files,drive){
 const amount=(record.total-(record.report?.total??record.total))*100;
 if(amount<=0)return null;
 const refunds=new Set(files.filter(file=>file.purpose==='settlement').map(file=>file.id));
 const proofs=(drive?.files??[]).filter(file=>refunds.has(file.file_id)&&file.status==='archived'&&file.web_url).map(file=>file.web_url);
 if(!proofs.length)return null;
 const {results}=await q(env,`SELECT setting_key,setting_value FROM finance_settings
  WHERE setting_key GLOB 'journal_bank_posting:*'
   AND json_extract(setting_value,'$.kind')='manual-bank'
   AND json_extract(setting_value,'$.posted')=1
   AND json_extract(setting_value,'$.project')=?
   AND json_extract(setting_value,'$.amount')=?
   AND json_extract(setting_value,'$.debit')='1102 · Bank'
   AND json_extract(setting_value,'$.credit')='117 · Uang muka kegiatan'
   AND EXISTS (SELECT 1 FROM json_each(setting_value,'$.reports') AS proof
    WHERE json_extract(proof.value,'$.number')='Bukti pembayaran'
     AND json_extract(proof.value,'$.url') IN (SELECT value FROM json_each(?)))
  LIMIT 2`,financeProject(record.payload.project_id),amount,JSON.stringify(proofs)).all();
 if(results.length!==1)return null;
 const {bankId,source,date}=JSON.parse(results[0].setting_value);
 if(!bankId||!source||!date)return null;
 const refund={bankId,journalId:source,date,amount:amount/100};
 Object.defineProperty(refund,'posting',{value:results[0]});
 return refund;
}

// Only the verified import copy aliases the original. Keep the upload and audit log intact.
function primaryWorkbook(url){
 return /^https:\/\/docs\.google\.com\/spreadsheets\/d\/1bmn8ajcZ8BRgmELlB8JA6UzBFQElHXJq(?:\/|$)/.test(url||'')
  ?'https://docs.google.com/spreadsheets/d/1cog9vxyqPuqdA87e_rKstW2AiKLmclYA/edit':url;
}
import {receiptDetailView} from './receipt-display.mjs';
async function detail(env,row){const record=await numberedAdvance(env,row);const files=(await q(env,'SELECT id,purpose,filename,mime,size,pages,actor_email,created_at FROM yg_advance_files WHERE request_id=? AND storage_key NOT LIKE \'advance-print/%\' ORDER BY created_at',row.id).all()).results,ocr=(await q(env,'SELECT file_id,page,result,created_at FROM yg_advance_ocr WHERE request_id=?',row.id).all()).results.map(r=>({...r,result:JSON.parse(r.result)}));const drive=await advanceDriveStatus(env,row.id);
 for(const entry of drive?.files||[]){
  const file=files.find(f=>f.id===entry.file_id&&f.purpose==='pjum');
  if(file&&primaryWorkbook(entry.web_url)!==entry.web_url){
   entry.web_url=primaryWorkbook(entry.web_url);
   file.archive_name='PJUM_03_APRIL_Dayun_Sep-Des_2026.xlsx';
  }
 }
 const events=(await q(env,'SELECT actor_email,action,version,snapshot,created_at FROM yg_advance_events WHERE request_id=? ORDER BY version',row.id).all()).results.map(r=>({...r,snapshot:JSON.parse(r.snapshot)}));
 return {...record,drive,postedRefund:await postedAdvanceRefund(env,record,files,drive),files,ocr,checks:row.report?visualChecks(receiptChecks(JSON.parse(row.report),files,ocr,row.paid_date),record.report,events):null,events};}
function visualChecks(checks,report,events){
 const latest=new Map();
 for(const {action,snapshot:s} of events)if(action==='ocr_correction')latest.set(s.key+'|'+s.field,s);
 if(!latest.size)return checks;
 const patterns={amount:/^(Total belum terbaca|Bacaan lebih |Bacaan nominal |Periksa \d+ nota terpisah)/,date:/^(Tanggal berbeda|Tanggal asli|Bacaan tanggal lain)/,receipt_no:/^Nomor kuitansi perlu/,recipient:/^Penerima berbeda/};
 for(const r of checks.rows){
  const key=receiptReviewKey(report.items[r.index]);
  for(const c of r.comparisons){
   const s=latest.get(key+'|'+c.field);
   if(!s||!r.read||r.issues.length||!c.expected)continue;
   c.rawStatus=c.status;c.visual=s.value;
   c.status=s.value===c.expected?'Cocok':'Berbeda';
   r.warnings=r.warnings.filter(w=>!patterns[c.field].test(w));
   if(c.status==='Berbeda'){
    r.warnings.push(c.label+' hasil koreksi berbeda dari PJUM');
    r.resolved=false;
   }
  }
  if(r.comparisons.some(c=>c.rawStatus)&&!r.manual){
   r.status=r.warnings.length||r.comparisons.some(c=>c.status!=='Cocok')?'Perlu diperiksa':'Cocok setelah koreksi visual';
  }
 }
 checks.unresolved=checks.rows.filter(r=>r.issues.length||r.manual?.status==='needs_fix'||!r.resolved&&(r.warnings.length||r.comparisons.some(c=>c.status!=='Cocok'))).length;
 checks.matched=checks.rows.filter(r=>!r.issues.length&&!r.warnings.length&&r.manual?.status!=='needs_fix'&&r.comparisons.every(c=>c.status==='Cocok')).length;
 checks.warnings=checks.unused.length+checks.rows.reduce((n,r)=>n+r.warnings.length,0);
 return checks;
}

async function input(req){let size=0;const chunks=[];const reader=req.body?.getReader();if(!reader)fail(400,'Data kosong.');while(true){const r=await reader.read();if(r.done)break;size+=r.value.length;if(size>150000){await reader.cancel();fail(413,'Data terlalu besar.');}chunks.push(r.value);}try{const out=new Uint8Array(size);let n=0;for(const c of chunks){out.set(c,n);n+=c.length;}return JSON.parse(new TextDecoder().decode(out));}catch{fail(400,'Data tidak valid.');}}
export function advanceTransition(u,row,action){
 const state=row.status;
 const rules={submit:[own(u,row),['draft','returned'],'submitted'],check:[advanceFinance(u),['submitted'],'checked'],approve:[director(u),['checked'],'approved'],disburse:[advanceFinance(u),['approved'],'disbursed'],report:[own(u,row),['disbursed','pjum_returned','pjum_draft'],'pjum_draft'],report_submit:[own(u,row),['pjum_draft'],'pjum_submitted'],report_check:[advanceFinance(u),['pjum_submitted'],'pjum_checked'],report_approve:[director(u),['pjum_checked'],row.actual===row.total?'closed':'settlement'],settle:[advanceFinance(u),['settlement'],'closed'],cancel:[own(u,row),['draft','returned'],'cancelled']};
 if(action==='return')return advanceFinance(u)&&['submitted'].includes(state)||director(u)&&['checked'].includes(state)?'returned':fail(403,'Pengajuan tidak dapat dikembalikan pada tahap ini.');
 if(action==='report_return')return advanceFinance(u)&&state==='pjum_submitted'||director(u)&&state==='pjum_checked'?'pjum_returned':fail(403,'PJUM tidak dapat dikembalikan pada tahap ini.');
 const rule=rules[action];if(!rule)fail(400,'Tindakan tidak dikenal.');if(!rule[0])fail(403,'Anda tidak memiliki kewenangan untuk tindakan ini.');if(!rule[1].includes(state))fail(409,'Status telah berubah atau belum memenuhi tahapan. Muat ulang pengajuan.');return rule[2];
}
async function mutate(env,row,u,action,changes,snapshot={},allocation=null,guard=null){
 const source=action==='report_submit'?snapshot.sourceEmailId:null;
 const emailGuard=source?" AND NOT EXISTS (SELECT 1 FROM yg_advance_events WHERE action='report_submit' AND json_extract(snapshot,'$.sourceEmailId')=?)":'';
 const guardSql=guard&&action==='settle'?
  " AND status='settlement' AND (SELECT setting_value FROM finance_settings WHERE setting_key='finance_bank_history_v1')=? AND (SELECT setting_value FROM finance_settings WHERE setting_key='finance_reconciliation_v1') IS ? AND (SELECT setting_value FROM finance_settings WHERE setting_key=?)=? AND NOT EXISTS (SELECT 1 FROM yg_advance_requests other WHERE other.id<>yg_advance_requests.id AND other.settlement_reference=?)":
  guard&&action==='disburse'?
  " AND status IN ('submitted','checked','approved') AND paid_date IS NULL AND payment_reference IS NULL AND (SELECT setting_value FROM finance_settings WHERE setting_key='finance_bank_history_v1')=?":guard?" AND status IN ('pjum_checked','pjum_submitted') AND (SELECT setting_value FROM finance_settings WHERE setting_key='finance_bank_history_v1')=? AND (SELECT setting_value FROM finance_settings WHERE setting_key='finance_reconciliation_v1') IS ?":'';
 let budgetGuard='',budgetValues=[];
 if(['submit','report_submit'].includes(action)){
  const p=JSON.parse(changes.payload||row.payload);
  if(p.project_id===jpikId){
   const others=(await q(env,"SELECT id,version,status,payload,report FROM yg_advance_requests WHERE id<>? AND json_extract(payload,'$.project_id')=?",row.id,jpikId).all()).results;
   checkJpikCommitment(await projectSource(env,u,jpikId),others,p,action==='report_submit'?JSON.parse(row.report):null);
   // Compare every competing version in the same UPDATE that advances the workflow.
   budgetGuard=` AND NOT EXISTS(SELECT 1 FROM yg_advance_requests other WHERE other.id<>? AND json_extract(other.payload,'$.project_id')=?
    AND NOT EXISTS(SELECT 1 FROM json_each(?) v WHERE v.key=other.id AND v.value=other.version))`;
   budgetValues=[row.id,jpikId,JSON.stringify(Object.fromEntries(others.map(x=>[x.id,x.version])))];
  }
 }
 const event=crypto.randomUUID(),at=allocation?.at||now(),fields=Object.keys(changes);const allowed=new Set(['status','payload','total','report','actual','paid_date','payment_reference','settlement_reference','note']);if(fields.some(k=>!allowed.has(k)))throw Error('Invalid advance mutation');
 const assignment=key=>key+'=?';
 const values=fields.map(key=>changes[key]);
 // Optimistic compare-and-set over the register in the same D1 write as the status change.
 const numberGuard=allocation?' AND (SELECT coalesce(sum(version),0) FROM yg_advance_requests)=?':'';
 try{
  const result=await env.DB.batch([
   q(env,'UPDATE yg_advance_requests SET '+fields.map(assignment).join(',')+',version=version+1,last_event=?,updated_at=? WHERE id=? AND version=?'+guardSql+emailGuard+budgetGuard+numberGuard,...values,event,at,row.id,row.version,...(guard||[]),...(source?[source]:[]),...budgetValues,...(allocation?[allocation.stamp]:[])),
   q(env,'INSERT INTO yg_advance_events(id,request_id,actor_email,action,version,snapshot,created_at) SELECT ?,id,?,?,version,?,updated_at FROM yg_advance_requests WHERE id=? AND last_event=?',event,u.email,action,JSON.stringify(snapshot),row.id,event),
   ...(action==='submit'?[queueUmReview(env,row.id,event,at)]:[]),
   ...(action==='report_submit'?[queuePjumSubmissionEmail(env,row,event,at,source)]:[]),
   ...(action==='report_check'?[queuePjumReviewEmail(env,row,event,at,changes.note)]:[]),
   ...(action==='approve'?[queueUmApprovalEmail(env,row,event,at)]:[])
  ]);if(!result[0].meta.changes)fail(409,'Pengajuan telah diubah. Muat ulang sebelum menyimpan.');
 }catch(e){if(String(e.message).includes('ADVANCE_BUDGET_EXCEEDED'))fail(409,'Pengajuan melebihi sisa pagu kegiatan atau pagu telah digunakan pengajuan lain. Muat ulang anggaran.');if(String(e.message).includes('UNIQUE constraint failed'))fail(409,'Referensi pembayaran sudah digunakan.');throw e;}
 return read(env,row.id);
}
async function advanceBankHistory(env){
 try{
  const setting=await env.DB.prepare("SELECT setting_value FROM finance_settings WHERE setting_key='finance_bank_history_v1'").first();
  return setting?JSON.parse(setting.setting_value):null;
 }catch(error){
  if(/no such table: finance_settings\b/.test(String(error.message)))return null;
  throw error;
 }
}
export function bankPaymentReference(bank){
 const check=/^(?:CK|JM)[ -]+(\d+)/i.exec(bank.description)?.[1];
 if(check)return check.padStart(8,'0');
 const reference=String(bank.reference??'').trim();
 if(reference&&!/^[-—–]$/.test(reference))return reference;
 return /\bSA\s+(\d{6,})\b/i.exec(bank.description)?.[1]||'';
}
// Closing is a workflow event only. The existing posted bank journal remains the sole cash entry.
export function verifiedCloseCredit(row,data,history,rows,day){
 if(row.status!=='settlement'||!data.events.some(e=>e.action==='report_approve'))return;
 return verifiedRefundCredit(row,data,history,rows,day);
}
export function verifiedRefundCredit(row,data,history,rows,day){
 const refund=data.postedRefund,report=data.report;
 if(row.settlement_reference||!refund||!data.checks?.complete||!data.files.some(f=>f.purpose==='pjum')||
    !Number.isSafeInteger(row.actual)||row.actual<=0||report?.total!==row.actual||
    !report.items?.length||report.items.reduce((n,i)=>n+i.subtotal,0)!==row.actual||
    refund.amount<=0||refund.amount!==row.total-row.actual||!row.paid_date)return;
 const project=financeProject(data.payload.project_id);
 const credits=history.rows.filter(b=>b.id===refund.bankId);
 const b=credits[0];
 if(credits.length!==1||!project||project==='Belum dialokasikan'||financeProject(b.project)!==project||
    b.dateIssue||!/^\d{4}-\d{2}-\d{2}$/.test(b.date)||b.date!==refund.date||b.date<row.paid_date||b.date>day||
    b.credit!==refund.amount*100||b.debit!==0||typeof b.reference!=='string'||!/[a-z1-9]/i.test(b.reference)||b.reference==='99101'||
    history.rows.some(x=>x!==b&&bankKey(x.reference)===bankKey(b.reference))||
    rows.some(x=>x.id!==row.id&&bankKey(x.settlement_reference)===bankKey(b.reference)))return;
 const links=(history.verifiedReturns||[]).filter(l=>String(l.index)===b.id.split(':')[1]&&String(b.year)==='2026');
 if(links.length>1||links.some(l=>l.umId!==(row.legacy_id||'UM-WORKFLOW-'+row.id)||l.pjumId!=='PJUM-WORKFLOW-'+row.id||l.amount!==refund.amount||financeProject(l.project)!==project))return;
 return b;
}
async function settleApprovedReports(env,rows,onlyId=null){
 const candidates=rows.filter(r=>(!onlyId||r.id===onlyId)&&r.status==='settlement'&&r.report&&r.payment_reference);
 if(!candidates.length)return;
 let bank;try{bank=await env.DB.prepare("SELECT setting_value FROM finance_settings WHERE setting_key='finance_bank_history_v1'").first();}catch(error){if(!/no such table: finance_settings\b/.test(String(error.message)))throw error;return;}
 if(!bank?.setting_value)return;
 const links=await env.DB.prepare("SELECT setting_value FROM finance_settings WHERE setting_key='finance_reconciliation_v1'").first();
 const history=JSON.parse(bank.setting_value),config=JSON.parse(links?.setting_value||'{}');
 history.verifiedReturns=[...(config.umReturns||[]),...(config.reportedUmReturns||[])];
 for(const row of candidates){
   if(row.total<=row.actual||row.settlement_reference||!env.FINANCE_DRIVE_FOLDER_ID)continue;
   const data=await detail(env,row);
   const credit=verifiedCloseCredit(row,data,history,rows,today());
   if(!credit)continue;
   const {posting,journalId}=data.postedRefund;
   try{
    await mutate(env,row,{email:'bank-reconciliation@system.invalid'},'settle',
     {status:'closed',settlement_reference:credit.reference},
     {source:'posted_refund',amount:row.total-row.actual,date:credit.date,reference:credit.reference,direction:'refund',bankId:credit.id,journalId},
     null,[bank.setting_value,links?.setting_value??null,posting.setting_key,posting.setting_value,credit.reference]);
   }catch(e){if(e.status!==409&&e.statusCode!==409)throw e;}
 }
}
const bankKey=v=>String(v).trim().replace(/^(CK|JM)[ -]*/i,'').replace(/^0+(?=\d+$)/,'').toUpperCase();
export function advancePaymentItems(rows){
 let ordinal=0;
 return rows.map(row=>{
  const data=JSON.parse(row.payload);
  const april=row.seq<=lastOriginalAdvanceSequence&&data.project_id==='APRIL'?++ordinal:null;
  return {kind:'UM',project:data.project_id||financeProject(data.project),id:row.id,name:row.creator_name,title:data.activity,
   number:officialAdvanceNumber(row,data,april),amount:row.total,status:row.status,paid:row.paid_date,
   reference:row.payment_reference,from:row.created_at.slice(0,10)};
 });
}

export async function paidClaimItems(env,rows){
 if(!rows.some(r=>/\bKPB[ /-]*\d/i.test(r.description)))return [];
 const claims=await env.DB.prepare("SELECT claim_number,amount,allocation,payment_date FROM yg_expense_claims WHERE COALESCE(payment_reference,'') NOT LIKE 'PKU:%' AND payment_date IS NOT NULL AND claim_number IS NOT NULL").all();
 return claims.results.map(r=>({kind:'KPB',number:r.claim_number,amount:r.amount,paid:r.payment_date,
  project:r.allocation?financeProject(r.allocation.split('·')[0].trim()):null}));
}
export async function syncPaidAdvances(env){
 const bank=await env.DB.prepare("SELECT setting_value FROM finance_settings WHERE setting_key='finance_bank_history_v1'").first();
 if(!bank?.setting_value)return;
 const history=JSON.parse(bank.setting_value);
 if(!history.closing?.entries?.length)return;
 const rows=(await env.DB.prepare('SELECT * FROM yg_advance_requests ORDER BY seq').all()).results;
 if(!rows.some(r=>['submitted','checked','approved'].includes(r.status)&&!r.payment_reference))return;
 const bankRows=sheetReport(history.closing).rows;
 const claims=await paidClaimItems(env,bankRows);
 const {matches}=matchPayments([...advancePaymentItems(rows),...claims],bankRows,today());
 for(const m of matches){
  const row=rows.find(r=>r.id===m.id);
  const changes={status:'disbursed',paid_date:m.date,payment_reference:m.reference};
  try{
   await mutate(env,row,{email:'bank-reconciliation@system.invalid'},'disburse',changes,{
    amount:m.amount,date:m.date,reference:m.reference,bankTransactionId:m.bankId,bankReference:m.bankReference,
    source:'bank_reconciliation',previousStatus:row.status,split:m.split,number:m.number,project:m.project
   },null,[bank.setting_value]);
  }catch(error){if(error.status!==409&&error.statusCode!==409)throw error;}
 }
}
export async function reconcileAdvanceDisbursements(env,history){
 if(history===undefined)history=await advanceBankHistory(env);
 if(!history?.rows?.length)return;
 const rows=(await env.DB.prepare('SELECT * FROM yg_advance_requests ORDER BY seq').all()).results;
 await settleApprovedReports(env,rows);
 if(history.closing?.entries?.length)await syncPaidAdvances(env);
}
const uploadAllowed=(u,row,purpose)=>purpose==='um'?own(u,row)&&['draft','returned','submitted'].includes(row.status):purpose==='pjum'?own(u,row)&&['disbursed','pjum_returned','pjum_draft'].includes(row.status):purpose==='payment'?advanceFinance(u)&&row.status==='approved':purpose==='settlement'?(advanceFinance(u)&&row.status==='settlement'||own(u,row)&&['pjum_draft','pjum_returned'].includes(row.status)):false;
async function proof(env,id,purpose){if(!await q(env,'SELECT id FROM yg_advance_files WHERE request_id=? AND purpose=?'+(purpose==='pjum'?" AND mime IN ('application/pdf','image/jpeg','image/png')":''),id,purpose).first())fail(400,'Unggah dokumen pendukung '+({pjum:'PJUM',payment:'pencairan',settlement:'penyelesaian'}[purpose]||'UM')+' terlebih dahulu.');}

const emailNumberKey=value=>String(value||'').toLowerCase().replace(/\/20(\d\d)$/,'/$1').replace(/[^a-z0-9]/g,'');
async function importEmailAdvance(env,u,body,ctx){
 const project=advanceProjects.find(p=>p.id===body.project_id&&!p.closed&&p.id!==jpikId);
 const number=string(body.number,80),total=amount(body.total),email=string(body.email,150).toLowerCase();
 const start=date(body.start),end=date(body.end),submitted=date(body.submitted);
 if(!project||start>end||!/^[-\w.]+@yayasangambut\.org$/.test(email)||
    !/^\d{1,4}\/YG[_-][A-Za-z0-9_-]+\/(0[1-9]|1[0-2])\/(?:20)?\d{2}$/i.test(number))
   fail(400,'Periksa proyek, periode, email staf dan nomor UM.');
 const {records}=await readIntegratedFinance(env,undefined,{reconcileAdvances:false});
 const source=records.find(r=>r.type==='UM'&&r.id===body.id);
 if(!source||source.workflowId||String(source.id).startsWith('UM-WORKFLOW-')||
   !source.submitter||!source.title||!/^https:\/\/(?:docs|drive)\.google\.com\//.test(source.documentUrl||'')||
   source.paymentDate||source.bankDate||Number(source.bankAmount)>0||source.bankStatus==='Cocok'||
   /dicairkan|dibayar|selesai|ditutup|batal|tolak|disetujui/i.test(source.status||'')||
   records.some(r=>r.parentUmId===source.id))fail(409,'Periksa arsip, status pembayaran dan tautan UM.');
 const original=Number(source.advanceAmount||source.amount||0),key=emailNumberKey(number);
 if((original&&original!==total)||(source.documentNumber?.includes('/')&&emailNumberKey(source.documentNumber)!==key)||
   records.some(r=>r.type==='UM'&&r.id!==source.id&&(emailNumberKey(r.documentNumber)===key||
    r.documentUrl===source.documentUrl||(source.sourceEmailId&&source.sourceEmailId===r.sourceEmailId))))
   fail(409,'Nominal atau nomor berbeda, atau dokumen UM sudah terdaftar.');
 const owner=await q(env,'SELECT id,name,disabled FROM users WHERE lower(email)=?',email).first();
 const name=string(source.submitter,180);
 const id=crypto.randomUUID(),event=crypto.randomUUID(),at=now();
 const payload={legacy:{id:source.id,number,title:source.title,amount:total,applicant:name,date:submitted,project:project.id},
   emailIntake:{key,sourceEmailId:source.sourceEmailId||null,document:source.documentUrl,recordedBy:u.email},document_number:number,
   project_id:project.id,project:project.name,activity:source.title,location:'Sesuai dokumen UM',start,end,
   items:[{description:source.title,quantity:1,times:1,days:1,unit:'Paket',rate:total,subtotal:total}],
   total,allocations:[],notes:'UM dari email. Periksa Excel asli sebelum menyetujui.'};
 // The director keeps custody for email-only staff. Never create a login or grant access.
 const creator=owner&&!owner.disabled&&advanceAccess({email})?owner.id:u.id;
 const insert=q(env,`INSERT INTO yg_advance_requests(id,creator,creator_email,creator_name,status,payload,total,legacy_id,last_event,created_at,updated_at)
 SELECT ?,?,?,?,'submitted',?,?,?,?,?,? WHERE NOT EXISTS(
 SELECT 1 FROM yg_advance_requests WHERE legacy_id=? OR json_extract(payload,'$.emailIntake.key')=?
 OR json_extract(payload,'$.emailIntake.document')=? OR lower(json_extract(payload,'$.document_number'))=lower(?))`,id,creator,email,name,JSON.stringify(payload),total,source.id,event,at,at,source.id,key,source.documentUrl,number);
 const log=q(env,"INSERT INTO yg_advance_events(id,request_id,actor_email,action,version,snapshot,created_at) SELECT ?,id,?,'submit',1,?,? FROM yg_advance_requests WHERE id=? AND last_event=?",
   event,u.email,JSON.stringify({note:'Pengajuan email '+number+' · '+name,source:source.id,total}),at,id,event);
 const [result]=await env.DB.batch([insert,log,queueUmReview(env,id,event,at)]);
 if(!result.meta.changes)fail(409,'UM sudah masuk daftar. Muat ulang daftar UM.');
 if(ctx)ctx.waitUntil(sendPjumReviewEmails(env,id).catch(()=>{}));
 return json({id},201);
}
export async function advancesRoute(req,env,u,ctx,onClosed){
 if(!advanceAccess(u))fail(403,'Pengajuan UM hanya tersedia untuk staf yang ditunjuk.');
 if(req.method!=='GET'&&req.headers.get('Origin')!==env.APP_ORIGIN)fail(403,'Asal permintaan tidak valid.');
 const path=new URL(req.url).pathname,prefix='/finance/advances';
 if(req.method==='GET'&&path===prefix+'/api')await reconcileAdvanceDisbursements(env);
 if([prefix,prefix+'/'].includes(path)&&req.method==='GET'&&new URL(req.url).searchParams.get('nomor')==='tahunan')return numberingView(env,u);
 if([prefix,prefix+'/'].includes(path)&&req.method==='GET')return new Response(advancesPage({showJpik:jpikAccess(u),showAprilProject:aprilCashAccess(u)}),{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
 if(path===prefix+'/jpik'&&req.method==='GET'){
  const source=await projectSource(env,u,jpikId);
  const rows=await q(env,"SELECT id,status,payload,report FROM yg_advance_requests WHERE json_extract(payload,'$.project_id')=?",jpikId).all();
  const ledger=await readIntegratedFinance(env,undefined,{reconcileAdvances:false});
  const posted=overlayProjects({projects:[],asOf:''},await pkuEntries(env)).projects.find(p=>p.key===jpikId);
  const base=ledger.projects.find(p=>p.id===jpikId);
  // Journal and integrated bank amounts are in sen. Both project views display rupiah.
  const cashIn=((base?.cashIn??0)+(posted?.incoming??0))/100;
  const cashOut=((base?.cashOut??0)+(posted?.outgoing??0))/100;
  ledger.projects=[{id:jpikId,cashIn,cashOut,netCash:cashIn-cashOut}];
  const summary=projectCommitments(source,rows.results);
  if(new URL(req.url).searchParams.get('view')==='summary'){
   const cash=ledger.projects.find(p=>p.id===jpikId);
   return Response.json({name:source.name,activities:summary.activities,
    cash:ledger.cashAvailable?{incoming:cash?.cashIn??0,outgoing:cash?.cashOut??0,balance:cash?.netCash??0}:null
   },{headers:{'Cache-Control':'private, no-store'}});
  }
  return jpikCash(ledger,summary);
 }
 if(path===prefix+'/budget'&&req.method==='GET')return new Response(budgetPage(await loadBudget(env),manager(u)),{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
 if(path===prefix+'/dayun'&&req.method==='GET'){
  const [schedule,budget]=await Promise.allSettled([
   loadDayunSchedule(),
   (async()=>{
    const source=await projectSource(env,u,'APRIL');
    if(source.unconfigured)return null;
    const rows=(await q(env,"SELECT id,status,payload,report FROM yg_advance_requests WHERE json_extract(payload,'$.project_id')='APRIL' OR legacy_id IS NOT NULL").all()).results;
    return projectCommitments(source,rows);
   })()
  ]);
  return new Response(dayunWorkplanPage(schedule.value,budget.value),{headers:{
   'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store'
  }});
 }
 if(path===prefix+'/api/april-activity-claim'){
  if(!manager(u))fail(403,'Klaim kegiatan dikelola Direktur dan Finance.');
  if(req.method==='POST')return json(await saveAprilClaim(env,u,await input(req)));
  fail(405,'Metode tidak didukung.');
 }
 if(path===prefix+'/api/budget'){
  if(!manager(u))fail(403,'Anggaran dikelola Direktur dan Finance.');
  if(req.method==='GET')return json(await loadBudget(env));
  if(req.method==='POST')return json(await saveBudget(env,u,await input(req)));
  fail(405,'Metode tidak didukung.');
 }
 if(path===prefix+'/api/me'&&req.method==='GET')return json({id:u.id,name:u.name,email:u.email,director:director(u),finance:advanceFinance(u),payroll:manager(u),dashboard:manager(u),recipient:await applicantAccount(env,u)});
 if(path===prefix+'/api/projects'&&req.method==='GET')return json(advanceProjects.filter(p=>jpikPic(u)?[jpikId,'APRIL'].includes(p.id):p.id!==jpikId||jpikAccess(u)));
 if(path===prefix+'/api/pjum_preview'&&req.method==='POST'){
  const {importPjumExcel}=await import('./pjum-excel.mjs');return json(importPjumExcel(await binary(req)));
 }
 if(path===prefix+'/api/pjum_resolve'&&req.method==='POST'){
  const body=await input(req),normalize=s=>String(s||'').replace(/\s/g,'').toUpperCase(),um=normalize(string(body.um_number,160));
  const requests=(await q(env,'SELECT * FROM yg_advance_requests WHERE creator=?',u.id).all()).results;
  const numbered=await Promise.all(requests.map(r=>numberedAdvance(env,r)));const matches=requests.filter((r,i)=>normalize(number(r))===um||normalize(numbered[i].number)===um);if(matches.length>1)fail(409,'Nomor UM memiliki lebih dari satu catatan. Pilih UM yang sesuai.');
  if(matches.length===1){if(!uploadAllowed(u,matches[0],'pjum'))fail(409,'PJUM untuk UM ini sudah dikirim atau belum dapat dilaporkan.');return json(await detail(env,matches[0]));}
  if(!manager(u))fail(400,'UM belum ditemukan pada pengajuan Anda. Minta Finance menghubungkan UM arsip terlebih dahulu.');
  const legacy=(await legacySource(env,u)).filter(r=>normalize(r.number)===um);if(legacy.length!==1)fail(400,'Nomor UM pada Excel belum cocok dengan arsip. Pilih UM asal atau periksa nomor pada Excel.');
  const source=legacy[0],expected=/mulyadi/i.test(source.applicant)?'mulyadi@yayasangambut.org':/riena/i.test(source.applicant)?'rienaprasiddha@yayasangambut.org':/zamhar|ariel/i.test(source.applicant)?'zamharier@yayasangambut.org':'';
  if(expected!==u.email.toLowerCase())fail(403,'PJUM harus dilaporkan oleh pengaju UM yang tercantum pada arsip.');
  if(source.bank_status!=='Cocok'||source.bank_amount!==source.amount||!source.paid_date)fail(400,'Bukti pencairan UM lama perlu diperiksa Finance terlebih dahulu.');
  return advancesRoute(new Request(env.APP_ORIGIN+prefix+'/api/legacy',{method:'POST',headers:{Origin:env.APP_ORIGIN,'Content-Type':'application/json'},body:JSON.stringify({id:source.id,owner_email:u.email,paid_date:source.paid_date,reference:source.reference||'Mutasi terverifikasi '+source.paid_date+' / '+source.number})}),env,u);
 }
 if(path===prefix+'/api/email-review'&&req.method==='POST'){
  if(!director(u))fail(403,'Pencatatan UM email hanya untuk Direktur.');
  return importEmailAdvance(env,u,await input(req),ctx);
 }
 if(path===prefix+'/api/document-archive'&&req.method==='GET'){
  if(!manager(u))fail(403,'Akses arsip terbatas.');
  const {records}=await readIntegratedFinance(env);
  return json(records.filter(r=>['UM','PJUM'].includes(r.type)&&!String(r.id).includes('-WORKFLOW-')).map(r=>({
   type:r.type,number:r.documentNumber||r.code,title:r.title,document:r.documentUrl,name:r.documentName,
   folder:r.archiveFolderUrl,email:r.sourceEmailId
  })));
 }
 if(path===prefix+'/api/legacy'&&req.method==='GET'){
  if(!manager(u))fail(403,'Arsip UM dilaporkan oleh Direktur atau Finance.');
  const adopted=(await q(env,'SELECT legacy_id,id,status FROM yg_advance_requests WHERE legacy_id IS NOT NULL').all()).results;
  return json((await legacySource(env,u)).map(r=>({...r,linked:adopted.find(a=>a.legacy_id===r.id)||null})));
 }
 if(path===prefix+'/api/legacy'&&req.method==='POST'){
  if(!manager(u))fail(403,'Arsip UM dilaporkan oleh Direktur atau Finance.');
  const body=await input(req),legacy=(await legacySource(env,u)).find(r=>r.id===body.id);if(!legacy)fail(404,'UM arsip tidak ditemukan.');
  const old=await q(env,'SELECT * FROM yg_advance_requests WHERE legacy_id=?',legacy.id).first();if(old)return json(await detail(env,old));
  if(legacy.reported>0)fail(409,'UM arsip sudah memiliki PJUM. Periksa laporan yang telah ada agar tidak dilaporkan dua kali.');
  // Archive values are retained verbatim. Missing bank metadata must be confirmed
  // against the existing transfer, never interpreted as a new cash payment.
  const paid=date(legacy.paid_date||body.paid_date);if(paid>today())fail(400,'Tanggal pencairan tidak boleh di masa depan.');
  if(!legacy.paid_date&&body.confirm_existing_payment!==true)fail(400,'Konfirmasi bukti pencairan UM lama terlebih dahulu.');
  const reference=legacy.reference||string(body.reference,160),ownerEmail=string(body.owner_email,160).toLowerCase();if(!applicants.has(ownerEmail))fail(400,'Pilih pengaju UM lama.');
  if(legacy.applicant&&/mulyadi|riena|zamhar|ariel/i.test(legacy.applicant)){
   const expected=/mulyadi/i.test(legacy.applicant)?'mulyadi@yayasangambut.org':/riena/i.test(legacy.applicant)?'rienaprasiddha@yayasangambut.org':'zamharier@yayasangambut.org';if(ownerEmail!==expected)fail(400,'Pengaju berbeda dari arsip UM.');
  }
  const owner=await q(env,'SELECT id,email,name FROM users WHERE email=? AND disabled=0',ownerEmail).first();if(!owner)fail(400,'Akun pengaju belum tersedia.');
  const id=crypto.randomUUID(),event=crypto.randomUUID(),at=now(),data={legacy,project_id:legacy.project.replace(/^YG[_-]/,''),project:legacy.project,activity:legacy.title,location:'Sesuai UM arsip',start:paid,end:paid,items:[{description:legacy.title,quantity:1,times:1,days:1,unit:'UM',rate:legacy.amount,subtotal:legacy.amount}],total:legacy.amount,allocations:[],notes:'Pelaporan UM arsip; pencairan telah terjadi.'};
  try{await env.DB.batch([q(env,"INSERT INTO yg_advance_requests(id,creator,creator_email,creator_name,status,payload,total,paid_date,payment_reference,legacy_id,last_event,created_at,updated_at) VALUES(?,?,?,?,'disbursed',?,?,?,?,?,?,?,?)",id,owner.id,owner.email,owner.name,JSON.stringify(data),legacy.amount,paid,'ARSIP:'+legacy.id,legacy.id,event,at,at),q(env,'INSERT INTO yg_advance_events(id,request_id,actor_email,action,version,snapshot,created_at) VALUES(?,?,?,?,1,?,?)',event,id,u.email,'legacy_linked',JSON.stringify({legacy,paid_date:paid,reference,confirmed:body.confirm_existing_payment===true}),at)]);}catch(e){if(String(e.message).includes('UNIQUE constraint'))fail(409,'UM arsip ini sudah terhubung. Muat ulang daftar.');throw e;}
  return json(await detail(env,await read(env,id)),201);
 }
 if(path===prefix+'/api/project-advances'&&req.method==='GET'){
  const projectId=new URL(req.url).searchParams.get('id');
  const visibility=manager(u)?'':' AND creator=?';
  const rows=(await q(env,'SELECT *, '+aprilOrdinal+" FROM yg_advance_requests WHERE json_extract(payload,'$.project_id')=?"+visibility+' ORDER BY seq DESC',projectId,...(manager(u)?[]:[u.id])).all()).results;
  return json(await Promise.all(rows.map(async row=>{
   const record=await numberedAdvance(env,row);
   return {id:row.id,number:record.number,activity:record.payload.activity,total:row.total,status:row.status,paidDate:row.paid_date,paymentReference:row.payment_reference};
  })));
 }
 if(path===prefix+'/api/project'&&req.method==='GET'){
  const url=new URL(req.url);
  if(jpikPic(u)&&![jpikId,'APRIL'].includes(url.searchParams.get('id')))fail(403,'Kas proyek ini tidak tersedia untuk akun Anda.');
  const source=await projectSource(env,u,url.searchParams.get('id'));
  const records=(await q(env,'SELECT id,status,payload,report FROM yg_advance_requests').all()).results;
  const summary=projectCommitments(source,records,url.searchParams.get('exclude'));
  const {results:reports}=await env.DB.prepare(`SELECT r.document_number AS number,r.actual_amount AS total,r.document_url AS url,r.status,
    json_extract(entry.value,'$.lines') AS lines
    FROM finance_settings s,json_each(s.setting_value) entry
    JOIN finance_requests r ON r.id=entry.key
    WHERE s.setting_key=? AND r.type='PJUM' AND r.status NOT IN ('Ditolak','Dibatalkan')
    AND r.actual_amount=(SELECT sum(json_extract(line.value,'$.amount')) FROM json_each(entry.value,'$.lines') line)`)
    .bind('project_report_lines:'+source.id).all();
  const aprilBudget=source.id==='APRIL'&&manager(u)?summary.budgetSummary:null;
  const claimData=aprilBudget
    ?{activityClaim:await loadAprilClaim(env,aprilBudget),claimBudgetVersion:aprilBudget.version}:{};
  const timeline = source.id==='APRIL'&&url.searchParams.get('timeline')==='1'
    ? await loadDayunSchedule().then(schedule=>projectDayunTimeline(schedule,summary)).catch(()=>null)
    : undefined;
  if(jpikPic(u))return json({...summary,archive:[],timeline,activityReports:[]});
  return json({...summary,...claimData,timeline,activityReports:reports.map(r=>({...r,lines:JSON.parse(r.lines)}))});
 }
 if(path===prefix+'/api'){
  if(req.method==='GET'){const rows=(await q(env,'SELECT *, '+aprilOrdinal+' FROM yg_advance_requests '+(manager(u)?'':'WHERE creator=? ')+'ORDER BY seq DESC LIMIT 500',...(manager(u)?[]:[u.id])).all()).results;const attachments=(await q(env,`SELECT f.request_id,f.id,f.purpose,${env.FINANCE_DRIVE_FOLDER_ID?"d.web_url":"NULL AS web_url"} FROM yg_advance_files f
   JOIN yg_advance_requests r ON r.id=f.request_id ${env.FINANCE_DRIVE_FOLDER_ID?"LEFT JOIN yg_advance_drive d ON d.file_id=f.id AND d.status='archived'":""}
   WHERE f.purpose IN ('um','pjum') AND lower(f.filename) LIKE '%.xlsx' AND f.storage_key NOT LIKE 'advance-print/%' `+(manager(u)?'':'AND r.creator=? ' )+'ORDER BY f.created_at DESC',...(manager(u)?[]:[u.id])).all()).results;
   return json(await Promise.all(rows.map(async row=>{
    const record=await numberedAdvance(env,row);
    record.workbooks={};
    for(const purpose of ['um','pjum']){
     const file=attachments.find(f=>f.request_id===row.id&&f.purpose===purpose);
     if(file)record.workbooks[purpose]={url:(purpose==='pjum'?primaryWorkbook(file.web_url):file.web_url)||prefix+'/api/'+row.id+'/files/'+file.id,download:!file.web_url};
    }
    if(row.id===dayunRequestId)record.workbooks.um={url:'https://drive.google.com/file/d/'+dayunWorkbookId+'/view'};
    return record;
   })));}
  if(req.method==='POST'){
   const data=await linkAdvanceProject(env,u,advanceInput(await input(req))),id=crypto.randomUUID(),event=crypto.randomUUID(),at=now();
   await env.DB.batch([q(env,'INSERT INTO yg_advance_requests(id,creator,creator_email,creator_name,payload,total,last_event,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)',id,u.id,u.email,u.name,JSON.stringify(data),data.total,event,at,at),q(env,'INSERT INTO yg_advance_events(id,request_id,actor_email,action,version,snapshot,created_at) VALUES(?,?,?,?,1,?,?)',event,id,u.email,'created',JSON.stringify(data),at)]);
   return json(await detail(env,await read(env,id)),201);
  }
  fail(405,'Metode tidak didukung.');
 }
 const match=path.match(/^\/finance\/advances\/api\/([a-f0-9-]{36})(?:\/(files|[a-z_]+)(?:\/([a-f0-9-]{36}))?)?$/);if(!match)fail(404,'Halaman tidak ditemukan.');
 const [,id,action,fileId]=match,row=await read(env,id);visible(u,row);
 if(action==='archive_sign'&&!fileId&&['GET','POST'].includes(req.method)){
  if(!advanceFinance(u)&&!director(u))fail(403,'Akses arsip terbatas.');
  const {archiveSign}=await import('./um-archive-sign.mjs');
  return json(await archiveSign(env,await numberedAdvance(env,row),u.email.toLowerCase(),req.method==='POST'?await input(req):null));
 }
 const sheetPreview=new URL(req.url).searchParams.get('view')==='sheet';
 if(action==='files'&&fileId&&req.method==='GET'){
  const file=await q(env,'SELECT * FROM yg_advance_files WHERE id=? AND request_id=?',fileId,id).first();if(!file)fail(404,'Berkas tidak ditemukan.');const object=await env.MEDIA.get(file.storage_key);if(!object)fail(404,'Berkas belum tersedia.');
  if(file.storage_key?.startsWith('pjum-sheet/')&&file.purpose==='pjum'&&!sheetPreview&&!new URL(req.url).searchParams.has('recipients')&&!new URL(req.url).searchParams.has('original')){
   const {excelCopy}=await import('./excel-signatures.mjs');
   const signed=await excelCopy(env,'PJUM',id,file.id).catch(()=>null);
   if(signed)return signed;
  }
  if(sheetPreview){
   if(!['um','pjum'].includes(file.purpose)||file.mime!=='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')fail(400,'File Excel UM atau PJUM tidak tersedia.');
   const {advanceSheetPreview}=await import('./advance-sheet-preview.mjs');
   return advanceSheetPreview(new Uint8Array(await object.arrayBuffer()),file.purpose,file.filename);
  }
  if(new URL(req.url).searchParams.get('recipients')==='1'){
   if(!row.report||file.purpose!=='pjum'||file.mime!=='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')fail(400,'Excel PJUM tidak tersedia.');
   const {pjumExcelWithRecipients}=await import('./pjum-excel.mjs');
   const bytes=pjumExcelWithRecipients(new Uint8Array(await object.arrayBuffer()),JSON.parse(row.report).items);
   return new Response(bytes,{headers:{'Content-Type':file.mime,'Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(file.filename.replace(/\.xlsx$/i,'-penerima.xlsx')),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
  }
   const imagePage=new URL(req.url).searchParams.get('image_page');if(imagePage!==null){const image=await receiptImage(new Uint8Array(await object.arrayBuffer()),file.mime,Number(imagePage));if(image.error)fail(422,image.error);return new Response(image.bytes,{headers:{'Content-Type':image.mime,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});}
  return new Response(object.body,{headers:{'Content-Type':file.mime,'Content-Disposition':(new URL(req.url).searchParams.get('preview')==='1'&&['application/pdf','image/jpeg','image/png'].includes(file.mime)?"inline":"attachment")+"; filename*=UTF-8''"+encodeURIComponent(file.filename),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
 }
 if(action==='print_sheet'&&req.method==='POST'){
  if(!env.FINANCE_DRIVE_FOLDER_ID)fail(503,'Folder Google Drive keuangan belum terhubung.');
  const {kind,version}=await input(req);
  if(version!==row.version)fail(409,'Pengajuan berubah. Muat ulang.');
  if(!['um','pjum'].includes(kind))fail(400,'Pilih dokumen UM atau PJUM.');
  let file=await q(env,"SELECT * FROM yg_advance_files WHERE request_id=? AND purpose=? AND mime=? AND storage_key NOT LIKE 'advance-print/%' ORDER BY created_at DESC,id DESC LIMIT 1",id,kind,workbookMime).first();
  if(!file&&kind==='um'&&!row.legacy_id){
   const event=await q(env,"SELECT (SELECT max(v.version) FROM yg_advance_events v WHERE v.request_id=r.id AND v.action IN ('submit','check','approve')) AS version,e.snapshot FROM yg_advance_requests r JOIN yg_advance_events e ON e.request_id=r.id WHERE r.id=? AND e.action='submit' ORDER BY e.version DESC LIMIT 1",id).first();
   file=await officialWorkbook(env,row,event&&JSON.parse(event.snapshot).archiveUm?event.version:null);
   if(!file)return json({preview:'/finance/advances/api/'+id+'/excel?view=sheet'});
  }
  if(!file)fail(404,'File Excel untuk dicetak belum tersedia.');
  if(file.storage_key.startsWith('pjum-sheet/')&&['disbursed','pjum_draft','pjum_returned'].includes(row.status))return json({preview:'/finance/advances/api/'+id+'/files/'+file.id+'?view=sheet'});
  const archived=await q(env,"SELECT web_url FROM yg_advance_drive WHERE file_id=? AND status='archived'",file.id).first();
  const result=archived?{url:archived.web_url}:await archiveAdvanceFile(env,file);
  if(!result.url)fail(503,'Excel belum bisa dibuka di Google Drive. Coba lagi.');
  return json({url:result.url});
 }
 if(action==='excel'&&req.method==='GET'){
  const {bytes,filename}=await generatedUmWorkbook(env,row);
  if(sheetPreview){
   const {advanceSheetPreview}=await import('./advance-sheet-preview.mjs');
   return advanceSheetPreview(bytes,'um',filename);
  }
  return new Response(bytes,{headers:{'Content-Type':workbookMime,'Content-Disposition':'attachment; filename="'+filename+'"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
 }
 if(!action&&req.method==='GET'){
  const data=await detail(env,row);
  return json(await receiptDetailView(data,async fid=>{
   const ref=await q(env,'SELECT * FROM yg_advance_files WHERE id=? AND request_id=?',fid,row.id).first();
   if(!ref||ref.purpose!=='pjum'||ref.mime!=='application/pdf')return null;
   return env.MEDIA.get(ref.storage_key);
  }));
 }
 if(action==='import_excel'&&req.method==='POST'){
  if(!uploadAllowed(u,row,'pjum'))fail(403,'Excel hanya dapat diimpor pengaju pada draf PJUM.');
  if(Number(new URL(req.url).searchParams.get('version'))!==row.version)fail(409,'Pengajuan berubah. Muat ulang.');
  const bytes=await binary(req),{importPjumExcel}=await import('./pjum-excel.mjs'),parsed=importPjumExcel(bytes);return json(parsed);
 }
 if(action==='files'&&!fileId&&req.method==='POST'){
  const url=new URL(req.url),purpose=url.searchParams.get('purpose');if(!uploadAllowed(u,row,purpose))fail(403,'Lampiran tidak dapat ditambahkan pada tahap ini.');
  if(Number(url.searchParams.get('version'))!==row.version)fail(409,'Pengajuan berubah. Muat ulang.');
  const name=string(url.searchParams.get('name'),180),bytes=await binary(req),size=bytes.length;
  let mime=new TextDecoder().decode(bytes.slice(0,5))==='%PDF-'?'application/pdf':bytes[0]===255&&bytes[1]===216&&bytes[2]===255?'image/jpeg':bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71?'image/png':null;
  if(purpose==='um'&&/\.xlsx$/i.test(name)){
   const {readAdvanceWorkbook}=await import('./pjum-excel.mjs');
   const workbook=readAdvanceWorkbook(bytes);
   if(!workbook.sheets.length)fail(400,'Excel UM tidak memiliki lembar kerja.');
   workbook.sheetXml(workbook.sheets[0]);
   mime=workbookMime;
  }
  if(!mime&&purpose==='pjum'&&/\.xlsx$/i.test(name)){const {importPjumExcel}=await import('./pjum-excel.mjs');importPjumExcel(bytes);mime='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';}
  if(!mime)fail(400,'Gunakan PDF, JPG, PNG, atau Excel (.xlsx) untuk dokumen UM atau PJUM.');if(!env.MEDIA)fail(503,'Penyimpanan lampiran belum tersedia.');
  const managed=purpose==='pjum'&&mime===workbookMime;
  const similar=(await q(env,'SELECT storage_key FROM yg_advance_files WHERE request_id=? AND purpose=? AND (filename=? OR ?=1) AND size=? AND mime=?',id,purpose,name,managed?1:0,size,mime).all()).results;
  if(similar.length){const hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join(''),digest=await hash(bytes);for(const prior of similar){const object=await env.MEDIA.get(prior.storage_key);if(object){const old=object.arrayBuffer?await object.arrayBuffer():await new Response(object.body).arrayBuffer();if(await hash(old)===digest)return json(await detail(env,row));}}}
  const pages=await receiptPageCount(bytes,mime);const fid=crypto.randomUUID(),key=(managed?'pjum-sheet/':'advances/')+id+'/'+fid,event=crypto.randomUUID(),at=now();await env.MEDIA.put(key,bytes,{httpMetadata:{contentType:mime}});
  try{const out=await env.DB.batch([q(env,'UPDATE yg_advance_requests SET version=version+1,last_event=?,updated_at=? WHERE id=? AND version=?',event,at,id,row.version),q(env,'INSERT INTO yg_advance_files(id,request_id,purpose,filename,mime,size,storage_key,actor_email,created_at,pages) SELECT ?,id,?,?,?,?,?,?,?,? FROM yg_advance_requests WHERE id=? AND last_event=?',fid,purpose,name,mime,size,key,u.email,at,pages,id,event),q(env,'INSERT INTO yg_advance_events(id,request_id,actor_email,action,version,snapshot,created_at) SELECT ?,id,?,?,version,?,updated_at FROM yg_advance_requests WHERE id=? AND last_event=?',event,u.email,'file_added',JSON.stringify({purpose,name}),id,event)]);if(!out[0].meta.changes)fail(409,'Pengajuan berubah. Muat ulang dan unggah kembali.');}catch(e){await env.MEDIA.delete(key);throw e;}
  if(!managed&&env.FINANCE_DRIVE_FOLDER_ID)await archiveAdvanceFile(env,{id:fid,request_id:id,purpose,filename:name,mime,size,storage_key:key});
  return json(await detail(env,await read(env,id)));
 }
 if(req.method!=='POST'&&req.method!=='PUT')fail(405,'Metode tidak didukung.');
 if(action==='report_sign'&&req.method==='POST'){
  if(!advanceFinance(u)&&!director(u))fail(403,'Akses arsip terbatas.');
  const count={pjum_checked:2,settlement:3,closed:3}[row.status];
  if(!count||!row.report)fail(409,'PJUM belum diperiksa.');
  try{
   const {refreshReport}=await import('./excel-signatures.mjs');
   await refreshReport(env,id,count);
  }catch(e){
   fail(409,/^(Tahap tanda|Excel utama|Versi Drive|Identitas Excel|Arsip utama|Peran tidak|Nama penanda|Gambar tanda|Tanda tangan privat|Kolom tanda|Versi baru)/.test(e.message)?e.message:'Gagal memverifikasi Excel PJUM di Drive.');
  }
  return json(await detail(env,await read(env,id)));
 }
 if(action==='drive'&&req.method==='POST'){if(id===dayunRequestId)await syncDayunReview(env,row);await syncAdvanceDrive(env,id);return json(await detail(env,row));}
 if(action==='receipt_job'&&req.method==='POST')return json(await receiptJob(env,row,u,await input(req),ctx));
 const body=await input(req);if(body.version!==row.version)fail(409,'Pengajuan berubah. Muat ulang.');
 if(action==='receipt_layout'&&req.method==='POST'){
  const editable=['disbursed','pjum_draft','pjum_returned'].includes(row.status);
  const trial=director(u)&&['pjum_submitted','pjum_checked','settlement','closed'].includes(row.status)&&body.trial===true;
  if(!own(u,row)||(!editable&&!trial))fail(403,'Pemetaan tidak tersedia untuk laporan ini.');
  if(trial&&!JSON.parse(row.report||'{}').items?.some(item=>item.file_id===body.file_id))fail(400,'PDF tidak digunakan oleh laporan ini.');
  const file=await q(env,"SELECT * FROM yg_advance_files WHERE request_id=? AND id=? AND purpose='pjum' AND mime='application/pdf'",id,body.file_id).first();
  const offset=body.offset;
  if(!file||!file.pages||file.pages>100||!Number.isInteger(offset)||offset<0||offset>=file.pages||offset%3)fail(400,'Periksa berkas dan halaman PDF.');
  const {classifyPages,bundleIndex}=await import('./pjum-layout.mjs');
  if(offset===0&&body.indexOnly===true)return json({index:await bundleIndex(env,file)});
  return json({kinds:await classifyPages(env,file,offset)});
 }
 // Read-only benchmark. Derive evidence exclusively from the saved report.
 if(action==='receipt_trial'&&req.method==='POST'){
  if(!director(u)||!own(u,row)||!['pjum_submitted','pjum_checked','settlement','closed'].includes(row.status))
   fail(403,'Uji baca hanya untuk laporan Direktur sendiri yang sudah dikirim.');
  const report=JSON.parse(row.report||'{}'),items=report.items||[],offset=body.offset;
  if(!Number.isInteger(offset)||offset<0||offset>=items.length||offset%3!==0)fail(400,'Kelompok halaman tidak tersedia.');
  const files=(await q(env,"SELECT * FROM yg_advance_files WHERE request_id=? AND purpose='pjum'",id).all()).results;
  const pages=items.slice(offset,offset+3).map(({file_id,page})=>{
   const file=files.find(f=>f.id===file_id&&['application/pdf','image/jpeg','image/png'].includes(f.mime));
   if(!file||!Number.isInteger(page)||page<1||page>(file.pages||1))fail(400,'Periksa tautan halaman kuitansi.');
   return {file_id,page,file};
  });
  if(!env.AI)fail(503,'Layanan pembacaan otomatis tidak tersedia.');
  const start=Date.now();
  const scans=await scanBatch(env,pages);
  const elapsed=Date.now()-start;
  const checks=receiptChecks({...report,items:items.slice(offset,offset+3),receipt_reviews:[]},files,scans,row.paid_date);
  return json({elapsed,rows:checks.rows.map((r,i)=>({
   index:offset+i+1,retried:!!r.result?.retried,retryReason:r.result?.retryReason,error:!!r.result?.error,reason:scans[i].result.error||null,
   fields:r.comparisons.map(c=>({label:c.label,status:c.status,...(c.status==='Berbeda'?{actual:c.actual,expected:c.expected}:{})}))
  }))});
 }
 if(action==='ocr_correction'&&req.method==='POST'){
  if(!own(u,row)||!['pjum_draft','pjum_returned'].includes(row.status))fail(403,'Koreksi hanya untuk pelapor pada draf PJUM.');
  const data=await detail(env,row),{index,field}=body,item=data.report?.items?.[index],check=data.checks?.rows?.[index];
  if(!Number.isInteger(index)||!item?.file_id||!check?.read||body.key!==receiptReviewKey(item))fail(409,'Periksa bukti dan muat ulang hasil pemindaian.');
  if(!['amount','date','recipient','receipt_no'].includes(field))fail(400,'Kolom tidak valid.');
  const note=string(body.note||'',1000,true),key=receiptReviewKey(item);
  let value=string(body.value||'',200,true);
  if(field==='amount'){
   if(!/^[1-9][0-9]{0,14}$/.test(value))fail(400,'Masukkan rupiah tanpa tanda pemisah.');
   value=Number(value);
  }
  if(field==='date')date(value);
  const previous=data.events.filter(e=>e.action==='ocr_correction'&&e.snapshot.key===key&&e.snapshot.field===field).at(-1);
  const original=check.result?.[field]??null;
  if(String(previous?.snapshot.value??original??'')===String(value))fail(409,'Nilai sudah sama.');
  const snapshot={key,index,field,original,value,note,page:item.page,receipt_no:item.receipt_no};
  return json(await detail(env,await mutate(env,row,u,'ocr_correction',{report:row.report},snapshot)));
 }
 if(action==='receipt_review'&&req.method==='POST'){
  if(!own(u,row)||!['pjum_draft','pjum_returned'].includes(row.status))fail(403,'Hanya pelapor dapat mengonfirmasi kuitansi pada draf PJUM.');
  const data=await detail(env,row),report=data.report,index=body.index,check=data.checks?.rows[index];
  if(!Number.isInteger(index)||!check||!report?.items[index])fail(400,'Pilih kuitansi pada laporan ini.');
  if(!['matched','needs_fix'].includes(body.status))fail(400,'Pilih hasil pemeriksaan kuitansi.');
  if(!check.read)fail(400,'Jalankan pembacaan otomatis terlebih dahulu.');
  if(body.status==='matched'&&check.issues.length)fail(400,'Lengkapi data dan tautan bukti terlebih dahulu.');
  if(!check.manual&&!check.warnings.length&&check.comparisons.every(c=>c.status==='Cocok'))fail(400,'Kuitansi ini sudah cocok otomatis.');
  const note=string(body.note||'',2000,body.status==='needs_fix');
  const allowedFields=['receipt_no','recipient','amount','date','description','other'];
  const fields=body.status==='needs_fix'&&Array.isArray(body.fields)?[...new Set(body.fields)]:[];
  if(body.status==='needs_fix'&&(!fields.length||fields.some(f=>!allowedFields.includes(f))))fail(400,'Pilih bidang data yang perlu diperbaiki.');
  const review={index,key:receiptReviewKey(report.items[index]),status:body.status,fields,note,actor_email:u.email,actor_name:u.name||u.email,created_at:now()};
  report.receipt_reviews=[...(report.receipt_reviews||[]).filter(r=>r.index!==index),review];
  return json(await detail(env,await mutate(env,row,u,'receipt_review',{report:JSON.stringify(report)},review)));
 }
 if(action==='scan'&&req.method==='POST'){
  if(!uploadAllowed(u,row,'pjum')&&!advanceFinance(u))fail(403,'Pembacaan bukti tidak tersedia pada tahap ini.');
  if(!['disbursed','pjum_draft','pjum_returned','pjum_submitted'].includes(row.status))fail(409,'Tahap PJUM telah berubah.');
  const pages=body.pages||[{file_id:body.file_id,page:body.page}];
  if(!Array.isArray(pages)||pages.length<1||pages.length>3)fail(400,'Periksa 1-3 halaman sekaligus.');
  const keys=new Set();for(const p of pages){if(!p||typeof p.file_id!=='string'||!Number.isInteger(p.page)||p.page<1||p.page>100)fail(400,'Pilih bukti dan halaman 1-100.');const key=p.file_id+':'+p.page;if(keys.has(key))fail(400,'Halaman pemeriksaan berulang.');keys.add(key);}
  const fileRequests=new Map();
  const sources=await Promise.all(pages.map(async p=>{
   if(!fileRequests.has(p.file_id))fileRequests.set(p.file_id,q(env,"SELECT * FROM yg_advance_files WHERE request_id=? AND id=? AND purpose='pjum'",row.id,p.file_id).first());
   const file=await fileRequests.get(p.file_id);
   if(!file||!['application/pdf','image/jpeg','image/png'].includes(file.mime))fail(400,'Pilih PDF atau gambar bukti PJUM.');
   if(file.pages&&p.page>file.pages)fail(400,'Halaman tidak ada pada bukti.');
   const stored=await q(env,'SELECT result FROM yg_advance_ocr WHERE request_id=? AND file_id=? AND page=?',row.id,file.id,p.page).first();
   const previous=stored?JSON.parse(stored.result):null;
   const cached=previous&&!previous.error&&previous.receipt_number_engine==='header-crop-v1'&&String(previous.receipt_no||'').trim()?previous:null;
   return {...p,file,previous,cached};
  }));
  const pending=sources.filter(p=>!p.cached);if(!pending.length)return json(await detail(env,row));
  const results=await scanBatch(env,pending);
  // The OCR result belongs to the immutable file and page, not to a draft revision.
  const at=now();
  for(let attempt=0;attempt<5;attempt++){
   const latest=await read(env,row.id);
   if(!uploadAllowed(u,latest,'pjum')&&!advanceFinance(u))fail(403,'Pembacaan bukti tidak tersedia pada tahap ini.');
   if(!['disbursed','pjum_draft','pjum_returned','pjum_submitted'].includes(latest.status))fail(409,'Tahap PJUM telah berubah.');
   const event=crypto.randomUUID();
   const out=await env.DB.batch([q(env,'UPDATE yg_advance_requests SET version=version+1,last_event=?,updated_at=? WHERE id=? AND version=?',event,at,row.id,latest.version),...results.map(p=>q(env,'INSERT INTO yg_advance_ocr(request_id,file_id,page,result,created_at) SELECT id,?,?,?,? FROM yg_advance_requests WHERE id=? AND last_event=? ON CONFLICT(request_id,file_id,page) DO UPDATE SET result=excluded.result,created_at=excluded.created_at WHERE yg_advance_ocr.created_at < excluded.created_at',p.file_id,p.page,JSON.stringify(p.result),at,row.id,event)),q(env,'INSERT INTO yg_advance_events(id,request_id,actor_email,action,version,snapshot,created_at) SELECT ?,id,?,?,version,?,updated_at FROM yg_advance_requests WHERE id=? AND last_event=?',event,u.email,'receipt_read',JSON.stringify({pages:results}),row.id,event)]);
   if(out[0].meta.changes)return json(await detail(env,await read(env,row.id)));
  }
  fail(409,'Draf telah berubah. Muat ulang.');
 }
 if(action==='title'&&req.method==='POST'){
  if(!own(u,row)||row.status!=='submitted')fail(403,'Hanya pengaju dapat memperbaiki nama kegiatan saat pemeriksaan UM.');
  const activity=string(body.activity,500),data=JSON.parse(row.payload);
  if(activity===data.activity)return json(await detail(env,row));
  const previous=data.activity;data.activity=activity;
  return json(await detail(env,await mutate(env,row,u,'title_updated',{payload:JSON.stringify(data)},{previous,activity})));
 }
 if(!action&&req.method==='PUT'){
  if(!own(u,row)||!['draft','returned'].includes(row.status))fail(403,'Hanya pengaju yang dapat menyunting draf UM.');const data=await linkAdvanceProject(env,u,advanceInput(body));
  const previousNumber=await numberedAdvance(env,row);
  if(previousNumber.document_number&&data.project_id!==previousNumber.payload.project_id)fail(409,'Sumber dana UM yang sudah bernomor tidak dapat diubah. Buat pengajuan baru untuk sumber dana lain.');
  if(previousNumber.payload.document_number)data.document_number=previousNumber.payload.document_number;
  return json(await detail(env,await mutate(env,row,u,'updated',{payload:JSON.stringify(data),total:data.total},data)));
 }
 if(req.method!=='POST')fail(405,'Metode tidak didukung.');
 const status=advanceTransition(u,row,action),changes={status},snapshot={};
 let allocation=null;
 if(action==='submit'&&JSON.parse(row.payload).project_id){
  const data=await linkAdvanceProject(env,u,JSON.parse(row.payload));
  if(!row.legacy_id&&!data.document_number&&row.id!==savingGatheringAdvanceId&&
     !(data.project_id==='APRIL'&&row.seq<=lastOriginalAdvanceSequence&&row.created_at.slice(0,4)==='2026')){
   const {entries,stamp}=await numberRegister(env),at=now();
   allocation={at,stamp};
   data.document_number=annualSeries(entries,'UM',advanceProjectCode(data.project_id),at).next;
   snapshot.document_number=data.document_number;
  }
  changes.payload=JSON.stringify(data);snapshot.allocations=data.allocations;snapshot.archiveUm=true;
 }
 if(['return','report_return'].includes(action))changes.note=string(body.note,4000);
 else if(['check','approve','report_check','report_approve'].includes(action))changes.note=string(body.note||'',4000,false);
 if(action==='disburse'){
  changes.paid_date=date(body.date);
  if(changes.paid_date>today())fail(400,'Tanggal pencairan tidak boleh di masa depan.');
  const {paymentRef}=await import('./pku-ledger.mjs');
  changes.payment_reference=paymentRef(body.payment_account,string(body.reference,160));
  snapshot.payment_account=body.payment_account||'BTR';
  if(snapshot.payment_account==='PKU'){
   const {install}=await import('./finance-controls.mjs');await install(env.DB);
  }
  const normalizeRef=value=>String(value??'').trim().replace(/^(?:CK|JM)[ -]*/i,'').replace(/^0+(?=\d+$)/,'');
  const reference=normalizeRef(changes.payment_reference);
  const history=await advanceBankHistory(env);
  const matches=(history?.rows??[]).filter(bank=>
   /^[A-Za-z0-9][A-Za-z0-9/-]*$/.test(reference)&&bank.date===changes.paid_date&&!bank.dateIssue&&bank.credit===0&&bank.debit===Math.round(row.total*100)&&
   [bank.reference,/^(?:CK|JM)[ -]+(\d+)/i.exec(bank.description)?.[1]].some(value=>normalizeRef(value)===reference));
  if(matches.length===1){
   const bank=matches[0];
   const canonical=/^(?:CK|JM)[ -]+(\d+)/i.exec(bank.description)?.[1];
   if(canonical)changes.payment_reference=canonical.padStart(8,'0');
   snapshot.bankTransactionId=bank.id;
  }else{
   await proof(env,id,'payment');
  }
  snapshot.amount=row.total;snapshot.date=changes.paid_date;snapshot.reference=changes.payment_reference;
 }
 if(action==='report'){
  const data=advanceInput(body,true),project=JSON.parse(row.payload).project_id;
  if(project){
   const {entries,submitted}=await numberRegister(env);
   const prior=submitted.find(e=>e.request_id===id);
   data.report_number=prior?(prior.n||JSON.parse(row.report).report_number):annualSeries(entries,'PJUM',seriesFor(project),now()).next;
  }
  changes.report=JSON.stringify(data);changes.actual=data.total;Object.assign(snapshot,data);}
 if(action==='report_submit'){
  if(row.total>row.actual)await proof(env,id,'settlement');
  await proof(env,id,'pjum');if(!row.report)fail(400,'Isi rincian PJUM terlebih dahulu.');
  const data=await detail(env,row),report=data.report;
  if(!data.checks.complete)fail(400,'Lengkapi nomor kuitansi dan halaman bukti; perbaiki nomor/halaman ganda serta tanggal pengeluaran.');

  if(report.report_date>today())fail(400,'PJUM dapat diajukan mulai tanggal laporan. Simpan sebagai draf terlebih dahulu.');

  const project=JSON.parse(row.payload).project_id;
  if(project){
   const {entries,submitted,stamp}=await numberRegister(env),at=now();
   const prior=submitted.find(e=>e.request_id===id);
   const assigned=prior?(prior.n||report.report_number):annualSeries(entries,'PJUM',seriesFor(project),at).next;
   if(!assigned||assigned!==report.report_number)fail(409,'Nomor PJUM berubah. Simpan ulang draf dan sesuaikan Excel dengan '+assigned+'.');
   allocation={at,stamp};
   snapshot.report_number=assigned;
  }
  if(body.sourceEmailId){
   if(!director(u))fail(403,'Hanya Direktur dapat menautkan arsip Gmail.');
   const source=reviewMessageId(body.sourceEmailId);
   if(!source)fail(400,'Periksa ID pesan Gmail PJUM asli.');
   if(await q(env,"SELECT id FROM yg_advance_events WHERE action='report_submit' AND json_extract(snapshot,'$.sourceEmailId')=?",source).first())fail(409,'Pesan PJUM sudah terdaftar.');
   snapshot.sourceEmailId=source;
  }
  const sheet=await q(env,"SELECT * FROM yg_advance_files WHERE request_id=? AND purpose='pjum' AND mime=? ORDER BY created_at DESC,id DESC LIMIT 1",id,workbookMime).first();
  if(sheet?.storage_key.startsWith('pjum-sheet/')){
   const {importPjumExcel}=await import('./pjum-excel.mjs');
   const book=importPjumExcel(new Uint8Array(await (await env.MEDIA.get(sheet.storage_key)).arrayBuffer()));
   if(!book.report_number||book.report_number!==report.report_number||book.report_number.length>120||!/[0-9]/.test(book.report_number))fail(400,'Samakan nomor PJUM pada Excel dan formulir sebelum mengirim.');
   if(book.total!==row.actual)fail(400,'Samakan total Excel dan rincian PJUM sebelum mengirim.');
   snapshot.pjumSheet=sheet.id;
   snapshot.pjumFilename=reportName(book.report_number);
  }
  snapshot.checks=data.checks;snapshot.report_date=report.report_date;
 }
 if(action==='report_check'){
  const data=await detail(env,row);if(!data.checks?.complete)fail(400,'Bukti PJUM belum lengkap.');
  if(body.evidence_reviewed!==true)fail(400,'Konfirmasi pemeriksaan kuitansi asli, tanda tangan, dan kesesuaian kegiatan.');
  if(data.checks.warnings&&!body.note?.trim())fail(400,'Isi hasil pemeriksaan atas peringatan kuitansi.');
  snapshot.evidence_reviewed=true;snapshot.checks=data.checks;
 }
 if(action==='settle'){
  await proof(env,id,'settlement');if(amount(body.amount)!==Math.abs(row.total-row.actual))fail(400,'Nominal penyelesaian harus sama dengan selisih UM dan realisasi.');const settledDate=date(body.date);if(settledDate>new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Jakarta'}))fail(400,'Tanggal penyelesaian tidak boleh di masa depan.');changes.settlement_reference=string(body.reference,160);Object.assign(snapshot,{amount:body.amount,date:settledDate,reference:changes.settlement_reference,direction:row.total>row.actual?'refund':'reimbursement',...(row.actual>row.total?{verifiedPostingV1:true}:{})});
 }
 let updated=await mutate(env,row,u,action,changes,{...snapshot,note:changes.note||''},allocation);
 if(ctx&&['report_submit','report_check','report_approve'].includes(action)&&env.FINANCE_DRIVE_FOLDER_ID)
  ctx.waitUntil(syncAdvanceDrive(env,id).then(()=>import('./excel-signatures.mjs')).then(async m=>{
   if(action!=='report_submit')await m.refreshReport(env,id,action==='report_check'?2:3);
   return m.saveSigned(env,'PJUM',id);
  }).catch(()=>console.warn('Periksa arsip TTD PJUM',id)));
 if(action==='report_submit'&&ctx&&!env.FINANCE_DRIVE_FOLDER_ID)ctx.waitUntil(syncAdvanceDrive(env,id).catch(()=>console.warn('Retry arsip PJUM',id)));
 if(ctx&&((action==='submit'&&snapshot.archiveUm)||['check','approve'].includes(action)))ctx.waitUntil(syncOfficialUm(env,id).catch(()=>console.warn('Retry arsip UM',id)));
 if(action==='report_approve'&&updated.status==='settlement'){
  await settleApprovedReports(env,(await env.DB.prepare('SELECT * FROM yg_advance_requests ORDER BY seq').all()).results,updated.id);
  updated=await read(env,row.id);
 }
 if(onClosed&&updated.status==='closed'&&['report_approve','settle'].includes(action)){
  const posting=onClosed(id).catch(()=>console.warn('PJUM Director: retry scheduled',id));
  if(ctx)ctx.waitUntil(posting);else await posting;
 }
 if(['submit','report_submit','report_check','approve'].includes(action)&&ctx)ctx.waitUntil(sendPjumReviewEmails(env,id).catch(()=>{}));
 if(id===dayunRequestId&&['check','approve','return'].includes(action)){
  try{await syncDayunReview(env,updated);}catch{ return json({...await detail(env,updated),workbookSyncWarning:'Status UM tersimpan. Sinkronisasi tanda tangan Excel perlu diulangi.'}); }
 }
 return json(await detail(env,updated));
}

// Correct the submitted description in place. No re-submission, approval or new payment.
export const coachingId='b4397146-3c90-42a0-993e-289c778374a7';
export function coachingCorrection(row,user){
 if(row?.id!==coachingId||row.status!=='pjum_submitted'||!own(user,row)||row.actual!==21378700||
    row.total!==46350000||JSON.parse(row.payload).project_id!=='APRIL')return;
 const report=JSON.parse(row.report),item=report.items?.[17],reviews=report.receipt_reviews?.filter(x=>x.index===17);
 if(report.items?.length!==22||report.items.reduce((s,i)=>s+i.subtotal,0)!==row.actual||report.total!==row.actual||
   Number(item?.receipt_no)!==18||item.date!=='2026-12-01'||item.subtotal!==85000||
   item.description!=='Ngopi di RM. Bukit Indah'||reviews?.length!==1)return;
 const previous=reviews[0],description='Makan dan minum di RM Bukit Indah';
 if(previous.status!=='needs_fix'||previous.key!==receiptReviewKey(item)||!previous.note?.includes(description))return;
 const before=item.description;
 item.description=description;
 const review={index:17,key:receiptReviewKey(item),status:'matched',fields:[],note:'Uraian disesuaikan dengan nota dan Excel B32. Nominal dan tanggal tetap.',
  actor_email:user.email,actor_name:user.name||user.email,created_at:now()};
 report.receipt_reviews=report.receipt_reviews.map(x=>x===previous?review:x);
 return {report,snapshot:{before,description,previous,review}};
}
export async function correctCoaching(env,user,version){
 const row=await read(env,coachingId);
 const fix=director(user)&&coachingCorrection(row,user);
 if(!fix||String(row.version)!==version)return false;
 const data=await detail(env,row);
 const checks=receiptChecks(fix.report,data.files,data.ocr,row.paid_date);
 if(!checks.complete||checks.unresolved||!checks.rows[17].read)return false;
 await mutate(env,row,user,'receipt_review',{report:JSON.stringify(fix.report)}, {...fix.snapshot.review,correction:fix.snapshot});
 return true;
}
