import {claimBankLinks} from './finance-claim-bank-link.mjs';
import {aprilCash,aprilFunding,aprilCreditKind} from '../finance-ui/april-cash-policy.js';

export function reconcileApril(history,advances,claims,refunds,planned,postings=[]){
 const groups=Object.fromEntries(['activities','services','pending'].map(k=>[k,{donor:0,refund:0,other:0,out:0,balance:0}]));
 const seen=new Set(),warnings=new Set(),rows=[];
 for(const r of aprilCash(history.rows).rows){
  if(r.id&&seen.has(r.id)){warnings.add('ID mutasi berulang. Periksa register bank.');continue;}
  if(r.id)seen.add(r.id);
  const funding=aprilFunding(r),kind=aprilCreditKind(r,refunds),g=groups[funding];
  g[kind]+=(r.credit||r.debit)/100;
  g.balance+=(r.credit-r.debit)/100;
  rows.push({...r,kind,funding});
 }
 const um=advances.filter(a=>['disbursed','pjum_draft','pjum_submitted','pjum_checked','pjum_returned','settlement','closed'].includes(a.status));
 const submitted=um.filter(a=>['pjum_submitted','pjum_checked','settlement','closed'].includes(a.status)&&!a.service);
 const reported=submitted.reduce((n,a)=>n+(a.actual??0),0);
 const active=claims.filter(c=>['submitted','reviewed','approved','paid'].includes(c.status));
 let due=0,paid=0;
 const refs=new Set(),claimLines=[];
 // A single statement debit covers three projects. Only accept the posted
 // APRIL leg when all parts reconcile and the paid request is unique.
 const parts=postings.filter(p=>p.bankId==='2026:159');
 const debit=rows.filter(r=>/^2026:159(?::[0-9]+)?$/.test(r.id)&&r.funding==='activities');
 const leg=parts.find(p=>p.project==='APRIL');
 const verified=parts.length===3&&parts.every(p=>p.posted&&p.archiveBatch&&p.splitCount===3&&
  p.date==='2026-12-21'&&p.credit==='1102 · Bank'&&p.source==='JV-699042-'+p.project)&&
  [['APRIL',2733400000],['PENABULU',4530000000],['YG',1091320000]].every(([project,amount])=>
   parts.some(p=>p.project===project&&p.amount===amount))&&leg.debit==='5201 · Beban kegiatan program'&&
  leg.requestId==='check-699042-APRIL'&&debit.length===1&&!debit[0].dateIssue&&
  debit[0].date===leg.date&&!debit[0].credit&&debit[0].debit===leg.amount&&
  /cash withdrawal 699042/i.test(debit[0].description||'');
 const candidates=active.filter(c=>Number(c.claim_number)===2&&c.status==='paid'&&
  c.payment_date===leg?.date&&c.amount*100===leg?.amount);
 const linked=verified&&candidates.length===1&&Number(candidates[0].id)===3;
 const links=claimBankLinks(rows,active,r=>r.funding==='activities'&&!debit.includes(r));
 if(linked){
  const previous=links.get(candidates[0]);
  if(previous.row||previous.ambiguous)warnings.add('Periksa kemungkinan pembayaran ganda KPB 2.');
  else links.set(candidates[0],{row:debit[0],ambiguous:false});
 }
 if(debit.length&&!linked)warnings.add('Periksa alokasi cek 699042 dan jurnal KPB 2.');
 const settled=linked&&!links.get(candidates[0]).ambiguous&&links.get(candidates[0]).row===debit[0];
 for(const c of active){
  if(c.expense_reference){
   const key=c.applicant_email+'|'+c.expense_reference.trim().toLowerCase();
   if(refs.has(key))warnings.add('Referensi klaim berulang. Periksa KPB sebelum pembayaran.');
   if(refs.has(key))continue;
   refs.add(key);
  }
  const {row:match,ambiguous}=links.get(c);
  if(ambiguous)warnings.add('Satu debit cocok dengan lebih dari satu KPB atau satu KPB cocok dengan beberapa debit.');
  if(!match&&rows.some(r=>r.funding==='activities'&&r.debit===100*c.amount&&!/\bUM\b/i.test(r.description||'')))warnings.add('Periksa debit senilai KPB tanpa referensi yang cocok.');
  const paidOut=c.status==='paid'||!!match;
  claimLines.push({key:'kpb:'+c.id,kind:'KPB',number:'KPB '+(Number(c.claim_number)||'arsip'),activity:c.title||'Penggantian biaya',service:false,
   date:c.payment_date||match?.date||null,ref:c.payment_reference||null,status:c.status,cash:paidOut?c.amount:0,realized:paidOut?c.amount:null,due:paidOut?0:c.amount});
  if(c.status==='paid'||match){
   paid+=c.amount;
   if(c.status!=='paid'||!match)warnings.add('Cocokkan pembayaran KPB dengan referensi mutasi bank.');
  }else due+=c.amount;
 }
 const g=groups.activities;
 if(rows.some(r=>r.funding==='pending'))warnings.add('Ada mutasi yang belum dipilah menurut sumber dana.');
 if(um.filter(a=>!a.service).reduce((n,a)=>n+a.total,0)>g.out)warnings.add('Total UM kegiatan melebihi debit bank. Periksa pencairan.');
 if(um.some(a=>a.actual!=null&&a.total>a.actual&&['pjum_submitted','pjum_checked','closed','settlement'].includes(a.status)&&rows.some(r=>r.kind==='other'&&r.credit===(a.total-a.actual)*100)))warnings.add('Periksa pengembalian UM yang belum terhubung ke jurnal.');
 const estimate=!claims.length&&planned>0;
 const projected=warnings.size?null:g.balance-(estimate?planned:due);
 return {claimLines,settled,groups,rows:rows.reverse(),um,reported,active,due,paid,estimate,projected,warnings:[...warnings]};
}
