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
  matches.set(r,{identified,report:a,label:(identified?'Cocok sementara':'Periksa pengirim')+' · Sisa UM · PJUM '+a.number+' · '+a.project+' · Belum dibukukan'});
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
export async function pendingPkuRefunds(env,rows,entries,bank,onMatch){
 if(!rows.some(r=>!r.source&&r.credit>0))return {amount:0,count:0};
 const reports=await refundReports(env);
 let amount=0,count=0;
 for(const [r,v] of candidatesForRefund(rows,reports,entries,bank)){
  if(!v.identified||!(/\b(SISA\s+UM|PENGEMBALIAN\s+UM|REFUND\s+UM|PJUM)\b/i.test(r.description)))continue;
  onMatch?.(v.report,r);
  amount+=Math.round(r.credit*100);
  count++;
 }
 return {amount:amount/100,count};
}

// Preview only. Money in rupiah. Draft remainders never enter the bank balance.
export async function projectRefunds(env,rows,entries,bank,requests,belongs){
 const pending=new Map(),draft=new Map();
 for(const a of requests){
  if(!belongs(a)||!a.paid_date||a.settlement_reference)continue;
  if(!['pjum_draft','pjum_returned'].includes(a.status)||!(a.total>a.actual&&a.actual>0))continue;
  if(JSON.parse(a.report||'null')?.total===a.actual)draft.set(a.id,a.total-a.actual);
 }
 const ids=new Set(requests.filter(belongs).map(a=>a.id));
 await pendingPkuRefunds(env,rows,entries,bank,(a,r)=>{
  if(!ids.has(a.id)||entries.some(e=>e.posted&&e.requestId===a.id&&e.credit?.startsWith('117 ')))return;
  pending.set(a.id,r.credit);
 });
 const sum=m=>[...m.values()].reduce((n,v)=>n+v,0);
 return {waiting:sum(pending),draft:sum(draft)};
}

export async function aprilPostedCash(env,history,pku,entries){
 const selected=entries.filter(e=>e.posted&&e.cashKey==='APRIL'&&!e.internalTransfer&&e.pkuKey&&e.source);
 if(!selected.length)return history;
 const rows=[...history.rows];
 const {results}=await env.DB.prepare("SELECT id,payload FROM yg_advance_requests WHERE json_extract(payload,'$.project_id')='APRIL'").all();
 const funds=new Map(results.map(a=>{
  const p=JSON.parse(a.payload);
  return [a.id,/jasa tim|APRIL-JASA-UM/i.test(p.activity+' '+(p.items||[]).map(x=>x.activity_code).join(' '))?'services':'activities'];
 }));
 for(const e of selected){
  if(rows.some(r=>r.id===e.source||r.pkuKey===e.pkuKey))continue;
  const row=pku.find(r=>r.key===e.pkuKey&&r.source===e.source&&r.date===e.date);
  if(!row||!Number.isSafeInteger(e.amount)||e.amount<=0)continue;
  const credit=e.debit?.startsWith('1102.02 ')&&e.credit?.startsWith('117 ');
  const debit=e.credit?.startsWith('1102.02 ')&&(e.claimId!=null||e.debit?.startsWith('117 '));
  if(!(credit||debit)||Math.round((credit?row.credit:row.debit)*100)!==e.amount)continue;
  const funding=e.claimId!=null?'activities':funds.get(e.requestId)||'pending';
  rows.push({id:e.source,project:'APRIL',pkuKey:e.pkuKey,date:e.date,funding,description:credit?'Pengembalian UM':e.stage,reference:'PKU:'+row.reference,credit:credit?e.amount:0,debit:debit?e.amount:0});
 }
 return {...history,rows};
}
