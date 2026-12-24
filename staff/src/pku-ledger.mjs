import {businessBank} from './business-bank.mjs';
import {fail} from './core.mjs';
export const statementKey='pku_statement_v1';
export const mainBank='1102 · Bank';
export const refKey=x=>String(x||'').trim().toUpperCase();
const cents=v=>Math.round(v*100);
export function paymentRef(account,ref){
 const value=refKey(ref);
 if(!['','BTR','PKU'].includes(account||'')||value.startsWith('PKU:'))fail(400,'Pilih rekening dan isi referensi asli.');
 if(account!=='PKU')return ref;
 if(!/^[A-Z0-9][A-Z0-9/-]{5,99}$/.test(value))fail(400,'Isi referensi unik Pekanbaru sesuai mutasi (6–100 karakter).');
 return 'PKU:'+value;
}
export function appendRows(existing,incoming,today){
 const rows=[...existing],seen=new Map(rows.map(r=>[r.key,r]));
 const refs=new Set(rows.map(r=>refKey(r.reference)));
 for(const row of incoming){
  const ref=refKey(row.reference),old=seen.get(row.key);
  if(old){
   if(['date','time','credit','debit','balance'].some(k=>old[k]!==row[k])||ref!==refKey(old.reference)||old.description!==row.description)fail(409,'Data mutasi lama berbeda.');
   continue;
  }
  if(row.date>today||row.date<'2026-12-22'||row.debit<0||row.credit<0||row.balance<0)fail(400,'Periksa tanggal dan nilai mutasi Pekanbaru.');
  if(ref.length>=6&&refs.has(ref))fail(409,'Referensi mutasi sudah digunakan.');
  const last=rows.at(-1);
  if(last&&last.date+last.time>row.date+row.time)fail(409,'Urutan mutasi tidak sesuai.');
  if(cents(last?.balance||0)+cents(row.credit)-cents(row.debit)!==cents(row.balance))fail(409,'Saldo tidak berurutan pada '+row.postedAt+'. Mulai dari setoran pertama.');
  rows.push(row);seen.set(row.key,row);refs.add(ref);
 }
 return rows;
}
export function proposal(row,{entries,bank,payments,projects}){
 if(row.source||entries.some(e=>e.pkuKey===row.key))return null;
 const reference=refKey(row.reference),amount=cents(row.credit||row.debit),date=row.date;
 const basis={date,reference,amount,posted:true,pkuKey:row.key,project:'YG'};
 const donation=entries.filter(e=>e.businessAccount&&e.donationId&&e.date===date&&e.amount===amount&&row.credit&&refKey(e.reference)===reference);
 if(donation.length===1)return {link:donation[0].source,stage:'Tautkan donasi yang sudah dibukukan',project:'YG'};
 if(reference.length<6)return null;
 const same=bank.filter(b=>refKey(b.reference)===reference&&b.date===date);
 const matches=payments.filter(p=>p.ref==='PKU:'+reference&&p.date===date);
 if(entries.some(e=>e.pkuKey===row.key||refKey(e.reference)===reference||refKey(e.bankReference)===reference))return null;
 if(same.length===1&&!matches.length){
  const b=same[0],id=b.id.split(':').slice(0,2).join(':');
  if(b.dateIssue||b.glReference||b.project!=='YG'||b.debit!==cents(row.credit)||b.credit!==cents(row.debit)||
   bank.filter(x=>x.id.split(':').slice(0,2).join(':')===id).length!==1||entries.some(e=>e.bankId?.split(':').slice(0,2).join(':')===id))return null;
  return {...basis,stage:'Transfer internal '+(row.credit?'Bintaro → Pekanbaru':'Pekanbaru → Bintaro'),bankId:id,bankReference:b.reference,
   debit:row.credit?businessBank:mainBank,credit:row.credit?mainBank:businessBank,internalTransfer:true};
 }
 if(same.length||!row.debit||matches.length!==1)return null;
 const p=matches[0];
 if(!p.url||p.amount!==amount||!projects.has(p.project)||entries.some(e=>p.kind==='UM'?e.requestId===p.id&&e.stage==='Pencairan UM':e.claimId===p.id||e.url===p.url||e.stage==='KPB '+p.number))return null;
 const um=p.kind==='UM';
 return {...basis,stage:um?'Pencairan UM':'KPB '+p.number,project:p.project,credit:businessBank,
   debit:um?'117 · Uang muka kegiatan':'5201 · Beban kegiatan program',
   ...(um?{requestId:p.id,advance:p.number}:{claimId:p.id}),url:p.url,reports:[{number:p.kind+' '+p.number,url:p.proof||p.url}]};
}
// Keep projections consistent on replay. Reject conflicting identities instead
// of guessing which posting should win. Never merge solely by date or amount.
function distinctPostings(entries){
 const keys=new Map(),sources=new Map();
 return entries.filter(e=>{
  if(!e.posted||!e.pkuKey||!e.source)return true;
  const previous=keys.get(e.pkuKey)??sources.get(e.source);
  if(previous){
   const fields=['pkuKey','source','date','amount','cashKey','project','credit','debit',
    'internalTransfer','bankId','requestId','claimId','reference','donationId'];
   if(fields.some(k=>previous[k]!==e[k]))fail(409,'Tautan jurnal Pekanbaru bertentangan. Periksa mutasi.');
   return false;
  }
  keys.set(e.pkuKey,e);
  sources.set(e.source,e);
  return true;
 });
}
export function overlayProjects(register,entries){
 for(const e of distinctPostings(entries)){
  if(!e.pkuKey||e.internalTransfer||!e.posted)continue;
  const project=register.projects.find(p=>p.key===e.cashKey);
  if(!project||project.rows.some(r=>r.id===e.source))continue;
  project.rows.push({id:e.source,date:e.date,description:e.stage,amount:-e.amount,kind:'Pengeluaran',links:[{label:e.stage,url:e.url}]});
  project.outgoing+=e.amount;project.balance-=e.amount;
  if(project.fundingPosition)project.fundingPosition.net=project.balance-project.fundingPosition.outstanding;
  if(register.asOf<e.date)register.asOf=e.date;
 }
 return register;
}
export async function pkuEntries(env){
 const all=await env.DB.prepare("SELECT setting_value FROM finance_settings WHERE setting_key GLOB 'journal_bank_posting:*' AND json_extract(setting_value,'$.pkuKey') IS NOT NULL").all();
 return distinctPostings(all.results.map(r=>JSON.parse(r.setting_value)));
}
export function businessDelta(entries,key){
 return distinctPostings(entries).filter(e=>e.posted&&e.pkuKey&&(!key||e.cashKey===key)).reduce((sum,e)=>sum+(e.debit===businessBank?e.amount:-e.amount),0);
}

export function manualPairs(row,ctx){
 if(row.source||proposal(row,ctx)||refKey(row.reference).length<6)return [];
 const {bank,entries,payments}=ctx;
 if(bank.some(b=>b.date===row.date&&refKey(b.reference)===refKey(row.reference))||
   payments.some(p=>p.ref==='PKU:'+refKey(row.reference))||
   entries.some(e=>e.pkuKey===row.key||[e.reference,e.bankReference].some(x=>refKey(x)===refKey(row.reference))||
    row.credit&&e.donationId&&e.businessAccount&&e.date===row.date&&e.amount===cents(row.credit)))return [];
 return bank.flatMap(b=>{
  const ref=refKey(b.reference);
  if(b.date!==row.date||ref.length<6||b.project!=='YG'||b.debit!==cents(row.credit)||b.credit!==cents(row.debit))return [];
  const p=proposal({...row,reference:ref},ctx);
  return p?.internalTransfer?[{...p,reference:refKey(row.reference),manualPair:true,bankDescription:b.description}]:[];
 });
}
