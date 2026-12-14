import {bankNoteSignature} from './pjum-match.mjs';
import {financeOwner} from './finance-access.mjs';
import {financeProject} from './finance-integration.mjs';

const prefix='Tanggal dokumen PJUM | ';
const physical=id=>id.split(':').slice(0,2).join(':');
const day=d=>/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;

// Only annotate the journal preview. Never change approval status, payment or posting eligibility.
export function applyDocumentDates(projects, rows, notes, today){
 for(const project of projects)for(const r of project.requests){
  if(r.reports.length<2)continue;
  r.dateCheck='Periksa status, tanggal pencairan, dan keseimbangan laporan.';
  if(!r.paid||!r.id||!day(r.paymentDate)||r.reports.length<2||r.underReview||r.draft||
     r.reports.some(x=>!x.approved||!x.id||x.workflowStatus||x.approvalDate)||
     r.approved+r.refund!==r.amount||r.reimbursement)continue;
  r.dateCheck='Periksa kesesuaian debit, proyek dan referensi bank.';
  const matches=rows.filter(b=>financeProject(b.project)===project.id&&b.date===r.paymentDate&&b.debit===r.amount);
  const b=matches[0];
  if(matches.length!==1||b.dateIssue||b.credit!==0||!b.id||!b.reference||
     (r.paymentReference&&r.paymentReference!==b.reference))continue;
  const bank=physical(b.id);
  if(rows.filter(x=>physical(x.id)===bank).length!==1)continue;
  const header=prefix+project.id+' | '+r.id;
  r.dateCheck='Periksa catatan direktur untuk '+bank+' dengan judul '+header;
  const list=(notes.get(bank)||[]).filter(n=>financeOwner({role:'admin',email:n.by})&&
    !n.parts&&n.text?.split(/\r\n?|\n/)[0]===header).sort((a,b)=>b.at.localeCompare(a.at));
  const n=list[0];
  if(!n||list[1]?.at===n.at||n.signature!==bankNoteSignature([b]))continue;
  r.dateCheck='Periksa jumlah laporan, ID, nilai, tanggal dan tautan unik pada catatan '+bank+'.';
  const lines=n.text.split(/\r\n?|\n/).slice(1);
  if(lines.length!==r.reports.length)continue;
  const dates=new Map(),files=new Set();
  for(const line of lines){
   const [id,amount,date,url,...extra]=line.split('|').map(v=>v.trim());
   const report=r.reports.find(x=>x.id===id);
   const file=/^https:\/\/(?:docs\.google\.com\/spreadsheets|drive\.google\.com\/file)\/d\/([\w-]{15,})(?:\/(?:edit|view))?$/.exec(url)?.[1];
   if(extra.length||!report||dates.has(id)||!file||files.has(file)||!day(date)||date<r.paymentDate||
      date>today||!/^[1-9]\d*$/.test(amount)||!Number.isSafeInteger(amount*100)||amount*100!==report.amount)break;
   dates.set(id,{documentDate:date,documentSource:url});
   files.add(file);
  }
  if(dates.size===r.reports.length){
   delete r.dateCheck;
   r.reports=r.reports.map(x=>({...x,...dates.get(x.id)}));
  }
 }
}

export function splitRealizations(request,reports){
 if(reports.length<2||reports.length!==request.reports.length||!request.paymentDate||
    !day(request.paymentDate)||request.approved>request.amount||request.reimbursement||
    new Set(reports.map(x=>x.id)).size!==reports.length||
    !reports.every(x=>x.id&&x.approved&&Number.isSafeInteger(x.amount)&&x.amount>0)||
    reports.reduce((n,x)=>n+x.amount,0)!==request.approved)return null;
 const lines=reports.map(report=>({report,date:report.approvalDate||report.documentDate}));
 return lines.every(x=>day(x.date)&&x.date>=request.paymentDate)?lines:null;
}
