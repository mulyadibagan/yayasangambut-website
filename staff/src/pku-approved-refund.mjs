import {businessBank} from './business-bank.mjs';
import {pjumDetail} from './advances.mjs';
import {pjumRecognition} from './finance-monthly-sources.mjs';
import {pendingPkuRefunds} from './pku-refunds.mjs';
import {financeProject} from './finance-integration.mjs';
import {today} from './payroll-data.mjs';

export async function refundPlans(env,rows,entries,bank,register,buckets){
 const matches=[],plans=new Map(),reasons=new Map();
 await pendingPkuRefunds(env,rows,entries,bank,(a,r)=>matches.push([a,r]));
 for(const [a,r] of matches){
  const row=await env.DB.prepare("SELECT * FROM yg_advance_requests WHERE id=? AND status IN ('pjum_submitted','pjum_checked','settlement')").bind(a.id).first();
  if(!row||row.settlement_reference||r.date>today())continue;
  const data=await pjumDetail(env,row);
  const project=financeProject(a.project),id=row.legacy_id||'UM-WORKFLOW-'+a.id;
  const requests=register.projects.filter(p=>p.id===project).flatMap(p=>p.requests).filter(u=>u.id===id);
  const u=requests[0],report=u?.reports?.[0];
  const hold=reason=>reasons.set(r,reason);
  // A bank receipt is independent of approval and program expense recognition.
  if(['pjum_submitted','pjum_checked'].includes(row.status)){
   const amount=Math.round(r.credit*100);
   const ids=new Set([id,a.id,'UM-WORKFLOW-'+a.id]);
   const paid=entries.filter(e=>e.posted&&e.project===project&&e.stage==='Pencairan UM'&&e.debit.startsWith('117 ')&&e.credit.startsWith('1102')&&
    (ids.has(e.requestId)||(!e.requestId&&e.advance===u?.number&&e.date===row.paid_date&&e.bankReference===row.payment_reference)));
   const files=data.files.filter(f=>f.purpose==='settlement');
   const proof=files.map(f=>data.drive?.files?.find(x=>x.file_id===f.id&&x.status==='archived'&&x.web_url));
   const submitted=data.events.findLast(e=>['report_submit','report_return','cancel','return'].includes(e.action));
   if(!buckets.has(project)||requests.length!==1||!u.paid||u.amount!==row.total*100||!row.payment_reference||row.paid_date>r.date){
    hold('Periksa register UM dan referensi pembayaran');continue;
   }
   if(!files.length||proof.some(p=>!p)){hold('Periksa arsip Drive bukti pengembalian');continue;}
   if(!submitted||submitted.action!=='report_submit'||data.report.items.reduce((n,i)=>n+i.subtotal,0)!==row.actual||row.total-row.actual!==r.credit||
     u.reports.some(v=>v.approved||v.id!=='PJUM-WORKFLOW-'+a.id||v.amount!==row.actual*100)){
    hold('Periksa rincian dan riwayat pengajuan PJUM');continue;
   }
   if(paid.length!==1||paid[0].amount!==u.amount||paid[0].date>r.date){hold('Periksa jurnal pencairan UM asal ('+paid.length+')');continue;}
   if(entries.some(e=>e.date===r.date&&e.amount===amount&&e.debit?.startsWith('1102')||
       ids.has(e.requestId)&&e.credit?.startsWith('117 '))){
     hold('Periksa kemungkinan jurnal pengembalian ganda');continue;
   }
   plans.set(r,{kind:'pku-cash-return',requestId:a.id,workflowId:id,version:row.version,project,advance:u.number,
    date:r.date,reference:'PKU:'+r.key,posted:true,pkuKey:r.key,amount,debit:businessBank,credit:'117 · Uang muka kegiatan',
    stage:'Pengembalian UM · '+a.number,url:report?.url||u.url,reports:proof.map(p=>({number:'Bukti pengembalian',url:p.web_url}))});
   continue;
  }
  if(!buckets.has(project)||requests.length!==1||!u.paid||u.amount!==row.total*100||u.approved!==row.actual*100||
     u.reports.length!==1||!report.approved||report.id!=='PJUM-WORKFLOW-'+a.id||report.number!==a.number||
     row.total-row.actual!==r.credit||!row.payment_reference||row.paid_date>r.date){hold('Periksa register dan persetujuan PJUM');continue;}
  const events=data.events.slice(data.events.findLastIndex(e=>e.action==='report_submit'));
  const checked=events.find(e=>e.action==='report_check'),approved=events.find(e=>e.action==='report_approve');
  if(events[0]?.action!=='report_submit'||!checked||!approved||checked.version>=approved.version||
    events.some(e=>['report_return','cancel','return','report'].includes(e.action))||
    !data.checks?.complete||data.checks.rows.some(c=>c.issues.length||c.manual?.status==='needs_fix'||c.comparisons.some(x=>x.field==='amount'&&x.status==='Berbeda'&&!c.resolved))||
    data.report.items.reduce((n,i)=>n+i.subtotal,0)!==row.actual){hold('Periksa bukti dan riwayat PJUM');continue;}
  const files=data.files.filter(f=>['pjum','settlement'].includes(f.purpose));
  const proof=f=>data.drive?.files?.find(x=>x.file_id===f.id&&x.status==='archived')?.web_url;
  if(!files.some(f=>f.purpose==='settlement')||!['pdf','xlsx'].every(ext=>files.some(f=>f.purpose==='pjum'&&f.filename.toLowerCase().endsWith('.'+ext)))||!files.every(proof)){
   hold('Arsip pengembalian, PDF atau Excel belum lengkap');continue;
  }
  const own=entries.filter(e=>e.requestId===id||e.requestId===a.id);
  const paid=own.filter(e=>e.posted&&e.stage==='Pencairan UM'&&e.project===project&&e.debit.startsWith('117 ')&&e.credit.startsWith('1102'));
  const date=new Date(Date.parse(approved.created_at)+7*3600000).toISOString().slice(0,10);
  const lines=pjumRecognition({id:project},u,date,paid[0]);
  if(paid.length!==1||lines.length!==1||paid[0].date>r.date||date>today()){hold('Periksa jurnal pencairan dan tanggal persetujuan');continue;}
  const line=lines[0],amount=Math.round(r.credit*100);
  if(own.some(e=>e.credit?.startsWith('117 '))||entries.some(e=>e.source===line.source||
    e.reports?.some(v=>v.id===report.id)||e.project===project&&e.credit?.startsWith('117 ')&&e.amount===line.amount||
    e.date===r.date&&e.amount===amount&&e.debit?.startsWith('1102'))){hold('Periksa kemungkinan jurnal ganda');continue;}
  const approval=await env.DB.prepare("SELECT id FROM yg_advance_events WHERE request_id=? AND version=? AND action='report_approve'").bind(row.id,approved.version).first();
  if(!approval)continue;
  plans.set(r,{kind:'pku-refund',requestId:a.id,workflowId:id,version:row.version,project,advance:u.number,
   date:r.date,reference:'PKU:'+r.key,posted:true,pkuKey:r.key,amount,debit:businessBank,credit:'117 · Uang muka kegiatan',
   stage:'Setoran kembali terverifikasi',url:report.url,reports:[report,...files.filter(f=>f.purpose==='settlement').map(f=>({number:'Bukti pengembalian',url:proof(f)}))],
   realization:{...line,approvalEvent:approval.id,approvedBy:approved.actor_email,reviewedRealization:true,relatedMovements:[paid[0].bankId].filter(Boolean)}});
 }
 return {plans,reasons};
}
