import {aprilCash,aprilFunding,aprilCreditKind} from '../finance-ui/april-cash-policy.js';

export function reconcileApril(history,advances,claims,refunds,planned){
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
 const refs=new Set();
 for(const c of active){
  if(c.expense_reference){
   const key=c.applicant_email+'|'+c.expense_reference.trim().toLowerCase();
   if(refs.has(key))warnings.add('Referensi klaim berulang. Periksa KPB sebelum pembayaran.');
   if(refs.has(key))continue;
   refs.add(key);
  }
  const ref=(c.payment_reference||'').trim().toLowerCase();
  const matches=rows.filter(r=>r.debit===100*c.amount&&r.funding==='activities'&&
   ((ref&&[r.id,r.reference].some(v=>String(v||'').toLowerCase()===ref))||
    (c.claim_number&&new RegExp('\\bKPB[ /-]*0*'+Number(c.claim_number)+'\\b','i').test(r.description||''))));
  if(!matches.length&&rows.some(r=>r.funding==='activities'&&r.debit===100*c.amount&&!/\bUM\b/i.test(r.description||'')))warnings.add('Periksa debit senilai KPB tanpa referensi yang cocok.');
  if(c.status==='paid'||matches.length){
   paid+=c.amount;
   if(c.status!=='paid'||matches.length!==1)warnings.add('Cocokkan pembayaran KPB dengan referensi mutasi bank.');
  }else due+=c.amount;
 }
 const g=groups.activities;
 if(rows.some(r=>r.funding==='pending'))warnings.add('Ada mutasi yang belum dipilah menurut sumber dana.');
 if(um.filter(a=>!a.service).reduce((n,a)=>n+a.total,0)>g.out)warnings.add('Total UM kegiatan melebihi debit bank. Periksa pencairan.');
 if(um.some(a=>a.actual!=null&&a.total>a.actual&&['pjum_submitted','pjum_checked','closed','settlement'].includes(a.status)&&rows.some(r=>r.kind==='other'&&r.credit===(a.total-a.actual)*100)))warnings.add('Periksa pengembalian UM yang belum terhubung ke jurnal.');
 const estimate=!claims.length&&planned>0;
 const projected=warnings.size?null:g.balance-(estimate?planned:due);
 return {groups,rows:rows.reverse(),um,reported,active,due,paid,estimate,projected,warnings:[...warnings]};
}
