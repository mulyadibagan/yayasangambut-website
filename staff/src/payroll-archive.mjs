// Verified legacy collective withdrawals. Only the original approved request may use each journal.
const records=[
 ['6a0a98f5-aee0-48a6-8287-18c7e25cba8b','2026:129','2026-10-27','699034',34000000],
 ['ba06f134-bdc8-4492-a4d8-8b7483edf06a','2026:145','2026-11-30','699040',43000000]
];
export function archivedRequest(id){return records.some(r=>r[0]===id);}

export async function collectivePayroll(env){
 const installed=await env.DB.prepare("SELECT 1 AS installed FROM sqlite_master WHERE type='table' AND name='finance_settings'").first();
 if(!installed)return [];
 const {results}=await env.DB.prepare(`SELECT r.id,r.period,r.total,j.setting_value AS posting,
  (SELECT COUNT(*) FROM yg_payroll_payments p WHERE p.request_id=r.id) AS payments,
  (SELECT COUNT(*) FROM yg_payroll_requests a WHERE a.period=r.period AND a.status='approved' AND a.cancelled_at IS NULL) AS approvals
  FROM yg_payroll_requests r JOIN finance_settings j ON j.setting_key IN (?,?)
  WHERE r.id IN (?,?) AND r.status='approved' AND r.cancelled_at IS NULL`)
  .bind(...records.map(r=>'journal_bank_posting:'+r[1]),...records.map(r=>r[0])).all();
 if(!results.length)return [];
 const bank=await env.DB.prepare("SELECT json_extract(setting_value,'$.rows') AS rows FROM finance_settings WHERE setting_key='finance_bank_history_v1'").first();
 return matchCollective(results,JSON.parse(bank?.rows||'[]'));
}

export function matchCollective(results,bank){
 const links=[];
 for(const [id,bankId,date,check,amount] of records){
  const period=date.slice(0,7),source='JV-GAJI-ARSIP-'+bankId;
  const journals=results.filter(r=>r.id===id&&r.period===period&&r.total===amount&&r.approvals===1&&!r.payments)
   .map(r=>JSON.parse(r.posting)).filter(j=>j.bankId===bankId);
  const rows=bank.filter(r=>r.id===bankId||String(r.id).startsWith(bankId+':'));
  if(journals.length!==1||rows.length!==1)continue;
  const [j]=journals,[row]=rows;
  if(!j.posted||j.source!==source||j.kind!=='salary-archive'||j.date!==date||j.amount!==amount*100||
     j.debit!=='511 · Beban gaji'||j.credit!=='1102 · Bank'||row.date!==date||row.dateIssue||
     row.debit!==j.amount||row.credit!==0||!String(row.description+' '+row.reference).includes(check))continue;
  links.push({id,period,source,date,amount,check,bankId});
 }
 return links;
}
