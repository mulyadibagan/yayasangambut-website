import {fail} from './core.mjs';
export const businessBank='1102.02 · Mandiri Tabungan Bisnis KCP Pekanbaru Nangka';
const historyKey='finance_bank_history_v1';
const normalize=v=>String(v||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
export function businessDonation(row,account,history,actor,rows=[]){
 const p=JSON.parse(row.payload||'null');
 if(!/^108[0-9]{6}9894$/.test(account))fail(400,'Periksa nomor Tabungan Bisnis Pekanbaru Nangka.');
 if(!p||p.bankId||p.businessAccount||!p.reference||!/^\d{10,30}$/.test(p.reference)||
    !Number.isSafeInteger(p.amount)||p.amount<=0||p.allocations?.length!==1||
    !['general','salary'].includes(p.allocations[0].kind)||p.allocations[0].amount!==p.amount)
  fail(409,'Pilih donasi kas umum atau saving gaji dengan bukti dan referensi Mandiri yang belum dibukukan.');
 if(!history?.rows||history.rows.some(r=>normalize(r.reference)===p.reference||
   r.date===p.date&&r.credit===p.amount*100))fail(409,'Periksa kemungkinan transaksi sama di rekening utama.');
 const salary=p.allocations[0].kind==='salary';
 if(salary){
  const matches=rows.filter(r=>normalize(r.reference)===p.reference);
  const r=matches[0];
  if(!p.allocations[0].staff||p.allocations[0].cluster||matches.length!==1||r.source||r.debit!==0||r.credit!==p.amount||r.date!==p.date)
   fail(409,'Periksa staf dan satu mutasi masuk Pekanbaru yang belum tertaut dengan referensi, tanggal dan nominal sama.');
 }
 const base='/finance/donations/'+row.id;
 return {source:'JV-DON-'+row.id,project:'YG',posted:true,postedBy:actor,postedAt:new Date().toISOString(),
  date:p.date,amount:p.amount*100,reference:p.reference,stage:salary?'Donasi saving gaji · '+p.allocations[0].staff:'Donasi kas umum YG · '+p.donor,
  businessAccount:account,donationId:row.id,debit:businessBank,credit:'4111 · Hibah / donasi tanpa pembatasan',
  reports:[{number:'Bukti transfer',url:base+'/proof'},{number:'Kuitansi donasi',url:base+'/receipt'}]};
}
export async function postBusiness(env,row,account,actor){
 const q=(sql,...args)=>env.DB.prepare(sql).bind(...args);
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(account))),b=>b.toString(16).padStart(2,'0')).join('');
 if(hash!=='e2067ce6bd433b1823f5ae0cec7347d8f1b9a8e0aad49debbd410d16710c0215')fail(400,'Nomor rekening berbeda dari buku Tabungan Bisnis YG.');
 const raw=(await q('SELECT setting_value FROM finance_settings WHERE setting_key=?',historyKey).first())?.setting_value;
 const statement=(await q('SELECT setting_value FROM finance_settings WHERE setting_key=?','pku_statement_v1').first())?.setting_value;
 const entry=businessDonation(row,account,JSON.parse(raw||'null'),actor,JSON.parse(statement||'{"rows":[]}').rows);
 const key='journal_manual:'+entry.reference;
 const result=await env.DB.batch([
  q(`INSERT INTO finance_settings(setting_key,setting_value) SELECT ?,?
   WHERE EXISTS(SELECT 1 FROM yg_donations WHERE id=? AND version=? AND payload=?)
   AND EXISTS(SELECT 1 FROM finance_settings WHERE setting_key=? AND setting_value=?)
   AND COALESCE((SELECT setting_value FROM finance_settings WHERE setting_key='pku_statement_v1'),'')=?
   AND NOT EXISTS(SELECT 1 FROM yg_close WHERE month=?)
   AND NOT EXISTS(SELECT 1 FROM finance_settings WHERE (setting_key GLOB 'journal_manual:*' OR setting_key GLOB 'journal_bank_posting:*')
    AND (json_extract(setting_value,'$.reference')=? OR json_extract(setting_value,'$.donationId')=?
     OR json_extract(setting_value,'$.businessAccount')<>?
     OR (json_extract(setting_value,'$.date')=? AND json_extract(setting_value,'$.amount')=? AND json_extract(setting_value,'$.credit') LIKE '4111%')))
   ON CONFLICT(setting_key) DO NOTHING`,key,JSON.stringify(entry),row.id,row.version,row.payload,historyKey,raw,statement||'',entry.date.slice(0,7),
   entry.reference,row.id,account,entry.date,entry.amount),
  q("UPDATE yg_donations SET payload=json_set(payload,'$.businessAccount',?),version=version+1,updated_at=CURRENT_TIMESTAMP WHERE changes()=1 AND id=? AND version=?",account,row.id,row.version),
  q("INSERT INTO yg_donation_events(id,donation_id,version,actor_email,payload) SELECT ?,id,version,?,payload FROM yg_donations WHERE changes()=1 AND id=?",crypto.randomUUID(),actor,row.id)
 ]);
 if(!result[0].meta.changes)fail(409,'Jurnal sudah ada atau data berubah. Periksa jurnal dan register.');
 return entry.source;
}
