// All bank amounts are integer cents. A bank row must be attributable to one advance only.
const ref=v=>String(v??'').trim().replace(/^(CK|JM)[ -]*/i,'').replace(/^0+(?=\d+$)/,'').toUpperCase();
const validDate=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const dateOf=d=>String(d??'').slice(0,10);
export function matchPjum(um,report,history,project,today,postedCredit=null){
 const rows=history?.rows||[];
 const date=um.paymentDate||um.bankDate, reference=ref(um.paymentReference||um.bankReference);
 const key=project(um.project),actual=report.actualAmount,advance=um.advanceAmount;
 if(!um.project||!report.project||!key||key==='Belum dialokasikan'||key!==project(report.project)||!um.id||!report.id||report.parentUmId!==um.id||
   !Number.isSafeInteger(advance)||!Number.isSafeInteger(actual)||actual<=0||actual>advance||
   !Number.isSafeInteger(advance*100)||report.advanceAmount!==advance||
   !validDate(date)||!validDate(dateOf(report.submittedAt))||dateOf(report.submittedAt)<date||dateOf(report.submittedAt)>today||
   !/[A-Z1-9]/.test(reference)||reference==='99101')return null;
 const valid=b=>b.id&&!b.dateIssue&&validDate(b.date)&&b.date<=today&&project(b.project)===key;
 const payments=rows.filter(b=>valid(b)&&b.date===date&&b.debit===advance*100&&b.credit===0&&
   [b.reference,/\b(?:CK|JM)[ -]+(\d+)/i.exec(b.description)?.[1]].some(v=>ref(v)===reference));
 if(payments.length!==1)return null;
 const payment=payments[0].id;
 if(rows.some(b=>b!==payments[0]&&b.id===payment))return null;
 if(actual===advance)return {payment,refund:null};
 const links=(history.verifiedReturns||[]).filter(l=>l.umId===um.id&&l.pjumId===report.id&&project(l.project)===key);
 if(links.length>1)return null;
 const link=links[0],amount=(advance-actual)*100;
 const credits=rows.filter(b=>valid(b)&&b.date>=date&&b.credit===amount&&b.debit===0&&
   (!postedCredit||b===postedCredit)&&
   (link?String(b.year)==='2026'&&String(link.index)===b.id.split(':')[1]&&link.amount*100===amount&&ref(link.reference)===ref(b.reference):
   postedCredit?b===postedCredit:
   report.bankStatus==='Cocok'&&report.bankAmount*100===amount&&report.bankDate===b.date&&
   /[A-Z1-9]/.test(ref(report.bankReference))&&ref(report.bankReference)===ref(b.reference)&&/sisa|kembali|refund|kelebihan/i.test(b.description)));
 if(credits.length!==1)return null;
 const refund=credits[0];
 if(rows.some(b=>b!==refund&&b.id===refund.id))return null;
 if((history.verifiedReturns||[]).some(l=>l!==link&&String(l.index)===refund.id.split(':')[1]))return null;
 return {payment,refund:refund.id};
}

export function cleanPjum(report,checks,actual){
 return checks?.complete===true&&checks.warnings===0&&checks.unresolved===0&&checks.rows.every(i=>!i.notes.length)&&
  Array.isArray(report?.items)&&report.items.length>0&&checks.matched===report.items.length&&
  report.total===actual&&report.items.every(i=>Number.isSafeInteger(i.subtotal)&&i.subtotal>=0)&&
  report.items.reduce((n,i)=>n+i.subtotal,0)===actual;
}

// Archive approvals are revalidated from the original documents on each reconciliation.
// Never turn a projection into a signature, journal posting, or change to an uploaded file.
export function archiveMatches(records,history,project,today,issues=[]){
 const matches=new Map();
 if(!history?.rows?.length)return matches;
 const claims=new Map();
 const claim=(id)=>claims.set(id,(claims.get(id)||0)+1);
 for(const um of records.filter(r=>r.type==='UM')){
  const reports=records.filter(r=>r.type==='PJUM'&&r.parentUmId===um.id);
  if(reports.length!==1)continue;
  const r=reports[0];
  const match=matchPjum(um,r,history,project,today);
  if(!match)continue;
  claim(match.payment);
  if(match.refund)claim(match.refund);
  if(records.some(other=>other!==um&&other.type==='UM'&&
    ref(other.paymentReference||other.bankReference)===ref(um.paymentReference||um.bankReference)&&
    (other.paymentDate||other.bankDate)===(um.paymentDate||um.bankDate)))continue;
  if(um.workflowId||r.workflowId||um.bankStatus!=='Cocok'||um.bankAmount!==um.advanceAmount||
   !['Menunggu Persetujuan','Dilaporkan ke Riena','Pemeriksaan Keuangan'].includes(r.status)||
   !(r.verifiedProjectSubmission===true||r.submissionVerified===true)||
   !/^https:\/\/(drive|docs)\.google\.com\//.test(r.documentUrl||'')||
   (r.balance!=null&&r.balance!==um.advanceAmount-r.actualAmount)||
   records.some(other=>other!==r&&other.type==='PJUM'&&other.documentUrl===r.documentUrl))continue;
  matches.set(r.id,match);
 }
 for(const [id,m] of matches)if(claims.get(m.payment)!==1||(m.refund&&claims.get(m.refund)!==1))matches.delete(id);
 allocatedMatches(records,history,project,today,matches,issues);
 return matches;
}

const physical=id=>String(id).split(':').slice(0,2).join(':');
const driveId=url=>/^https:\/\/(?:drive|docs)\.google\.com\/(?:file\/d\/|spreadsheets\/d\/|open\?id=)([\w-]{15,})(?:[/?&#]|$)/.exec(url)?.[1];
const number=v=>String(v||'').trim().toUpperCase();
export function parseAllocation(text,rows,project){
 if(text==='CABUT')return [];
 const totals=new Map(),seen=new Set(),parts=[];
 if(!rows.length||rows.some(b=>!validDate(b.date)||b.dateIssue||b.date!==rows[0].date||!ref(b.reference)||b.reference!==rows[0].reference||
  !Number.isSafeInteger(b.debit)||b.debit<=0||b.credit!==0||!b.project||project(b.project)==='Belum dialokasikan')||
  new Set(rows.map(b=>b.id)).size!==rows.length)return null;
 for(const b of rows)totals.set(project(b.project),(totals.get(project(b.project))||0)+b.debit);
 for(const line of text.split(/\r?\n/)){
  const [code,um,share,actual,date,url,refund,...extra]=line.split('|').map(x=>x.trim());
  const key=project(code),id=key+'|'+number(um);
  if(extra.length||!totals.has(key)||!um||seen.has(id)||![share,actual].every(x=>/^[1-9]\d*$/.test(x)&&Number.isSafeInteger(x*100))||
   !validDate(date)||date<rows[0].date||!driveId(url)||!/^(-|20\d\d:\d+)$/.test(refund))return null;
  totals.set(key,totals.get(key)-share*100);
  seen.add(id);
  parts.push({id,key,share:+share,actual:+actual,date,url,refund});
 }
 return [...totals.values()].every(v=>v===0)?parts:null;
}

export function allocationSignature(rows,parts,all){
 const refunds=new Set(parts.map(p=>p.refund));
 return bankNoteSignature([...rows,...all.filter(b=>refunds.has(physical(b.id)))]);
}

// Legacy UM rows store principal in amount. On a PJUM, amount may instead be expenses.
function rupiah(value){
 if(typeof value==='string'&&/^\d+(?:\.0+)?$/.test(value))value=Number(value);
 return Number.isSafeInteger(value)&&value>=0&&Number.isSafeInteger(value*100)?value:null;
}
const folder=url=>/^https:\/\/drive\.google\.com\/drive\/folders\/([\w-]{15,})(?:[/?#]|$)/.exec(url)?.[1];
// Reviewed archive identities only. A match never authorizes a payment or replaces bank checks.
const reviewedCopies=new Set(['dd89c121651fbb9f42258f24fae4aa7c2af3a738cca227297538068fc8095d76']);
export async function archiveCopyKey(mail,report,project){
 const identity=[String(mail.sourceEmailId).toLowerCase(),driveId(report.documentUrl),folder(report.archiveFolderUrl),number(report.documentNumber),project(report.project)];
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(identity)));
 return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
}
export async function reviewedArchiveLinks(records,project,keys=reviewedCopies){
 const links=new Map();
 const reports=records.filter(r=>r.type==='PJUM'&&r.parentUmId&&r.documentNumber&&driveId(r.documentUrl)&&folder(r.archiveFolderUrl));
 for(const mail of records){
  if(mail.type!=='PJUM'||mail.parentUmId||!mail.sourceEmailId||!mail.id||
     mail.id.toUpperCase()!=='MAIL-'+String(mail.sourceEmailId).toUpperCase()||!/^\s*re\s*:/i.test(mail.title))continue;
  const same=reports.filter(r=>driveId(r.documentUrl)===driveId(mail.documentUrl)&&folder(r.archiveFolderUrl)===folder(mail.archiveFolderUrl));
  if(same.length===1&&keys.has(await archiveCopyKey(mail,same[0],project)))links.set(mail.id,same[0].id);
 }
 return links;
}
// A reply attaching the same workbook is evidence only if it has no claim of its own.
function emailCopy(other,report,part,principal,project,history){

 const blank=v=>!String(v??'').trim()||String(v).trim()==='-';
 const compatible=(v,expected)=>v==null||v===''||rupiah(v)===0||rupiah(v)===expected;
 // An explicitly reviewed unassigned inbox row can have inferred labels and submission
 // metadata. It must still have no independent UM, settlement, approval or bank claim.
 const reviewed=!!report&&history.reviewedLinks?.get(other.id)===report.id;
 if(reviewed&&other.id&&other.sourceEmailId&&!other.parentUmId&&!other.workflowId&&
    !other.approvalDate&&!other.autoApproval&&!other.sourceVerifiedReturn&&
    blank(other.bankReference)&&blank(other.bankDate)&&!other.settlementReference&&other.bankStatus!=='Cocok'&&compatible(other.bankAmount,0)&&
    !['Disetujui','Selesai','Ditutup','Perlu Revisi','Ditolak','Dibatalkan'].includes(other.status)&&
    !(history.verifiedReturns||[]).some(l=>l.pjumId===other.id)&&
    [other.documentNumber,other.umNumber,other.pjumNumber].every(v=>blank(v)||number(v)===number(report.documentNumber))&&
    compatible(other.actualAmount,part.actual)&&compatible(other.advanceAmount,principal)&&
    (compatible(other.amount,part.actual)||rupiah(other.amount)===principal))return true;
 return !!report?.documentNumber&&driveId(report.documentUrl)===driveId(part.url)&&
  !!folder(report.archiveFolderUrl)&&folder(report.archiveFolderUrl)===folder(other.archiveFolderUrl)&&
  !!other.sourceEmailId&&/^\s*re\s*:/i.test(other.title)&&!other.workflowId&&!other.parentUmId&&
  [other.documentNumber,other.umNumber,other.pjumNumber,other.code].every(blank)&&
  (!other.project||project(other.project)===part.key)&&!other.approvalDate&&!other.autoApproval&&
  !other.submissionVerified&&!other.verifiedProjectSubmission&&!other.sourceVerifiedReturn&&
  !other.bankReference&&!other.settlementReference&&!other.bankDate&&other.bankStatus!=='Cocok'&&
  compatible(other.bankAmount,0)&&compatible(other.amount,part.actual)&&compatible(other.actualAmount,part.actual)&&
  compatible(other.advanceAmount,principal)&&compatible(other.balance,principal-part.actual)&&
  !['Disetujui','Selesai','Ditutup','Perlu Revisi','Ditolak','Dibatalkan'].includes(other.status)&&
  !(history.verifiedReturns||[]).some(l=>l.pjumId===other.id);
}
function allocatedMatches(records,h,project,today,matches,issues){
 const latest=new Map(),groups=new Map(),blocked=new Set(),reserved=new Set();
 for(const n of h.allocations||[]){
  const prev=latest.get(n.bankId);
  if(!prev||prev.at<n.at)latest.set(n.bankId,n);
  else if(prev.at===n.at)blocked.add(n.bankId);
 }
 const key=u=>project(u.project)+'|'+number(u.documentNumber||u.code);
 const ums=records.filter(u=>u.type==='UM');
 for(const [bank,n] of latest){
  if(n.text==='CABUT')continue;
  const rows=h.rows.filter(b=>physical(b.id)===bank);
  const parts=parseAllocation(n.text,rows,project);
  reserved.add(bank);
  if(!parts||JSON.stringify(parts)!==JSON.stringify(n.parts)||allocationSignature(rows,parts,h.rows)!==n.evidence)blocked.add(bank);
  for(const p of n.parts){
   reserved.add(p.refund);
   const list=groups.get(p.id)||[];
   list.push({...p,bank,paid:rows[0]?.date,by:n.by,at:n.at});
   groups.set(p.id,list);
  }
 }
 for(const [id,m] of matches)if(reserved.has(physical(m.payment))||reserved.has(physical(m.refund))||
  records.some(r=>r.id===id&&ums.some(u=>u.id===r.parentUmId&&groups.has(key(u)))))matches.delete(id);
 const candidates=[];
 for(const [id,list] of groups){
  const p=list[0],us=ums.filter(u=>key(u)===id),u=us[0];
  const reports=records.filter(r=>r.type==='PJUM'&&r.parentUmId===u?.id),r=reports[0];
  const total=list.reduce((s,x)=>s+x.share,0),delta=total-p.actual;
  const credits=h.rows.filter(b=>physical(b.id)===p.refund),b=credits[0];
  const links=(h.verifiedReturns||[]).filter(l=>l.umId===u?.id||l.pjumId===r?.id||p.refund==='2026:'+l.index);
  const principal=rupiah(u?.advanceAmount??u?.amount);
  const conflictingPrincipal=u?.amount!=null&&rupiah(u.amount)!==principal;
  const actual=rupiah(r?.actualAmount);
  const balance=rupiah(r?.balance);
  const reportPrincipal=r?.advanceAmount==null&&actual!=null&&balance!=null
   ? actual+balance : rupiah(r?.advanceAmount);
  const mismatch=conflictingPrincipal||total!==principal||total!==reportPrincipal;
  const conflict=list.some(x=>{
   const bank=h.rows.find(row=>physical(row.id)===x.bank);
   if(!bank)return true;
   const same=(date,reference)=>date===bank.date&&ref(reference)===ref(bank.reference);
   return h.rows.some(row=>row.debit&&physical(row.id)!==x.bank&&same(row.date,row.reference))||
    ums.some(other=>!listIncludes(other,x.bank)&&same(other.paymentDate||other.bankDate,other.paymentReference||other.bankReference));
  });
  function listIncludes(other,bank){return groups.get(key(other))?.some(x=>x.bank===bank);}
  const validRefund=delta===0?p.refund==='-'&&!links.length:
   delta>0&&credits.length===1&&b.credit===delta*100&&b.debit===0&&project(b.project)===p.key&&validDate(b.date)&&!b.dateIssue&&
   b.date<=today&&list.every(x=>x.paid<=b.date)&&ref(b.reference)&&links.length<=1&&
   links.every(l=>l.umId===u?.id&&l.pjumId===r?.id&&'2026:'+l.index===p.refund&&l.amount===delta&&ref(l.reference)===ref(b.reference))&&
   !records.some(other=>other!==r&&other.type==='PJUM'&&other.bankDate===b.date&&ref(other.bankReference)===ref(b.reference));
  const duplicates=records.filter(other=>other!==r&&other.type==='PJUM'&&driveId(other.documentUrl)===driveId(p.url));
  const duplicateClaim=duplicates.some(other=>!emailCopy(other,r,p,principal,project,h));
  if(conflict||us.length!==1||reports.length!==1||!u.id||!r.id||u.workflowId||r.workflowId||['Ditolak','Dibatalkan','Draf','Perlu Revisi'].includes(u.status)||
   !['Menunggu Persetujuan','Dilaporkan ke Riena','Pemeriksaan Keuangan'].includes(r.status)||project(r.project)!==p.key||
   mismatch||actual!==p.actual||p.date>today||!validRefund||
   (r.balance!=null&&balance!==delta)||!driveId(p.url)||r.submissionVerified===false||
   (validDate(dateOf(r.submittedAt))&&dateOf(r.submittedAt)<list.map(x=>x.paid).sort().at(-1))||
   duplicateClaim||
   [...groups.values()].some(xs=>xs!==list&&xs.some(x=>driveId(x.url)===driveId(p.url)||delta&&x.refund===p.refund))||
   list.some(x=>x.actual!==p.actual||x.date!==p.date||x.url!==p.url||x.refund!==p.refund)){
    const reason=conflict?'Referensi pencairan juga dipakai mutasi atau UM lain':
     us.length!==1?'Nomor UM tidak ditemukan atau ganda':
     reports.length!==1?'Pasangan laporan tidak ditemukan atau ganda':
     u.workflowId||r.workflowId?'Pengajuan aplikasi memerlukan pemeriksaan terpisah':
     conflictingPrincipal?'Dua nilai UM pada arsip berbeda':
     mismatch?'Pencairan Rp '+total+' · UM '+(principal??'tidak tersedia')+' · UM di PJUM '+(reportPrincipal??'tidak tersedia'):
     actual!==p.actual?'Realisasi berbeda dari arsip':
     !validRefund?'Periksa ID, proyek, nominal, tanggal dan pemakaian pengembalian':
     r.balance!=null&&balance!==delta?'Saldo arsip berbeda dari sisa UM':
     r.submissionVerified===false?'Pengiriman laporan belum terverifikasi':
     p.date>today||validDate(dateOf(r.submittedAt))&&dateOf(r.submittedAt)<list.map(x=>x.paid).sort().at(-1)?'Tanggal laporan atau pengajuan tidak sesuai':
     duplicateClaim?'Bukti juga tercatat pada PJUM lain. Periksa nomor, nilai dan tautan UM pada salinan email.':
     'Periksa status arsip dan konsistensi antarangsuran';
    for(const x of list){
     issues.push({bank:x.bank,reason:id+' · '+reason});
     blocked.add(x.bank);
    }
    continue;
  }
  candidates.push({r,list,b,emailCopies:duplicates.map(x=>x.id)});
 }
 // Reject the entire connected set if even one installment or sibling is unresolved.
 let count;
 do{
  count=blocked.size;
  for(const list of groups.values())if(list.some(x=>blocked.has(x.bank)))for(const x of list)blocked.add(x.bank);
 }while(count!==blocked.size);
 for(const bank of blocked)if(!issues.some(x=>x.bank===bank))
  issues.push({bank,reason:'Bukti mutasi berubah atau alokasi yang terkait belum lengkap.'});
 for(const {r,list,b,emailCopies} of candidates)if(!list.some(x=>blocked.has(x.bank)))
  matches.set(r.id,{emailCopies,payments:list,refund:b?.id||null,reportUrl:list[0].url,originalUrl:r.documentUrl});
}
export function bankNoteSignature(rows) {
  return JSON.stringify(rows.map(row => [row.id, row.date, row.reference, row.debit, row.credit, row.project, row.description]).sort((a,b) => a[0].localeCompare(b[0])));
}
