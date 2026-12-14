import {bankIdentity,pjumRecognition,pjumBankEntries} from './finance-monthly-sources.mjs';
import {financeProject} from './finance-integration.mjs';
import {splitRealizations} from './finance-document-dates.mjs';

const file=url=>/^https:\/\/(?:docs\.google\.com\/spreadsheets|drive\.google\.com\/file)\/d\/([\w-]{15,})(?:[/?#]|$)/.exec(url)?.[1];
const ref=v=>String(v??'').trim().toUpperCase();
const money=v=>Number.isSafeInteger(v)&&v>0;

// All related lines must pass as a unit. Document dates come from a signed-in
// director's bank note validated against the current debit, never from submission.
export function groupedPlan(projects,project,r,rows,existing,trigger){
 const parts=splitRealizations(r,r.reports);
 if(!parts||!r.id||!r.paid||r.draft||r.underReview||!money(r.amount)||
    r.amount!==r.approved+r.refund||r.settlements.length!==parts.length||
    new Set(r.settlements.map(s=>s.reportId)).size!==parts.length)return [];
 const requests=projects.flatMap(p=>p.requests.map(q=>({q,p})));
 const find=(date,amount,credit)=>{
  const candidates=rows.filter(b=>b.date===date&&financeProject(b.project)===project.id&&
   b.credit===(credit?amount:0)&&b.debit===(credit?0:amount));
  const b=candidates[0],key=bankIdentity(b?.id);
  if(candidates.length!==1||!key||b.dateIssue||!ref(b.reference)||ref(b.reference)==='-'||
     rows.filter(x=>bankIdentity(x.id)===key).length!==1)return;
  return {...b,id:key};
 };
 const b=find(r.paymentDate,r.amount,false);
 if(!b||r.paymentReference&&ref(r.paymentReference)!==ref(b.reference)||
    requests.some(({q,p})=>q!==r&&(q.id===r.id||p.id===project.id&&q.amount===r.amount&&q.paymentDate===b.date)))return [];
 const common={project:project.id,requestId:r.id,advance:r.number,url:r.url};
 const lines=[{...common,date:b.date,source:'JV-'+b.id.replace(':','-UM-'),stage:'Pencairan UM',
  debit:'117 · Uang muka kegiatan',credit:'1102 · Bank',amount:r.amount,bankReference:b.reference,bankId:b.id}];
 const banks=new Set([b.id]),files=new Set(),reports=new Set();
 for(const {report,date} of parts){
  const s=r.settlements.find(v=>v.reportId===report.id),doc=file(report.documentSource);
  if(!doc||files.has(doc)||report.workflowStatus||!s||s.kind!=='refund'||!money(s.amount)||!s.date||s.date<date)return [];
  const credit=find(s.date,s.amount,true);
  if(!credit||banks.has(credit.id)||s.reference&&ref(s.reference)!==ref(credit.reference)||
     !credit.evidence?.some(e=>file(e.url)===doc))return [];
  if(requests.some(({q,p})=>q!==r&&(q.reports.some(x=>x.id===report.id||file(x.url)===doc||file(x.documentSource)===doc)||
     p.id===project.id&&q.settlements?.some(x=>x.kind==='refund'&&x.amount===s.amount&&x.date===s.date))))return [];
  banks.add(credit.id);files.add(doc);reports.add(report.id);
  const sub={...r,amount:report.amount+s.amount,approved:report.amount,refund:s.amount,
   reports:[{...report,url:report.documentSource}],settlements:[{...s,reference:credit.reference}]};
  const realized=pjumRecognition(project,sub,date,{date:b.date,amount:sub.amount});
  const returned=pjumBankEntries(project,sub,new Map([[credit.id,credit]]),realized);
  if(realized.length!==1||returned.length!==1)return [];
  lines.push(...realized,...returned);
 }
 if(trigger===b.id||!banks.has(trigger)||new Set(lines.map(x=>x.source)).size!==lines.length)return [];
 if(existing.some(e=>e.requestId===r.id||banks.has(bankIdentity(e.bankId))||
    e.reports?.some(x=>reports.has(x.id)||files.has(file(x.url)))||
    lines.some(l=>l.source===e.source||l.date===e.date&&(l.amount===e.amount||
      !l.bankId&&e.amount===r.approved)&&(l.debit===e.debit||l.credit===e.credit))))return [];
 return lines.sort((a,b)=>a.date.localeCompare(b.date)||a.source.localeCompare(b.source));
}
