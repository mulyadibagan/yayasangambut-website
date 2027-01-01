// Read-only reconciliation. No posting, workflow transition or notification.
function candidatesForRefund(rows,reports,entries,bank){
 const norm=v=>String(v||'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
 const candidates=new Map(),counts=new Map();
 for(const r of rows){
  if(r.source||r.debit!==0||!(r.credit>0)||!r.key)continue;
  const ref=norm(r.reference),desc=' '+norm(r.description)+' ';
  if(ref.length>=6&&(rows.some(x=>x!==r&&norm(x.reference)===ref)||bank.some(x=>norm(x.reference)===ref)))continue;
  if(entries.some(e=>e.pkuKey===r.key||ref.length>=6&&[e.reference,e.bankReference].some(x=>norm(x)===ref||norm(x)==='PKU '+ref)))continue;
  const possible=reports.filter(a=>a.paid_date&&a.paid_date<=r.date&&a.actual>0&&a.total-a.actual===r.credit&&a.number&&a.project);
  if(possible.length!==1)continue;
  const a=possible[0];
  counts.set(a.id,(counts.get(a.id)||0)+1);
  const sender=norm(a.creator_name).split(' ')[0];
  const identified=desc.includes(' '+norm(a.number)+' ')||
   (sender.length>=4&&desc.includes(' '+sender+' ')&&/\b(SISA|PENGEMBALIAN|REFUND|PJUM|UM|DARI)\b/.test(desc));
  candidates.set(r,{a,identified});
 }
 const matches=new Map();
 for(const [r,{a,identified}] of candidates){
  if(counts.get(a.id)!==1)continue;
  matches.set(r,{identified,label:(identified?'Cocok sementara':'Periksa pengirim')+' · Sisa UM · PJUM '+a.number+' · '+a.project+' · Belum dibukukan'});
 }
 return matches;
}

export function matchPkuRefunds(...args){
 return new Map([...candidatesForRefund(...args)].map(([row,v])=>[row,v.label]));
}
export async function refundReports(env){
 const reports=(await env.DB.prepare(`SELECT id,creator_name,paid_date,total,actual,
  json_extract(report,'$.report_number') AS number,json_extract(payload,'$.project_id') AS project
  FROM yg_advance_requests a WHERE status IN ('pjum_submitted','pjum_checked','settlement')
  AND total>actual AND actual=json_extract(report,'$.total') AND COALESCE(settlement_reference,'')=''
  AND EXISTS(SELECT 1 FROM yg_advance_files f WHERE f.request_id=a.id AND f.purpose='settlement')`).all()).results;
 return reports;
}
export async function pendingPkuRefunds(env,rows,entries,bank){
 if(!rows.some(r=>!r.source&&r.credit>0))return {amount:0,count:0};
 const reports=await refundReports(env);
 let amount=0,count=0;
 for(const [r,v] of candidatesForRefund(rows,reports,entries,bank)){
  if(!v.identified||!(/\b(SISA\s+UM|PENGEMBALIAN\s+UM|REFUND\s+UM|PJUM)\b/i.test(r.description)))continue;
  amount+=Math.round(r.credit*100);
  count++;
 }
 return {amount:amount/100,count};
}
