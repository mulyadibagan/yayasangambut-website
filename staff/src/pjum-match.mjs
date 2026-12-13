// All bank amounts are integer cents. A bank row must be attributable to one advance only.
const ref=v=>String(v??'').trim().replace(/^(CK|JM)[ -]*/i,'').replace(/^0+(?=\d+$)/,'').toUpperCase();
const validDate=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const dateOf=d=>String(d??'').slice(0,10);
export function matchPjum(um,report,history,project,today){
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
   (link?String(b.year)==='2026'&&String(link.index)===b.id.split(':')[1]&&link.amount*100===amount&&ref(link.reference)===ref(b.reference):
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
export function archiveMatches(records,history,project,today){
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
 return matches;
}
