import {isDayunNotice} from './project-document-count.mjs';
import {applyCorrections,revisionFor} from './penabulu-revision.mjs';
import {archiveView} from './finance-archive-gl.mjs';
import {attachEmailEvidence} from './um-email-evidence.mjs';
import {bankIdentity} from './finance-monthly-sources.mjs';
import {bankNoteSignature,archiveMatches,reviewedArchiveLinks} from './pjum-match.mjs';
import {financeDashboardAccess,financeOwner} from './finance-access.mjs';

// Verified January credits settle two components of the December combined UM.
const openingReportReturns=new Map([
 ['PJUM-2026-EMAIL-022',{parent:'UM-2025-023',bank:'2026:8',project:'PPCF'}],
 ['PJUM-2025-SPM25-04',{parent:'UM-2025-023',bank:'2026:2',project:'SPM25'}]
]);

// Source correspondence reviewed against the official report or the newer email.
const pjumArchiveLinks=[
 ['MAIL-19FD52ADE35C9726','19fd52ade35c9726','PJUM-2026-EMAIL-023'],
 ['MAIL-19FDD35363389C4F','19fdd35363389c4f','PJUM-2026-EMAIL-024'],
 ['MAIL-1A0FAF92FD3BA15B','1a0faf92fd3ba15b','PJUM-2026-SPMCLS-04'],
 ['MAIL-1A1E9A78B3A39A0C','1a1e9a78b3a39a0c','PJUM-WORKFLOW-113d9d19-1155-466c-baff-706f759aa73b'],
 ['MAIL-1A1ED70F8A4B54FF','1a1ed70f8a4b54ff','PJUM-WORKFLOW-60e4cc07-7c88-406a-bf99-d5a78a8b90dc'],
 ['MAIL-1A20BADDB66D2E8B','1a293073c129cdc1','PJUM-WORKFLOW-3a225c65-206f-4082-9f85-0c5c73798c89'],
 ['MAIL-1A234AE3A5A3BF80','1a234ae3a5a3bf80','PJUM-EMAIL-1a23147a3523e601'],
 ['MAIL-1A241700B7B1D655','1a241700b7b1d655','MAIL-1A25BBA2C98F977A'],
 ['MAIL-1A24171DCD6682D3','1a24171dcd6682d3','MAIL-1A25BBA2C98F977A'],
 ['MAIL-1A292C007A600344','1a292c007a600344','PJUM-WORKFLOW-b4397146-3c90-42a0-993e-289c778374a7']
];

// Document review only. A bundled email must never be posted as a single Mandiri expense.
// Exclude external mail before matching. Never mutate source files or bank history.
const externalMail=new Set(['19cd47d29218fae1','19cbe58780d72908','19c74dcde28d8c33']);
export function externalArchive(r){
 if(!['UM','PJUM'].includes(r.type))return false;
 const source=r.sourceEmailId||r.source_email_id;
 const link=String(r.documentUrl||r.document_url||'').match(/^https:\/\/mail\.google\.com\/mail\/u\/\d+\/#all\/([a-f0-9]+)$/i);
 return externalMail.has(source)||externalMail.has(link?.[1])||
  /^PJUM-2026-EMAIL-01[246]$/.test(r.id)||
  [r.bank,r.bankName,r.bank_name,r.accountBank,r.project].some(v=>/\bBRKS\b/i.test(v||''));
}
const reviewedMail=new Map([
 ['MAIL-1A25BBA2C98F977A',['1a25bba2c98f977a','Revisi laporan APRIL Dayun · bukti KPB 2, bukan realisasi UM 01']]
]);
// Reviewed source messages are evidence only. Never assign the combined file to a UM.
const reviewedNotices=new Map([
 ['1a2d0a0a869417b0',['23763bf4-7376-4219-87fd-b783fe1858a1','01','01',27200000,21564000]],
 ['1a2d2d87a152437c',['7b2e3f59-f74a-4e0e-9196-1822e5d67f79','02','04',25650000,23186700]]
]);
const evidenceReplies=new Map([
 ['1a2d11740d2f75f9','Konfirmasi penerimaan revisi kuitansi 03 · Penabulu 02/YG_PPR/06/26'],
 ['1a2caa019085bff3','Permintaan revisi kuitansi 03 dan nota · Penabulu'],
 ['1a2cae6d5caa1003','Balasan Riandra · kuitansi dan nota revisi · Penabulu'],
 ['1a2ccc4c2a1cfcfd','Excel gabungan APRIL Dayun · 1.2 sesi 1 sudah dibukukan. Cocokkan sesi 2 dengan UM 04, 1.3 dengan bukti pendampingan dan 3.1 dengan KPB sebelum digunakan.']
]);
export function evidenceReply(r,records){
 const mail=r.sourceEmailId||String(r.documentUrl||'').match(/^https:\/\/mail\.google\.com\/mail\/u\/0\/#all\/([a-f0-9]{16})$/)?.[1];
 if(!mail||!/^([a-f0-9]{16})$/.test(mail)||r.id!=='MAIL-'+mail.toUpperCase()||
    r.type!=='PJUM'||r.workflowId||r.parentUmId||r.archiveCopyOf||isApproved(r)||r.bankReference)return null;
 const notice=reviewedNotices.get(mail);
 if(notice){
  const [workflow,num,origin,total,actual]=notice;
  const target='PJUM-WORKFLOW-'+workflow,report=records.get(target),um=records.get(report?.parentUmId);
  if(report?.type!=='PJUM'||report.workflowId!==workflow||report.archiveCopyOf||um?.type!=='UM'||um.workflowId!==workflow||
     report.documentNumber!==num+'/YG-APRDYN/01/2027'||!um.documentNumber?.startsWith(origin+'/YG-APRDYN/')||
     Number(um.amount)!==total||Number(report.actualAmount)!==actual)return null;
  return {id:r.id,mail,target,note:'Notifikasi pemeriksaan PJUM '+report.documentNumber+' · UM '+um.documentNumber,claim:false};
 }
 // Match future portal notices only to one existing workflow. Preserve ambiguous mail for review.
 const subject=String(r.title||r.subject||'').trim().match(/^\[YG Finance\] Mohon pemeriksaan PJUM - (\S+)$/i);
 if(subject&&!r.documentName&&!r.bankAmount&&!r.approvalDate){
  const matches=[...records.values()].filter(x=>x.type==='PJUM'&&x.workflowId&&x.id==='PJUM-WORKFLOW-'+x.workflowId&&
   x.documentNumber===subject[1]&&x.submissionVerified&&!x.archiveCopyOf);
  const report=matches[0],um=records.get(report?.parentUmId);
  if(matches.length===1&&um?.type==='UM'&&um.workflowId===report.workflowId&&um.workflowPaid&&
    um.project===report.project&&(!r.project||r.project===report.project)&&(!r.documentNumber||r.documentNumber===report.documentNumber)&&
    report.actualAmount>0&&report.advanceAmount===um.amount&&
    (!r.advanceAmount||Number(r.advanceAmount)===um.amount)&&(!r.actualAmount||Number(r.actualAmount)===report.actualAmount)&&
    (!r.amount||Number(r.amount)===report.actualAmount)){
   return {id:r.id,mail,target:report.id,note:'Notifikasi pemeriksaan PJUM '+report.documentNumber+' · UM '+um.documentNumber,claim:false};
  }
 }
 const note=evidenceReplies.get(mail);
 const bundle=mail==='1a2ccc4c2a1cfcfd';
 if(!note){
  const parent=r.inReplyToEmailId||r.in_reply_to_email_id;
  if(!parent||parent!==(r.threadId||r.thread_id)||!r.project||r.documentNumber||r.umNumber||
     Number(r.actualAmount??0)!==0||Number(r.amount??0)!==0||Number(r.advanceAmount??0)!==0||
     !/^re:\s/i.test(r.title||'')||!/(revisi|perbaikan).*(nota|kuitansi|kwitansi)/i.test(r.documentName||''))return null;
  const found=[...records.values()].filter(x=>x.type==='PJUM'&&x.project===r.project&&x.sourceEmailId===parent&&
   !x.archiveCopyOf&&records.get(x.parentUmId)?.type==='UM');
  if(found.length!==1)return null;
  return {id:r.id,mail,target:found[0].id,note:'Lampiran revisi · periksa sebelum digunakan',claim:false};
 }
 const target=bundle?'PJUM-WORKFLOW-b4397146-3c90-42a0-993e-289c778374a7':'PJUM-2026-002';
 const report=records.get(target);
 if(!report||report.type!=='PJUM'||report.archiveCopyOf||records.get(report.parentUmId)?.type!=='UM'||
    Number(report.actualAmount??report.amount)!==(bundle?21378700:49915000)||
    (!bundle&&report.parentUmId!=='UM-2026-EMAIL-005'))return null;
 return {id:r.id,mail,target,bundle,note,claim:false};
}
// GL_2025 rows 123–124 and BB SPM_ok: one Mandiri receipt, two allocations.
// Reconcile the read model only. Keep the original bank amount and source rows.
function reconcileCoffee(records){
 const r=records.get('PJUM-2025-015B'),um=records.get(r?.parentUmId);
 if(r)delete r.auditSplit;
 if(r?.type!=='PJUM'||!isApproved(r)||r.workflowId||r.archiveCopyOf||
    um?.type!=='UM'||!/^UM-2025-/.test(um.id)||financeProject(um.project)!=='SPM25'||
    Number(um.advanceAmount??um.amount)!==41410000||
    ![41310000,41400000].includes(Number(r.actualAmount??r.amount))||
    (r.bankAmount&&Number(r.bankAmount)!==100000)||
    (r.bankDate&&bankDay(r.bankDate)!=='2025-11-19')||
    [...records.values()].some(p=>p!==r&&p.type==='PJUM'&&!p.archiveCopyOf&&p.parentUmId===um.id))return;
 r.auditSplit={gross:100000,refund:10000,donation:90000,date:'2025-11-19'};
 r.amount=r.actualAmount=41400000;
 r.advanceAmount=41410000;
 r.balance=10000;
}
// Restore the archived FCP submission only. The normal approval and bank checks still apply.
function reconcileFcpSubmission(records){
 const um=records.get('UM-2025-016B'),amount=34300000,number='01/YG_FCP/09/2025';
 if(um?.type!=='UM'||um.workflowId||norm(um.project)!=='fcp'||norm(um.title)!=='mangrovesiteidentification'||
    Number(um.advanceAmount??um.amount)!==amount||!isPaid(um))return;
 const id='PJUM-2025-DRIVE-FCP',sourceEmailId='199a8dde36413d71';
 const related=[...records.values()].filter(r=>r.type==='PJUM'&&!r.archiveCopyOf&&
  (r.parentUmId===um.id||r.id===id||[sourceEmailId,'19a24516fdf79614'].includes(r.sourceEmailId)||
   norm(r.documentNumber)===norm(number)||norm(r.project)==='fcp'&&Number(r.actualAmount??r.amount)===amount));
 if(related.length>1||records.has(id)&&records.get(id)!==related[0])return;
 const old=related[0];
 if(old&&(old.workflowId||old.parentUmId&&old.parentUmId!==um.id||Number(old.actualAmount??old.amount)!==amount||
    old.id!==id&&old.sourceEmailId!==sourceEmailId&&norm(old.documentNumber)!==norm(number)||
    ['Draf','Perlu Revisi','Ditolak','Dibatalkan'].includes(old.status)))return;
 const report={id,type:'PJUM',title:um.title,submitter:um.submitter,submittedAt:'2025-09-24',sourceEmailId,
  status:'Dilaporkan ke Riena',...old,parentUmId:um.id,project:um.project,documentNumber:number,
  actualAmount:amount,advanceAmount:amount,amount,balance:0,submissionVerified:true,
  documentUrl:'https://drive.google.com/file/d/1UkdybQIOpSxy4staoCDbG_DfyfNYYEyt/view',
  archiveFolderUrl:'https://drive.google.com/drive/folders/1ESCDuOlgiTdxYWAUeEjF_cGjEElSbYzJ'};
 records.set(report.id,report);
}
// The reviewed scan is already attached to this workflow. Keep the mail
// as an archive reference only, without promoting the draft to submitted.
function linkDayunScan(records,um,report,items){
 const mail='1a2a2ec14c801724',copy=records.get('MAIL-'+mail.toUpperCase());
 const number='03/YG-APRDYN/12/2026';
 if(copy?.type!=='PJUM'||copy.parentUmId||copy.workflowId||copy.archiveCopyOf||isApproved(copy)||
    (copy.sourceEmailId?copy.sourceEmailId!==mail:copy.documentUrl!=='https://mail.google.com/mail/u/0/#all/'+mail)||
    !um?.workflowPaid||um.workflowId!=='0438be4b-74b2-4aa8-8a65-1b36a6772840'||
    financeProject(um.project)!=='APRIL'||um.documentNumber!==number||um.amount!==162680000||
    report.documentNumber!==number||report.actualAmount!==um.amount||report.submittedAt!=='2026-12-22'||
    items?.length!==20||!items[0].file_id||!items.every((line,i)=>line.file_id===items[0].file_id&&
      line.page===i+1&&String(line.receipt_no)===String(i+1)&&
      line.date===(i<15?'2026-12-09':'2026-12-22')&&Number.isSafeInteger(line.subtotal)&&line.subtotal>0)||
    items.reduce((sum,line)=>sum+line.subtotal,0)!==um.amount)return;
 copy.archiveCopyOf=report.id;
}

function applyVerifiedPjumArchiveLinks(records){
 reconcileFcpSubmission(records);
 // Imported mail may reuse the original UM envelope when the reminder subject contains the same number.
 // Only identify the verified correspondence; never change the workflow, bank or journal.
 for(const [mail,reminder,workflow,advance,actual] of [
  ['1a255b0daea0414f','1a2abdd95d957312','0438be4b-74b2-4aa8-8a65-1b36a6772840',162680000,162680000],
  ['1a20baddb66d2e8b','1a29d5fbf5260624',savingGatheringAdvanceId,29341793,29220413],
  ['1a29d5fbf5260624','1a29d5fbf5260624',savingGatheringAdvanceId,29341793,29220413],
  ['1a29d5fb46a86703','1a29d5fb46a86703','b4397146-3c90-42a0-993e-289c778374a7',46350000,21378700]
 ]){
  const copy=records.get('MAIL-'+mail.toUpperCase()),target=records.get('PJUM-WORKFLOW-'+workflow);
  if(copy?.type!=='PJUM'||copy.parentUmId||copy.workflowId||isApproved(copy)||copy.sourceVerifiedReturn||
     !target?.submissionVerified||target.actualAmount!==actual||target.advanceAmount!==advance)continue;
  const source=copy.sourceEmailId||copy.documentUrl?.split('#all/')[1];
  if(source!==reminder&&source!==mail)continue;
  if(mail==='1a255b0daea0414f'){
   const um=records.get(target.parentUmId);
   if(!isDayunNotice(copy,um,target,financeProject))continue;
  }
  copy.archiveCopyOf=target.id;
 }

 for(const [id,email,targetId] of pjumArchiveLinks){
  const row=records.get(id),target=records.get(targetId);
  if(row?.type==='PJUM'&&!row.parentUmId&&row.sourceEmailId===email&&target?.type==='PJUM')
   row.archiveCopyOf=targetId;
 }
 const report=records.get('PJUM-2026-EMAIL-008'),advance=records.get('UM-2025-013');
 // Email 19e627e4a97a6e67 names Termin 2 and the report agrees with the original UM.
 if(report?.type==='PJUM'&&!report.parentUmId&&report.sourceEmailId==='19e627e4a97a6e67'&&
    advance?.type==='UM'&&advance.sourceEmailId==='198a121cce516521'&&
    cents(report.actualAmount??report.amount)===3000000000&&cents(advance.amount)===3000000000&&
    ![...records.values()].some(row=>row.type==='PJUM'&&row.parentUmId===advance.id&&!row.archiveCopyOf))
  report.parentUmId=advance.id;
}

const parse=v=>typeof v==='string'?JSON.parse(v):v;
const norm=v=>String(v||'').toLowerCase().replace(/[^a-z0-9]/g,'');
const aliases={jpikgci2027:'JPIK-GCI-2027',pemantauangcijpikriau:'JPIK-GCI-2027',arc3:'ARC3',aramcophase3:'ARC3',aramcophaseiii:'ARC3',spmcls:'SPMCLS',spmclsriau:'SPMCLS',ppcf:'PPCF',ppcfpematangduku:'PPCF',penabulu:'PENABULU',penabulusmallgrants:'PENABULU',maearth:'MAEARTH',resto:'RESTO',restorasiimboputui:'RESTO',april:'APRIL',aprilgroup:'APRIL',aprildayun:'APRIL',dayunapril:'APRIL',core26:'CORE26',akcf26:'CORE26',aliansikolibricorefund2026:'CORE26',core25:'AK_CORE_2025',akcore2025:'AK_CORE_2025',aliansikolibricorefund2025:'AK_CORE_2025',spm25:'SPM25',spm2025:'SPM25',bpdpks:'BPDPKS',yg:'YG',sav:'YG',savingumumyg:'YG',operasionalyayasan:'YG'};
export const financeProject=value=>{const key=norm(value).replace(/^yg/,'');return aliases[norm(value)]||aliases[key]||String(value||'Belum dialokasikan');};
Object.assign(aliases,{operasionalyg:'YG',arc2:'ARC2',aramcophase2:'ARC2',aramcophaseii:'ARC2',arc1:'ARC1',aramcophase1:'ARC1'});
// Existing assignments issued before project numbering was generalized.
export const lastOriginalAdvanceSequence=7;
export const savingGatheringAdvanceId='3a225c65-206f-4082-9f85-0c5c73798c89';
export function advanceProjectCode(projectId){
 return ({APRIL:'YG-APRDYN',YG:'YG_Sav'})[projectId]||'YG_'+projectId;
}
export function officialAdvanceNumber(row,payload,aprilOrdinal){
 if(payload.legacy?.number)return payload.legacy.number;
 if(payload.document_number)return payload.document_number;
 const [year,month]=row.created_at.slice(0,10).split('-');
 if(row.id===savingGatheringAdvanceId)return '03/YG_Sav/11/2026';
 if(payload.project_id==='APRIL'&&aprilOrdinal)return String(aprilOrdinal).padStart(2,'0')+'/YG-APRDYN/'+month+'/'+year;
 return '';
}
const cents=v=>{const n=Number(v??0);if(!Number.isFinite(n)||n<0||!Number.isSafeInteger(Math.round(n*100)))throw Error('Nominal Finance tidak valid.');return Math.round(n*100);};
const isPaid=r=>r.workflowPaid===true||r.status==='Dicairkan'||r.bankStatus==='Cocok'&&cents(r.bankAmount)===cents(r.advanceAmount??r.amount);
function advanceDocuments(um, amount) {
 if(financeProject(um.project)==='SPMCLS'&&norm(um.documentNumber)==='05ygspmcls112026'&&amount===8616000000){
  return {
   workbook:'https://docs.google.com/spreadsheets/d/10-Wo4r7t8THQu5_T7rpZLjNKQ746XyLN/edit',
   printPdf:'https://drive.google.com/file/d/1cd6Aq8P2TxJo9wPpCjVU1D0JdiCi_E9E/view',
  };
 }
 return {workbook:/\.xls[xm]?$/i.test(um.documentName||'') ? um.documentUrl||null : null};
}
const isApproved=r=>['Disetujui','Selesai','Ditutup'].includes(r.status);
export function financeRecord(row){
 const r={...row};
 for(const [a,b]of Object.entries({parent_um_id:'parentUmId',advance_amount:'advanceAmount',actual_amount:'actualAmount',document_number:'documentNumber',document_url:'documentUrl',document_name:'documentName',archive_folder_url:'archiveFolderUrl',submitted_at:'submittedAt',source_email_id:'sourceEmailId',bank_status:'bankStatus',bank_amount:'bankAmount',bank_date:'bankDate',bank_reference:'bankReference'}))if(r[a]!==undefined&&r[b]===undefined)r[b]=r[a];
 if(!r.documentNumber)r.documentNumber=r.type==='PJUM'?r.pjumNumber:r.umNumber;
 return r;
}
export function mergeFinanceMetadata(archive,sources){
 const records=new Map(sources.map(raw=>{const r=financeRecord(raw);return [r.id,r];}));
 for(const raw of archive){const r=financeRecord(raw),source=records.get(r.id)||{};
  const merged={...source,...r};
  for(const field of ['parentUmId','advanceAmount','actualAmount','bankStatus','bankAmount','bankDate','bankReference','documentNumber','documentUrl','project'])if(merged[field]===undefined||merged[field]===null||merged[field]==='')merged[field]=source[field];
  if(source.type==='PJUM'&&source.bankStatus==='Cocok'&&merged.bankStatus==='Cocok'&&Number(merged.bankAmount)===Number(source.bankAmount)&&Number(source.bankAmount)>0&&Number(source.bankAmount)<=Number(source.balance))merged.sourceVerifiedReturn=true;
  records.set(r.id,merged);
 }
 for(const r of records.values())if(r.type==='PJUM'&&r.bankStatus==='Cocok'&&Number(r.bankAmount)>0&&Number(r.bankAmount)<=Number(r.balance))r.sourceVerifiedReturn=r.sourceVerifiedReturn===true||sources.some(s=>s.id===r.id&&s.bankStatus==='Cocok'&&Number(s.bankAmount)===Number(r.bankAmount));
 return [...records.values()];
}

// A read model only: identifiers link the existing records; no bank transaction
// or allocation is created from UM/PJUM amounts or uploaded transfer images.

const reportFile=url=>/^https:\/\/(?:drive|docs)\.google\.com\/(?:file\/d\/|spreadsheets\/d\/|open\?id=)([\w-]{15,})(?:[/?&#]|$)/.exec(url)?.[1];

// Drive ID hashes reviewed 2026-12-14. The five XLSX copies were byte-identical.
// This is a reviewed snapshot, not a live Drive checksum or an approval.
const reviewedReport='77523b6dc378d3df7997e235d8db1f0ac34e1b892bf4308ac0aca01ab43873db';
const reviewedIds=new Set([
 'edef26dbb79764297a55a41f7b912e0807ac70e4ec5751e5752ffd810d5742ac',
 '4d06bb4e9deef454f41708308d4ed9b8f38ec1e3dc01b720ced95cf49b6106a4',
 'a956104bc6a69842a72bf38e4700f76407f9395c4748b93d541aa80780e3ae43',
 '46dc3c5363227a39aa2ae2a7ea141bb9b12a43ef6ac1d634029a95bd6e42d99c',
 '03e102b7c6e35c5108ef210afd32474ece8796b8526f965b689706dbc5d0674a'
]);
export async function refundAliases(records,rows,approvedIds=reviewedIds){
 const aliases=new Map();
 const files=new Set(records.filter(x=>x.type==='PJUM'&&financeProject(x.project)==='ARC3').map(x=>reportFile(x.documentUrl)));
 for(const b of rows)if(b.credit>0&&financeProject(b.project)==='ARC3'&&Array.isArray(b.evidence))
  for(const e of b.evidence)files.add(reportFile(e.url));
 files.delete(undefined);
 await Promise.all([...files].map(async id=>{
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(id));
  const key=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
  if(approvedIds.has(key))aliases.set(id,reviewedReport);
 }));
 return aliases;
}

// Require a unique report file and an unclaimed physical bank row.
function linkedReturn(r,history,list,project,amount){
 const identity=url=>{
  const id=reportFile(url);
  return project==='ARC3'&&id&&history.refundAliases?.has(id)?'reviewed:'+history.refundAliases.get(id):id;
 };
 const file=identity(r.documentUrl);
 if(!file||!project||project==='Belum dialokasikan'||financeProject(r.project)!==project||
    list.filter(x=>x.type==='PJUM'&&identity(x.documentUrl)===file).length!==1)return;
 const rows=history.rows.filter(b=>b.credit>0&&Array.isArray(b.evidence)&&b.evidence.some(e=>identity(e.url)===file));
 const b=rows[0];
 if(rows.length!==1||b.dateIssue||!b.date||!/^\d{4}-\d{2}-\d{2}$/.test(b.date)||
    !Number.isFinite(Date.parse(b.date))||new Date(b.date).toISOString().slice(0,10)!==b.date||
    b.date>new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Jakarta'})||
    !b.id?.startsWith(b.date.slice(0,4)+':')||b.debit!==0||b.credit!==amount||
    !norm(b.reference)||financeProject(b.project)!==project||
    [r.bankReference,r.settlementReference].some(v=>v&&norm(v)!==norm(b.reference)))return;
 const key=b.id.split(':').slice(0,2).join(':');
 if(history.rows.filter(x=>x.id?.split(':').slice(0,2).join(':')===key).length!==1||
    history.allocations?.some(n=>n.parts?.some(p=>p.refund===key))||
    history.verifiedReturns?.some(l=>'2026:'+l.index===key||l.pjumId===r.id)||
    list.some(x=>x!==r&&x.type==='PJUM'&&String(x.bankDate||'').slice(0,10)===b.date&&
     financeProject(x.project)===project&&cents(x.bankAmount)===amount))return;
 return b;
}

// Date-only bank evidence has no time zone. Keep timestamps for the WIB formatter.
const monthsID = 'jan januari|feb februari|mar maret|apr april|mei|jun juni|jul juli|agu ags agt agustus|sep sept september|okt oktober|nov november|des desember'.split('|');
function bankDay(value){
 if(typeof value!=='string')return value||null;
 const parts=/^(\d{1,2})\s+([a-z]+)\.?\s+(\d{4})$/i.exec(value.trim());
 if(!parts)return value||null;
 const month=monthsID.findIndex(names=>names.split(' ').includes(parts[2].toLowerCase()));
 if(month<0)return value;
 const day=Number(parts[1]),year=Number(parts[3]);
 const date=new Date(Date.UTC(year,month,day));
 return date.getUTCMonth()===month&&date.getUTCFullYear()===year?date.toISOString().slice(0,10):null;
}

// Owner-reviewed assignment only for archived reports without a document link.
// Validate every part against independent credit evidence before using any part.
function reviewedGroup(um,reports,history,list,project,total,issues){
 const reject=(reason,r=um)=>{
  issues.set(r.id,'Setoran gabungan '+r.id+' · '+reason);
  return empty;
 };
 const empty=new Map();
 const header='Setoran PJUM gabungan | '+project+' | '+um.id;
 const notes=(history?.groupNotes||[]).filter(n=>!n.parts&&financeOwner({role:'admin',email:n.by})&&
  n.text?.split(/\r?\n/)[0]===header).sort((a,b)=>b.at.localeCompare(a.at));
 const note=notes[0];
 if(!note||reports.length<2)return empty;
 if(notes[1]?.at===note.at||!isPaid(um)||um.workflowId)return reject('Periksa versi catatan dan status pencairan UM.');
 const lines=note.text.split(/\r?\n/).slice(1);
 const paid=bankDay(um.paymentDate||um.bankDate);
 const debits=history.rows.filter(b=>b.date===paid&&b.debit===total&&financeProject(b.project)===project);
 const debit=debits[0];
 if(lines.length!==reports.length)return reject('Jumlah baris catatan berbeda dari jumlah laporan.');
 if(!paid||debits.length!==1)return reject('Tanggal dan nominal tidak menunjuk satu debit asal.');
 const keyDebit=bankIdentity(debit.id);
 if(!keyDebit||keyDebit!==note.bankId)return reject('ID debit berbeda dari mutasi yang diberi catatan.');
 if(debit.credit!==0||debit.dateIssue||!norm(debit.reference))return reject('Periksa arah, tanggal dan referensi debit.');
 if(note.signature!==bankNoteSignature([debit]))return reject('Versi debit berubah sejak catatan disimpan.');
 if(um.paymentReference&&norm(um.paymentReference)!==norm(debit.reference))return reject('Referensi pembayaran UM berbeda dari referensi debit.');
 if(history.rows.filter(b=>bankIdentity(b.id)===keyDebit).length!==1||
    history.allocations?.some(n=>bankIdentity(n.bankId)===keyDebit))return reject('Debit sudah terbagi atau mempunyai alokasi lain.');
 const result=new Map(),ids=new Set();
 let sum=0;
 for(const line of lines){
  const [id,actual,key,amount,url,...rest]=line.split('|').map(x=>x.trim());
  const r=reports.find(x=>x.id===id);
  if(!r)return reject('ID laporan tidak ditemukan pada UM ini.');
  if(r.documentUrl)return reject('Laporan sudah memiliki tautan. Periksa kesesuaian berkas dengan bukti setoran.',r);
  if(!isApproved(r)||r.workflowId||r.workflowStatus||r.sourceVerifiedReturn)return reject('Periksa persetujuan, alur pengajuan atau setoran yang sudah tercatat.',r);
  if(rest.length||
     result.has(id)||ids.has(key)||!/^\d{4}:\d+$/.test(key)||!reportFile(url)||
     ![actual,amount].every(x=>/^[1-9]\d*$/.test(x)&&Number.isSafeInteger(x*100))||
     cents(r.actualAmount??r.amount)!==actual*100)return reject('Periksa format, duplikasi ID dan nominal realisasi.',r);
  const share=actual*100+amount*100;
  if(r.advanceAmount&&cents(r.advanceAmount)!==share)return reject('Nilai UM pada laporan berbeda dari realisasi ditambah setoran.',r);
  if(r.bankAmount&&cents(r.bankAmount)!==amount*100)return reject('Nominal bank pada arsip berbeda dari setoran.',r);
  const mapped={...r,documentUrl:url};
  const b=linkedReturn(mapped,history,list.map(x=>x===r?mapped:x),project,amount*100);
  if(!b)return reject('Periksa keunikan bukti, proyek, referensi dan pemakaian mutasi '+key+'.',r);
  if(bankIdentity(b.id)!==key||b.date<paid||(r.bankDate&&bankDay(r.bankDate)!==b.date))return reject('ID atau tanggal setoran berbeda dari arsip.',r);
  result.set(id,b);ids.add(key);sum+=share;
 }
 return sum===total?result:reject('Total realisasi dan setoran berbeda dari nilai debit.');
}

export function integrateFinance(archive,workflows,history,approvalEvents=[],decisions=new Map(),invoiceMail=new Map()){
 const approvalDates=new Map(approvalEvents.map(event=>[event.request_id,event.created_at]));
 const records=new Map(archive.filter(r=>!externalArchive(r)).map(raw=>{const r=financeRecord(raw);return [r.id,r];})),warnings=[];
 const official=new Map(),redirect=new Map(),linkedSources=new Set(workflows.map(r=>r.legacy_id).filter(Boolean));
 for(const [id,r]of records){
  if(r.type!=='UM'||!r.documentNumber||!/[/-].*20\d{2}/.test(r.documentNumber))continue;
  const key=financeProject(r.project)+'|'+norm(r.documentNumber),previous=official.get(key);
  if(!previous){official.set(key,r);continue;}
  if(cents(previous.advanceAmount??previous.amount)!==cents(r.advanceAmount??r.amount)){warnings.push({id,reason:'Nomor UM sama dengan nominal berbeda; perlu rekonsiliasi.'});continue;}
  const keep=linkedSources.has(id)||!linkedSources.has(previous.id)&&isPaid(r)&&!isPaid(previous)?r:previous,drop=keep===r?previous:r;
  records.delete(drop.id);redirect.set(drop.id,keep.id);official.set(key,keep);
 }
 for(const r of records.values())if(redirect.has(r.parentUmId))r.parentUmId=redirect.get(r.parentUmId);
 // Resolve only an explicit official UM number, matching project and advance.
 // Ambiguous or incomplete email records remain unresolved; titles are never keys.
 for(const r of records.values()){
  if(r.type!=='PJUM'||r.parentUmId||!r.umNumber)continue;
  const short=/^\d+\/YG_[A-Z0-9_-]+\/(?:0[1-9]|1[012])\/\d{2}$/i.test(r.umNumber);
  if(short){
   if(!r.project||financeProject(r.project)==='Belum dialokasikan')continue;
   const same=[...records.values()].filter(u=>u.type==='UM'&&u.project&&
    financeProject(u.project)===financeProject(r.project)&&
    String(u.documentNumber).toUpperCase()===r.umNumber.toUpperCase());
   const u=same[0],value=cents(r.advanceAmount);
   if(same.length===1&&Number.isSafeInteger(value)&&value>0&&
      cents(u.advanceAmount??u.amount)===value&&(u.amount==null||cents(u.amount)===value))r.parentUmId=u.id;
   continue;
  }
  if(!/[/-].*20\d{2}/.test(r.umNumber))continue;
  const matches=[...records.values()].filter(u=>u.type==='UM'&&norm(u.documentNumber)===norm(r.umNumber)&&financeProject(u.project)===financeProject(r.project)&&cents(u.advanceAmount??u.amount)>0&&cents(u.advanceAmount??u.amount)===cents(r.advanceAmount));
  if(matches.length===1)r.parentUmId=matches[0].id;
 }
 const originalApril=workflows.filter(row=>row.seq<=lastOriginalAdvanceSequence&&parse(row.payload).project_id==='APRIL').sort((a,b)=>a.seq-b.seq);
 const aprilOrdinals=new Map(originalApril.map((row,index)=>[row.id,index+1]));
 for(const row of workflows){
  if(row.status==='cancelled')continue;
  const p=parse(row.payload),report=row.report?parse(row.report):null;
  const parentId=row.legacy_id||'UM-WORKFLOW-'+row.id,old=records.get(parentId);
  // An unpriced email attachment is the same record, never a second cash advance.
  if(old&&p.emailIntake&&old.type==='UM'&&p.legacy?.id===parentId&&p.legacy.amount===row.total){
   if(!Number(old.advanceAmount||old.amount||0)&&!old.bankDate&&!Number(old.bankAmount)){
    old.advanceAmount=old.amount=row.total;
   }
   old.project=p.project_id;
   old.submittedAt=p.legacy.date;
  }
  if(row.legacy_id&&(!old||cents(old.advanceAmount??old.amount)!==cents(row.total))){warnings.push({id:row.id,reason:'UM asal belum cocok dengan arsip.'});continue;}
  const paid=['disbursed','pjum_draft','pjum_returned','pjum_submitted','pjum_checked','settlement','closed'].includes(row.status);
  const number=officialAdvanceNumber(row,p,aprilOrdinals.get(row.id))||'UM-'+String(row.created_at).slice(0,4)+'-'+String(row.seq).padStart(5,'0');
  const project=old?.project||p.project_id||p.project;
  records.set(parentId,{...old,id:parentId,type:'UM',code:old?.code||(p.allocations||[]).map(a=>a.code).join(', '),title:p.activity,project,submitter:row.creator_name,amount:row.total,advanceAmount:row.total,documentNumber:number,submittedAt:old?.submittedAt||row.created_at,workflowId:row.id,workflowStatus:row.status,workflowPaid:paid,status:paid?'Dicairkan':({draft:'Draf',returned:'Perlu Revisi',submitted:'Menunggu Pemeriksaan',checked:'Menunggu Persetujuan',approved:'Disetujui'}[row.status]||row.status),paymentDate:row.paid_date,paymentReference:row.payment_reference,documentUrl:old?.documentUrl||'/finance/advances?id='+row.id});
  if(!report)continue;
  const approved=['settlement','closed'].includes(row.status),submitted=['pjum_submitted','pjum_checked','settlement','closed'].includes(row.status);
  const id='PJUM-WORKFLOW-'+row.id;
  let previousReport=records.get(id);
  for(const [otherId,other]of records){
   if(otherId===id||other.type!=='PJUM'||other.parentUmId!==parentId||!report.report_number||norm(other.documentNumber||other.pjumNumber)!==norm(report.report_number))continue;
   if(cents(other.actualAmount??other.amount)===cents(row.actual)){previousReport={...other,...previousReport};records.delete(otherId);redirect.set(otherId,id);}
   else warnings.push({id:otherId,reason:'Nomor PJUM sama tetapi nominal berbeda; perlu rekonsiliasi.'});
  }
  records.set(id,{...previousReport,id,type:'PJUM',code:[...new Set((report.items||[]).map(i=>i.activity_code).filter(Boolean))].join(', '),parentUmId:parentId,title:p.activity,project,submitter:row.creator_name,amount:row.actual,actualAmount:row.actual,advanceAmount:row.total,balance:row.total-row.actual,documentNumber:report.report_number||number,submittedAt:report.report_date,workflowId:row.id,workflowStatus:row.status,submissionVerified:submitted,approvalDate:approved?approvalDates.get(row.id):null,status:approved?'Disetujui':row.status==='pjum_checked'?'Menunggu Persetujuan':row.status==='pjum_submitted'?'Dilaporkan ke Riena':row.status==='pjum_returned'?'Perlu Revisi':'Draf',documentUrl:previousReport?.documentUrl||'/finance/advances?id='+row.id,settlementReference:row.status==='closed'?row.settlement_reference:null});
  if(row.id==='0438be4b-74b2-4aa8-8a65-1b36a6772840')linkDayunScan(records,records.get(parentId),records.get(id),report.items);
 }
 applyVerifiedPjumArchiveLinks(records);
 reconcileCoffee(records);
 // Assign the existing UM and PJUM together, never create another cash movement.
 for(const [id,parent,amount,fund,index,day] of [
  ['PJUM-2026-EMAIL-006','UM-2026-RESTORASI-001',500000000,'RESTO',70,'2026-06-11'],
  ['PJUM-2026-EMAIL-021','UM-2026-BANK-001',327000000,'SPMCLS',3,'2026-01-13']
 ]){
  const r=records.get(id),u=records.get(parent);
  const matches=history?.rows?.filter(b=>bankIdentity(b.id)==='2026:'+index&&b.date===day&&b.debit===amount&&financeProject(b.project)===fund);
  if(matches?.length===1&&r?.type==='PJUM'&&u?.type==='UM'&&r.parentUmId===parent&&isApproved(r)&&
    cents(r.actualAmount??r.amount)===amount&&cents(u.advanceAmount??u.amount)===amount&&
    [...records.values()].filter(x=>x.type==='PJUM'&&x.parentUmId===parent&&!x.archiveCopyOf).length===1){
   records.set(parent,{...u,project:fund});records.set(id,{...r,project:fund});
  }
 }
 applyCorrections(records,financeProject);
 const correspondence=[];
 for(const r of records.values()){
  const evidence=evidenceReply(r,records)||invoiceCorrespondence(r,invoiceMail);
  if(!evidence)continue;
  correspondence.push(evidence);

 }
 const evidenceIds=new Set(correspondence.map(e=>e.id));
 const list=[...records.values()].filter(r=>!evidenceIds.has(r.id)),groups=new Map(),usedRefunds=new Set(),allocatedReturns=new Map();
 for(const r of list)delete r.auditShare;
 const glShares=attachAuditedShares(list,history);
 const allocationIssues=[];
 const matchedArchives=archiveMatches(list,history,financeProject,new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Jakarta'}),allocationIssues);
 const group=value=>{const id=financeProject(value);if(!groups.has(id))groups.set(id,{id,umPaid:0,pjumApproved:0,pjumUnderReview:0,pjumDraft:0,refundVerified:0,reimbursementVerified:0,outstanding:0,overrun:0,cashIn:0,cashOut:0,netCash:0,requests:[]});return groups.get(id);};
 for(const um of list.filter(r=>r.type==='UM')){
  const g=group(um.project),reports=list.filter(p=>p.type==='PJUM'&&!p.archiveCopyOf&&p.parentUmId===um.id);
  let approved=reports.filter(isApproved),review=reports.filter(p=>!isApproved(p)&&!['Ditolak','Dibatalkan'].includes(p.status)&&(p.verifiedProjectSubmission===true||!['Draf','Perlu Revisi'].includes(p.status)&&(p.submissionVerified===true||['Dilaporkan ke Riena','Menunggu Persetujuan','Pemeriksaan Keuangan'].includes(p.status))));
  let a=cents(um.advanceAmount??um.amount),realized=approved.reduce((n,r)=>n+cents(r.actualAmount??r.amount),0);
  let pending=review.reduce((n,r)=>n+cents(r.actualAmount??r.amount),0),draft=reports.filter(r=>!review.includes(r)&&(r.status==='Draf'||r.status==='Perlu Revisi')).reduce((n,r)=>n+cents(r.actualAmount??r.amount),0);
  let refund=0,reimbursement=0;
  const settlements=[];
  const addSettlement=(kind,report,amount,date,reference)=>{
   if(kind==='refund')refund+=amount;else reimbursement+=amount;
   settlements.push({kind,reportId:report.id,amount,date:bankDay(date),reference:reference||null});
  };
  // Match a complete group only. Never infer individual shares from the combined debit.
  const issues=new Map();
  const linkedGroup=reviewedGroup(um,reports,history,list,g.id,a,issues);
  if(reports.some(r=>matchedArchives.has(r.id))||[...linkedGroup.values()].some(b=>usedRefunds.has(b.id)||allocatedReturns.has(b.id)))linkedGroup.clear();
  if(!linkedGroup.size && history?.rows && reports.length>1 && approved.length===reports.length && isPaid(um) &&
     reports.every(r=>r.id && !r.workflowId && !r.sourceVerifiedReturn && !matchedArchives.get(r.id) &&
       cents(r.advanceAmount)>cents(r.actualAmount??r.amount) && cents(r.actualAmount??r.amount)>0) &&
     reports.reduce((sum,r)=>sum+cents(r.advanceAmount),0)===a){
   const paidOn=bankDay(um.paymentDate||um.bankDate);
   const debits=history.rows.filter(b=>b.debit===a && b.date===paidOn && financeProject(b.project)===g.id);
   const debit=debits[0];
   if(paidOn && debits.length===1 && !debit.dateIssue && debit.credit===0 && norm(debit.reference) &&
      (!um.paymentReference||norm(um.paymentReference)===norm(debit.reference))){
    for(const r of reports){
     const amount=cents(r.advanceAmount)-cents(r.actualAmount??r.amount);
     const b=linkedReturn(r,history,list,g.id,amount);
     if(!b || b.date<paidOn || usedRefunds.has(b.id) || allocatedReturns.has(b.id) ||
        (r.bankDate && bankDay(r.bankDate)!==b.date) || (r.bankAmount && cents(r.bankAmount)!==amount))break;
     linkedGroup.set(r.id,b);
    }
    if(linkedGroup.size!==reports.length || new Set([...linkedGroup.values()].map(b=>b.id)).size!==reports.length)linkedGroup.clear();
   }
  }
  for(const r of reports.filter(p=>!['Draf','Ditolak','Dibatalkan'].includes(p.status))){
   const shortfall=Math.max(0,cents(r.actualAmount??r.amount)-cents(r.advanceAmount??um.amount));
   if(shortfall&&isApproved(r)){
    const reference=r.settlementReference||r.bankReference;
    const matched=(history?.rows||[]).filter(b=>reference&&norm(b.reference)===norm(reference)&&financeProject(b.project)===g.id&&b.debit===shortfall);
    if(matched.length===1&&!usedRefunds.has(matched[0].id)){addSettlement('reimbursement',r,shortfall,!matched[0].dateIssue&&matched[0].date,matched[0].reference);usedRefunds.add(matched[0].id);}
    else warnings.push({id:r.id,reason:'Pelunasan kekurangan belum cocok dengan mutasi bank.'});
   }
   const expected=linkedGroup.get(r.id)?.credit??Math.max(0,cents(r.advanceAmount??um.amount)-cents(r.actualAmount??r.amount));if(!expected)continue;
   // Bank settlement is independent of review and never changes approval.
   if(r.workflowId&&r.workflowId===um.workflowId&&reports.length===1&&isPaid(um)){
    const cash=(history?.pkuReceipts||[]).filter(e=>e.requestId===r.workflowId&&e.workflowId===um.id&&e.amount===expected&&e.project===g.id);
    if(cash.length===1&&!usedRefunds.has(cash[0].source)){
     const receipt=cash[0];
     usedRefunds.add(receipt.source);
     addSettlement('refund',r,expected,receipt.date,receipt.reference);
     continue;
    }
   }
   if(r.id==='PJUM-2025-015B'&&r.auditSplit&&expected===1000000&&g.id==='SPM25'){
    addSettlement('refund',r,expected,'2025-11-19',r.bankReference||'GL_2025 · 123');
    continue;
   }
   if(expected===8500000&&reports.length===1&&revisionFor(um,r,financeProject)?.index===70){
    const matches=(history?.rows||[]).filter(b=>bankIdentity(b.id)==='2026:75'&&financeProject(b.project)==='PENABULU'&&
     b.date==='2026-06-25'&&!b.dateIssue&&b.credit===expected&&b.debit===0);
    const b=matches[0];
    if(matches.length===1&&!usedRefunds.has(b.id)&&!allocatedReturns.has(b.id)&&
      !(history.verifiedReturns||[]).some(x=>Number(x.index)===75&&x.umId&&x.umId!==um.id)){
     usedRefunds.add(b.id);addSettlement('refund',r,expected,b.date,b.reference);continue;
    }
   }
   const linked=linkedGroup.get(r.id);
   if(linked){
    addSettlement('refund',r,expected,linked.date,linked.reference);
    usedRefunds.add(linked.id);
    continue;
   }
   const allocation=matchedArchives.get(r.id);
   if(allocation?.payments){
    const b=history.rows.find(row=>row.id===allocation.refund);
    if(b&&!usedRefunds.has(b.id)&&!allocatedReturns.has(b.id)){
     addSettlement('refund',r,expected,b.date,b.reference);
     usedRefunds.add(b.id);
    }else warnings.push({id:r.id,reason:'Pengembalian sudah digunakan.'});
    continue;
   }
   if(r.sourceVerifiedReturn===true&&r.bankStatus==='Cocok'&&cents(r.bankAmount)>0&&cents(r.bankAmount)<=expected&&!usedRefunds.has('source:'+r.id)){
    const amount=cents(r.bankAmount);
    const row=!r.bankDate&&reports.length>1&&history?.rows&&amount===expected&&
     linkedReturn(r,history,list,g.id,amount);
    if(row&&!usedRefunds.has(row.id)&&!allocatedReturns.has(row.id)){
     addSettlement('refund',r,amount,row.date,row.reference);
     usedRefunds.add(row.id);
    }else addSettlement('refund',r,amount,r.bankDate,r.bankReference);
    usedRefunds.add('source:'+r.id);
    continue;
   }
   const prior=(history?.openingReturns||[]).filter(e=>e.requestId===um.id&&e.project===g.id);
   if(prior.length===1&&reports.length===1&&isApproved(r)&&isPaid(um)&&a-realized===expected){
    const e=prior[0],banks=history.rows.filter(b=>bankIdentity(b.id)===e.bankId),b=banks[0];
    if(e.openingId&&e.amount===expected&&e.debit==='1102 · Bank'&&e.credit==='117 · Uang muka kegiatan'&&
       banks.length===1&&b.credit===expected&&b.debit===0&&!b.dateIssue&&b.date===e.date&&b.reference===e.bankReference&&
       financeProject(b.project)===g.id&&!usedRefunds.has(b.id)&&!allocatedReturns.has(b.id)){
     addSettlement('refund',r,expected,b.date,b.reference);
     usedRefunds.add(b.id);
     continue;
    }
   }
   // A posted Bank → UM journal can substantiate a workflow refund only when
   // it explicitly names the document and its linked bank credit agrees.
   const opening=openingReportReturns.get(r.id);
   if(opening?.parent===um.id&&financeProject(r.project)===opening.project){
    const journals=(history?.workflowRefundJournals||[]).filter(j=>bankIdentity(j.bankId)===opening.bank&&
     financeProject(j.project)===opening.project&&j.amount===expected&&/^Setoran sisa UM 2025\b/i.test(j.stage));
    const rows=journals.length===1&&history.rows.filter(b=>bankIdentity(b.id)===opening.bank&&
     !b.dateIssue&&b.date===journals[0].date&&financeProject(b.project)===opening.project&&b.credit===expected&&!b.debit);
    if(rows&&rows.length===1&&!usedRefunds.has(rows[0].id)&&!allocatedReturns.has(rows[0].id)){
     addSettlement('refund',r,expected,rows[0].date,rows[0].reference);
     usedRefunds.add(rows[0].id);
     continue;
    }
   }
   if(r.workflowId&&um.workflowId===r.workflowId){
    const numbers=[r.documentNumber,um.documentNumber].map(norm).filter(n=>n.length>=10);
    const journals=(history?.workflowRefundJournals||[]).filter(j=>j.amount===expected&&
     financeProject(j.project)===g.id&&numbers.some(n=>norm(j.stage).includes(n)));
    const bank=journals.length===1&&history.rows.filter(b=>bankIdentity(b.id)===bankIdentity(journals[0].bankId)&&
     !b.dateIssue&&b.date===journals[0].date&&financeProject(b.project)===g.id&&b.credit===expected&&!b.debit);
    if(bank&&bank.length===1&&!usedRefunds.has(bank[0].id)&&!allocatedReturns.has(bank[0].id)){
     addSettlement('refund',r,expected,bank[0].date,bank[0].reference);
     usedRefunds.add(bank[0].id);
     continue;
    }
   }
   const links=(history?.verifiedReturns||[]).filter(l=>(l.pjumId===r.id||redirect.get(l.pjumId)===r.id)&&(l.umId===um.id||redirect.get(l.umId)===um.id)&&financeProject(l.project)===g.id);
   let validated=0;
   for(const link of links){
    const amount=cents(link.amount);
    const matches=history.rows.filter(b=>String(b.year)==='2026'&&b.id.split(':')[1]===String(link.index)&&norm(b.reference)===norm(link.reference)&&financeProject(b.project)===g.id&&b.credit>=amount);
    if(matches.length!==1||usedRefunds.has(matches[0].id)||validated+amount>expected)continue;
    const bank=matches[0],claimed=allocatedReturns.get(bank.id)||0;if(claimed+amount>bank.credit)continue;
    allocatedReturns.set(bank.id,claimed+amount);validated+=amount;
    addSettlement('refund',r,amount,!bank.dateIssue&&bank.date,bank.reference);
   }
   if(validated)continue;
   const reference=r.settlementReference||r.bankReference;
   const matched=(history?.rows||[]).filter(b=>reference&&norm(b.reference)===norm(reference)&&financeProject(b.project)===g.id&&b.credit===expected);
   if(matched.length===1&&!usedRefunds.has(matched[0].id)&&!allocatedReturns.has(matched[0].id)){addSettlement('refund',r,expected,!matched[0].dateIssue&&matched[0].date,matched[0].reference);usedRefunds.add(matched[0].id);}
   else if(!history&&r.bankStatus==='Cocok'&&cents(r.bankAmount)===expected&&!usedRefunds.has('archive:'+reference)){addSettlement('refund',r,expected,r.bankDate,reference);usedRefunds.add('archive:'+reference);}
   else warnings.push({id:r.id,reason:issues.get(r.id)||issues.get(um.id)||(issues.size?[...issues.values()][0]:'Pengembalian sisa UM belum cocok dengan mutasi bank.')});
  }
  const candidate=review.length===1&&review[0];
  const decision=candidate&&decisions.get(candidate.id);
  if(decision&&decision.project===g.id&&decision.um===um.id&&decision.report===candidate.id&&
     !candidate.workflowId&&!um.workflowId&&reports.length===1&&decision.amount===pending&&
     decision.advance===a&&decision.refund===refund&&pending+refund===a&&!reimbursement&&
     decision.previous===candidate.status&&decision.title===um.title){
   candidate.status='Disetujui';
   candidate.approvalDate=decision.at;
   candidate.directorApproval=decision;
   approved=[candidate];review=[];realized=pending;pending=0;
  }
  const auto=candidate&&!candidate.directorApproval&&matchedArchives.get(candidate.id);
  if(auto&&(auto.payments||isPaid(um))&&!reimbursement&&pending+refund===a&&
     !warnings.some(w=>w.id===candidate.id||w.id===um.id)){
   if(auto.payments)candidate.documentUrl=auto.reportUrl;
   for(const id of auto.emailCopies||[]){
    const copy=records.get(id);
    if(!copy||copy.parentUmId)continue;
    copy.archiveCopyOf=candidate.id;
    candidate.sourceEmailId ||= copy.sourceEmailId;
   }
   candidate.status='Disetujui';
   candidate.autoApproval={source:'archive_bank_match',...auto};
   approved=[candidate];review=[];realized=pending;pending=0;
  }
  const paid=isPaid(um)||!!candidate?.autoApproval?.payments;g.umPaid+=paid?a:0;g.pjumApproved+=realized;g.pjumUnderReview+=pending;g.pjumDraft+=draft;g.refundVerified+=refund;g.reimbursementVerified+=reimbursement;
  g.outstanding+=paid?Math.max(0,a-realized-refund):0;g.overrun+=paid?Math.max(0,realized-a-reimbursement):0;
  const reportingStatus=approved.some(r=>r.auditShare)?"Ditutup sesuai GL audit 2025":review.length?(review.every(r=>r.workflowStatus==='pjum_checked')?'Menunggu Persetujuan':'Dalam pemeriksaan'):reports.some(r=>r.status==='Perlu Revisi')?'Perlu revisi':reports.some(r=>r.status==='Draf')?'Draf PJUM':approved.some(r=>r.autoApproval)?'PJUM disetujui otomatis':approved.length?'PJUM disetujui':reports.length?'Status PJUM perlu diperiksa':'PJUM belum tercatat';
  const reported=realized+pending;
  const pairedReports=reports.map(r=>({id:r.id,...(r.auditShare?{auditShare:r.auditShare}:{}),number:r.documentNumber||r.pjumNumber||r.id,date:r.submittedAt||null,approvalDate:r.approvalDate||null,...(r.autoApproval?{autoApproval:r.autoApproval}:{}),status:r.status,workflowStatus:r.workflowStatus||null,amount:cents(r.actualAmount??r.amount),approved:isApproved(r),submitted:isApproved(r)||review.includes(r),url:r.workflowId?'/finance/advances?id='+r.workflowId:r.documentUrl||null}));
  g.requests.push({id:um.id,number:um.documentNumber||um.code||um.id,title:um.title,submitter:um.submitter,date:um.submittedAt||null,paymentDate:bankDay(um.paymentDate||(um.bankStatus==='Cocok'&&cents(um.bankAmount)===a?um.bankDate:null)),paymentReference:um.paymentReference||(um.bankStatus==='Cocok'&&cents(um.bankAmount)===a?um.bankReference:null)||null,reportingStatus,status:um.workflowStatus||um.status,amount:a,paid,approved:realized,underReview:pending,draft,reported,reports:pairedReports,refund,reimbursement,settlements,unaccounted:paid?Math.max(0,a-reported-refund):0,difference:paid&&pairedReports.some(r=>r.submitted)?a-reported:null,outstanding:paid?Math.max(0,a-realized-refund):0,url:um.workflowId?'/finance/advances?id='+um.workflowId:um.documentUrl||null,
   ...advanceDocuments(um,a)});
 }
 const linked=new Set(list.filter(r=>r.type==='UM').map(r=>r.id));
 for(const r of list.filter(r=>r.type==='PJUM'&&!r.archiveCopyOf&&!linked.has(r.parentUmId))){
  const reviewed=reviewedCorrespondence(r);
  if(reviewed)correspondence.push(reviewed);
  else warnings.push({id:r.id,reason:'PJUM belum memiliki UM asal yang cocok.'});
 }
 const seen=new Set();
 for(const row of history?.rows||[]){if(!row.id||seen.has(row.id))throw Error('Identitas mutasi bank ganda.');seen.add(row.id);if(!Number.isSafeInteger(row.credit)||!Number.isSafeInteger(row.debit)||row.credit<0||row.debit<0)throw Error('Nominal mutasi bank tidak valid.');const g=group(row.project);g.cashIn+=row.credit;g.cashOut+=row.debit;
  const share=glShares.get(row.id);
  if(share&&g.id!==share.project){
   g.cashOut-=share.amount;
   group(share.project).cashOut+=share.amount;
  }
 }
 const projects=[...groups.values()].map(g=>({...g,netCash:g.cashIn-g.cashOut})).sort((a,b)=>a.id.localeCompare(b.id));
 const keys=['umPaid','pjumApproved','pjumUnderReview','pjumDraft','refundVerified','reimbursementVerified','outstanding','overrun','cashIn','cashOut','netCash'];
 const totals=Object.fromEntries(keys.map(k=>[k,projects.reduce((n,p)=>n+p[k],0)]));
 const coverage=history?.coverage||[];
 for(const c of coverage){
  if(c.difference!==0){
   if(c===coverage.at(-1))throw Error('Rekonsiliasi mutasi bank periode terakhir belum cocok: '+c.year);
   warnings.push({id:String(c.year),reason:'Register bank historis memiliki selisih rekonsiliasi yang belum diselesaikan.',difference:c.difference});
  }
  const yearRows=(history?.rows||[]).filter(r=>String(r.year)===String(c.year));
  if(yearRows.reduce((n,r)=>n+r.credit,0)!==c.incoming||yearRows.reduce((n,r)=>n+r.debit,0)!==c.outgoing)throw Error('Jumlah arus kas berbeda dari register bank.');
  if(c.carryDifference)warnings.push({id:String(c.year),reason:'Saldo awal tahun berbeda dari saldo akhir tahun sebelumnya.'});
 }
 return {auditedAcer:glShares.has('2025:31'),records:list,projects,totals,warnings,correspondence,allocationIssues,cashAvailable:!!history,bankAsOf:history?.to||null,bankClosing:coverage.at(-1)?.ending??null,coverage};
}

export async function readIntegratedFinance(env,archive,{includeApprovalEvents=false,reconcileAdvances=true,register,workflowRows}={}){
 if(!archive)archive=(await env.DB.prepare('SELECT * FROM finance_requests').all()).results;
 const setting=register===undefined?await env.DB.prepare("SELECT setting_value FROM finance_settings WHERE setting_key='finance_bank_history_v1'").first():null;
 const reconciliation=await env.DB.prepare("SELECT setting_value FROM finance_settings WHERE setting_key='finance_reconciliation_v1'").first();
 const sourceMetadata=await env.DB.prepare("SELECT setting_value FROM finance_settings WHERE setting_key='finance_archive_metadata_v1'").first();
 const history=await archiveView(register===undefined?(setting?JSON.parse(setting.setting_value):null):structuredClone(register));
 if(history){
  const notes=await env.DB.prepare("SELECT json_group_array(setting_value) AS allocations FROM finance_settings WHERE (setting_key GLOB 'journal_bank_note:*' AND (json_type(setting_value, '$.parts')='array' OR json_extract(setting_value,'$.text') LIKE 'Setoran PJUM gabungan | %')) OR (setting_key GLOB 'journal_bank_posting:*' AND json_extract(setting_value,'$.kind') IN ('opening-return','manual-bank','pku-cash-return','pku-refund'))").first();
  const bankNotes=JSON.parse(notes?.allocations||'[]').map(n=>JSON.parse(n));
  const receipts=bankNotes.filter(n=>['pku-cash-return','pku-refund'].includes(n?.kind)&&n.posted===true&&
   n.requestId&&n.workflowId&&n.pkuKey&&n.source&&n.reference==='PKU:'+n.pkuKey&&n.debit?.startsWith('1102.02 ')&&n.credit?.startsWith('117 '));
  if(receipts.length){
   const statement=await env.DB.prepare("SELECT setting_value FROM finance_settings WHERE setting_key=?").bind('pku_statement_v1').first();
   const bank=JSON.parse(statement?.setting_value||'{"rows":[]}').rows;
   history.pkuReceipts=receipts.filter(e=>bank.filter(b=>b.key===e.pkuKey&&b.source===e.source&&b.date===e.date&&
    !b.debit&&b.credit>0&&Math.round(b.credit*100)===e.amount&&b.project===e.project).length===1);
  }
  history.workflowRefundJournals=bankNotes.filter(n=>n?.kind==='manual-bank'&&n.posted===true&&bankIdentity(n.bankId)&&
   n.debit==='1102 · Bank'&&/^117(?:\s|$)/.test(n.credit)&&/^(?:Pengembalian sisa UM|Setoran sisa UM 2025)\b/i.test(n.stage));
  history.openingReturns=bankNotes.filter(n=>n?.kind==='opening-return'&&n.posted===true);
  history.groupNotes=bankNotes.filter(n=>!n?.parts&&n?.text?.startsWith('Setoran PJUM gabungan | '));
  history.allocations=bankNotes.filter(n=>Array.isArray(n?.parts)&&financeOwner({role:'admin',email:n.by}));
  const config=reconciliation?JSON.parse(reconciliation.setting_value):{};
  history.verifiedReturns=[...(config.umReturns||[]),...(config.reportedUmReturns||[])];
 }
 if(reconcileAdvances&&history?.rows?.length){
  const {reconcileAdvanceDisbursements}=await import('./advances.mjs');
  await reconcileAdvanceDisbursements(env,history);
 }
 const workflows=workflowRows??(await env.DB.prepare('SELECT * FROM yg_advance_requests ORDER BY seq').all()).results;
 const combined=mergeFinanceMetadata(archive,sourceMetadata?JSON.parse(sourceMetadata.setting_value):[]).filter(r=>!externalArchive(r));
 if(history)history.refundAliases=await refundAliases(combined,history.rows||[]);
 if(history?.allocations.length)history.reviewedLinks=await reviewedArchiveLinks(combined,financeProject);
 const events=includeApprovalEvents?(await env.DB.prepare("SELECT request_id, created_at FROM yg_advance_events WHERE action='report_approve' ORDER BY version").all()).results:[];
 const decisions=new Map();
 if(combined.length){
  const rows=await env.DB.prepare("SELECT json_group_array(setting_value) AS decisions FROM finance_settings WHERE setting_key GLOB 'archive_director_approval:*'").first();
  for(const raw of JSON.parse(rows?.decisions||'[]')){
   const d=JSON.parse(raw);
   if(d?.report&&d.actor&&d.at)decisions.set(d.report,d);
  }
 }
 const invoiceMail=new Map();
 if(combined.some(r=>r.type==='PJUM'&&/^MAIL-/.test(r.id)&&!r.parentUmId)){
  const verified=await env.DB.prepare("SELECT setting_value FROM finance_settings WHERE setting_key='finance_riena_documents_v1'").first();
  if(verified?.setting_value){
   const invoices=(await env.DB.prepare('SELECT id,number FROM yg_invoices').all()).results;
   for(const [mail,row] of Object.entries(JSON.parse(verified.setting_value))){
    const match=invoices.find(i=>row.targets?.length===1&&row.targets[0].id==='INVOICE:'+i.id&&row.targets[0].key==='INVOICE:'+i.number.toUpperCase());
    if(match)invoiceMail.set(mail,match);
   }
  }
 }
 const data=integrateFinance(combined,workflows,history,events,decisions,invoiceMail);
 if(data.auditedAcer){
  const evidence=await env.DB.prepare("SELECT setting_key,setting_value FROM finance_settings WHERE setting_key GLOB 'um_report_evidence:*'").all();
  attachEmailEvidence(data.projects,evidence.results);
  linkAcerComponent(data);
 }
 return {...data,asOf:new Date().toISOString()};
}
export async function financeIntegrationRoute(req,env,user){
 if(!financeDashboardAccess(user))return new Response('Akses ditolak',{status:403});
 if(req.method!=='GET')return new Response('Metode tidak didukung',{status:405,headers:{Allow:'GET'}});
 const data=await readIntegratedFinance(env);
 const evidence=await env.DB.prepare("SELECT setting_key,setting_value FROM finance_settings WHERE setting_key GLOB 'um_report_evidence:*'").all();
 attachEmailEvidence(data.projects,evidence.results);
 return Response.json(data,{headers:{'Cache-Control':'private, no-store'}});
}


// Advisory only. Never infer an approval date or reserve a bank row from an amount.
export function groupedRefundReview(project,r,rows){
 const reports=r.reports,items=r.settlements;
 if(reports.length<2||!r.id||!r.paid||r.draft||r.underReview||r.reimbursement||
    !reports.every(v=>v.id&&v.approved&&v.url&&Number.isSafeInteger(v.amount)&&v.amount>0)||
    new Set(reports.map(v=>v.id)).size!==reports.length)
  return 'Periksa pencairan, dokumen dan persetujuan setiap PJUM gabungan.';
 const ids=new Set(reports.map(v=>v.id));
 if(!items.length||items.some(v=>v.kind!=='refund'||!ids.has(v.reportId)||!Number.isSafeInteger(v.amount)||v.amount<=0)||
    new Set(items.map(v=>v.reportId)).size!==items.length||
    reports.reduce((n,v)=>n+v.amount,0)!==r.approved||
    items.reduce((n,v)=>n+v.amount,0)!==r.refund||r.approved+r.refund!==r.amount)
  return 'Periksa pembagian realisasi dan setoran per PJUM gabungan.';
 const candidates=rows.filter(b=>!b.dateIssue&&b.date&&b.debit===r.amount&&b.credit===0&&
  financeProject(b.project)===project.id&&(!r.paymentDate||b.date===r.paymentDate)&&
  (!r.paymentReference||b.reference===r.paymentReference));
 const missing=items.filter(v=>!v.date).map(v=>reports.find(x=>x.id===v.reportId).number);
 return 'UM '+r.number+' · '+reports.length+' PJUM. Total realisasi dan setoran sesuai UM. '+
  (candidates.length===1?'Kandidat debit '+candidates[0].id+'. ':'Periksa debit asal. ')+
  (missing.length?'Tanggal setoran belum terverifikasi untuk '+missing.join(', ')+'. ':'')+
  'Periksa alokasi per laporan sebelum membukukan satu pencairan.';
}


// Allocations inside combined withdrawals. Never create bank rows.
function attachAuditedShares(list,history){
 const shares=new Map();
 const file='1MOxrm9HXCgLdtGgxo7kdh9rjiTrUcZTY';
 for(const [project,bank,date,total,label,amount,proof,sheet] of [
  ['FCP','2025:88','2025-09-11',5561000000,'98 SPM/FCP',34300000,'1UkdybQIOpSxy4staoCDbG_DfyfNYYEyt','FCP 16–33'],
  ['YG','2025:31','2025-04-11',8810800000,'41 Kolibri',3108000,'14kxpQbJMdJYDKUQeif2dQz-nJGIhRfgX','BB Lem L133']
 ]){
  const b=history?.rows?.find(x=>x.id===bank);
  if(b?.glReference?.file!==file||b.glReference.label!==label||b.date!==date||b.debit!==total||b.credit!==0)continue;
  // Split the audited bank row even if the report is pending. Preserve the bank total.
  if(project==='YG'?b.project==='Kolibri':['SPM 2025','SPM25','SPM/FCP'].includes(b.project))
   shares.set(bank,{project,amount:amount*100});
  const matches=list.filter(x=>x.type==='PJUM'&&!x.archiveCopyOf&&x.documentUrl?.includes('/'+proof+'/'));
  if(matches.length!==1)continue;
  const r=matches[0],u=list.find(x=>x.id===r.parentUmId&&x.type==='UM');
  if(!u||u.workflowId||r.workflowId||!isPaid(u)||financeProject(u.project)!==project||financeProject(r.project)!==project||
     ['Ditolak','Dibatalkan','Draf','Perlu Revisi'].includes(u.status)||
     Number(u.advanceAmount??u.amount)!==amount||Number(r.actualAmount??r.amount)!==amount||
     (r.advanceAmount&&Number(r.advanceAmount)!==amount)||Number(r.balance||0)!==0||
     list.some(x=>x!==r&&x.type==='PJUM'&&!x.archiveCopyOf&&x.parentUmId===u.id)||
     !['Dilaporkan ke Riena','Dilaporkan via Drive','Dilaporkan','Disetujui','Selesai','Ditutup'].includes(r.status))continue;
  if(project==='FCP'?u.id!=='UM-2025-016B':![u.documentNumber,r.documentNumber,r.umNumber].some(n=>norm(n)==='01yggen0425')||
     !/acer/i.test(u.title+' '+r.title))continue;
  r.auditShare={bank,file,sheet:sheet+' · GL_2025 '+label+' · '+bank,amount:amount*100,project,previous:r.status};
  r.status='Selesai';
 }
 return shares;
}

// The original UM also covers Kolibri. Link the Drive component for reference only.
export function linkAcerComponent(data){
 if(!data.auditedAcer)return;
 const requests=data.projects.flatMap(p=>p.requests);
 const file='14kxpQbJMdJYDKUQeif2dQz-nJGIhRfgX';
 const matches=requests.filter(r=>r.emailEvidence?.driveReport?.fileId===file);
 if(matches.length!==1)return;
 const r=matches[0],doc=r.emailEvidence.driveReport;
 if(!r.paid||r.amount!==8810800000||r.emailEvidence.covered!==85000000||r.emailEvidence.remaining!==0||
    doc.project!=='YG'||doc.number!=='01/YG_Gen/04/25'||doc.amount!==3108000||!doc.id||!doc.url?.includes('/'+file+'/')||
    requests.some(u=>u.reports.some(x=>x.id===doc.id||x.url?.includes('/'+file+'/')||x.number===doc.number&&x.amount===310800000)))return;
 data.acerReference={id:doc.id,request:r.id,number:doc.number,url:doc.url,amount:310800000,
  auditShare:{project:'YG',bank:'2025:31',sheet:'BB Lem L133 · GL_2025 41 Kolibri',file:'1MOxrm9HXCgLdtGgxo7kdh9rjiTrUcZTY'}};
}


export function reviewedCorrespondence(r){
 const entry=reviewedMail.get(r.id);
 if(!entry||r.type!=='PJUM'||r.parentUmId||r.archiveCopyOf)return null;
 const exactLink=r.documentUrl==='https://mail.google.com/mail/u/0/#all/'+entry[0];
 if(r.sourceEmailId!==entry[0]&&(r.sourceEmailId||!exactLink))return null;
 if(isApproved(r))return null;
 return {id:r.id,note:entry[1],claim:r.id==='MAIL-1A25BBA2C98F977A'};
}

export function invoiceCorrespondence(r,verified){
 const mail=r.sourceEmailId||String(r.documentUrl||'').match(/^https:\/\/mail\.google\.com\/mail\/u\/0\/#all\/([a-f0-9]{16})$/)?.[1];
 if(!mail||!verified.has(mail)||r.id!=='MAIL-'+mail.toUpperCase()||r.type!=='PJUM'||r.workflowId||r.parentUmId||r.archiveCopyOf||isApproved(r)||r.bankReference)return null;
 const invoice=verified.get(mail);
 return {id:r.id,mail,target:'INVOICE:'+invoice.id,note:'Korespondensi invoice '+invoice.number,claim:false};
}
