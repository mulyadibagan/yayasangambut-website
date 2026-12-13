import {projectEvidence,parseRestoration} from './restoration.mjs';
import {fail,sha} from './core.mjs';
import {financeOwner} from './finance-access.mjs';
import {financeProject} from './finance-integration.mjs';
import {bankIdentity} from './finance-monthly-sources.mjs';
import {sheetReport} from './finance-sheet.mjs';
import {savedDonations} from './donation-ledger.mjs';

const bank='1102 · Bank';
const income=['4111 · Hibah / donasi tanpa pembatasan','4211 · Hibah / donasi dengan pembatasan','2131 · Pendapatan diterima di muka','4311 · Pendapatan bunga bank','Piutang usaha'];
const expense=['6101 · Biaya administrasi bank','6102 · Beban pajak bunga bank','6103 · Beban meterai','5201 · Beban kegiatan program','1141 · Beban dibayar di muka','2121 · Beban yang masih harus dibayar','Utang penggantian biaya','Utang PPh 21'];
const prefix='journal_bank_posting:';
const legacy='journal_staff_repayments_2026_18_25';
const register='finance_bank_history_v1';

export async function journalSheet(env,user,history,raw){
 const gifts=await savedDonations(env);
 const sheet=sheetReport(history.closing,gifts);
 const posted=new Map(),manual=[];
 const saved=await env.DB.prepare("SELECT setting_key,setting_value FROM finance_settings WHERE setting_key GLOB 'journal_bank_posting:*' OR setting_key GLOB 'journal_manual:*' OR setting_key=?").bind(legacy).all();
 for(const {setting_key:key,setting_value:value} of saved.results){
  const row=JSON.parse(value);
  if(key===legacy){for(const part of row.rows)posted.set(bankIdentity(part.id),row.number);}
  else if(key.startsWith(prefix))posted.set(key.slice(prefix.length),row.source||'JV-BANK-'+row.invoiceId);
  else manual.push(row);
 }
 const groups=new Map();
 const archive=(await env.DB.prepare('SELECT setting_value FROM finance_settings WHERE setting_key=?').bind('finance_restoration_v1').first())?.setting_value;
 for(const entry of projectEvidence(history,archive?parseRestoration(archive):null).rows){
  const id=bankIdentity(entry.id);
  if(!groups.has(id))groups.set(id,[]);
  groups.get(id).push(entry);
 }
 const owner=financeOwner(user);
 for(const row of sheet.rows){
  const id=row.date.slice(0,4)+':'+row.index;
  const matches=groups.get(id)||[],r=matches[0];
  if(posted.has(id)){row.journal={source:posted.get(id)};continue;}
  const amount=row.credit||row.debit;
  let reason='';
  if(matches.length!==1||row.parts.length!==1||row.parts[0].key==='UNSPLIT')reason='Periksa alokasi terpisah';
  else if(r.dateIssue||r.date!==row.date||r.debit!==row.debit||r.credit!==row.credit||!Number.isSafeInteger(amount)||amount<=0||!!row.credit===!!row.debit)reason='Periksa data bank';
  else if(manual.some(m=>m.date===row.date&&m.amount===amount&&(row.credit?m.debit:m.credit)===bank))reason='Periksa jurnal manual';
  else if(row.parts[0].key==='STAFF_PENDING'){
   if(row.credit)reason='Cocokkan donasi';
   else if(/\b(?:gaji|payroll|thr)\b/i.test(row.description))reason='Cocokkan daftar gaji';
   else reason='Periksa dokumen sumber';
  }
  else if(!row.donationId&&/\b(?:um|pjum|pum|gaji|payroll|thr|angsuran|invoice)\b/i.test(row.description))reason='Periksa dokumen sumber';
  if(reason||!owner){row.journal={reason:reason||'Belum dibukukan'};continue;}
  const project=row.donationId?'Gaji staf':financeProject(r.project);
  const accounts=row.donationId?income.slice(0,2):row.credit?income:expense;
  const evidence=(r.evidence||[]).filter(e=>/^https:\/\/(drive|docs)\.google\.com\//.test(e.url)).map(e=>({number:e.label||'Bukti bank',url:e.url}));
  if(row.donationId)evidence.push({number:'Kuitansi donasi',url:'/finance/donations/'+encodeURIComponent(row.donationId)+'/receipt'});
  row.journal={id,bankId:r.id,giftVersion:gifts.find(g=>g.id===row.donationId)?.version,project:row.parts[0].key==='YG'?'YG':project,accounts,evidence};
 }
 if(owner)sheet.revision=await sha(raw+(archive||"")+JSON.stringify(gifts.map(g=>[g.id,g.version])));
 return sheet;
}

export async function postSheet(env,user,history,raw,data){
 if(!financeOwner(user))fail(403,'Hanya Direktur dapat membukukan jurnal.');
 const sheet=await journalSheet(env,user,history,raw);
 const row=sheet.rows.find(r=>r.journal.id===data.id);
 if(!row||sheet.revision!==data.revision)fail(409,'Data berubah atau sudah dibukukan. Muat ulang Lembar Kas.');
 const j=row.journal,stage=typeof data.stage==='string'?data.stage.trim():'';
 if(!stage||stage.length>220||!j.accounts.includes(data.account)||data.confirm!==true)fail(400,'Periksa uraian, akun, dan konfirmasi.');
 const reports=[...j.evidence];
 if(data.proof){
  const url=URL.parse(data.proof);
  if(!url||url.protocol!=='https:'||url.username||url.password||url.href.length>1500)fail(400,'Gunakan tautan bukti HTTPS.');
  reports.push({number:'Bukti transaksi',url:url.href});
 }
 if(!reports.length)fail(400,'Lengkapi tautan bukti sebelum membukukan.');
 const entry={kind:'sheet',bankId:j.bankId,source:'JV-KAS-'+j.id.replace(':','-'),date:row.date,project:j.project,stage,
  amount:row.credit||row.debit,bankReference:row.reference,reference:row.description,reports,
  debit:row.credit?bank:data.account,credit:row.credit?data.account:bank,posted:true,postedAt:new Date().toISOString(),postedBy:user.email};
 const giftGuard=row.donationId?"AND EXISTS(SELECT 1 FROM yg_donations WHERE id=? AND version=? AND json_extract(payload,'$.bankId')=?)":"";
 const giftArgs=row.donationId?[row.donationId,j.giftVersion,j.id]:[];
 const result=await env.DB.prepare(`INSERT INTO finance_settings(setting_key,setting_value)
 SELECT ?,? WHERE EXISTS(SELECT 1 FROM finance_settings WHERE setting_key=? AND setting_value=?)
 AND NOT EXISTS(SELECT 1 FROM finance_settings s,json_each(s.setting_value,'$.rows') r
 WHERE s.setting_key=? AND (json_extract(r.value,'$.id')=? OR json_extract(r.value,'$.id') GLOB ?))
 AND NOT EXISTS(SELECT 1 FROM finance_settings WHERE setting_key GLOB 'journal_manual:*'
 AND json_extract(setting_value,'$.date')=? AND json_extract(setting_value,'$.amount')=?
 AND json_extract(setting_value,?)='1102 · Bank')
 ${giftGuard}
 ON CONFLICT(setting_key) DO NOTHING`).bind(prefix+j.id,JSON.stringify(entry),register,raw,legacy,j.id,j.id+':*',entry.date,entry.amount,row.credit?'$.debit':'$.credit',...giftArgs).run();
 if(result.meta.changes!==1)fail(409,'Register berubah atau jurnal sudah ada. Muat ulang Lembar Kas.');
 return {source:entry.source};
}
