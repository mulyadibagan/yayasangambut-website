import {financeOwner} from './finance-access.mjs';

// A receipt is supporting evidence only. Never promote it to a statement or change posting state.
export function receiptFor(e,notes){
 if(!e?.posted||!e.internalTransfer||!e.pdId||!e.pdNumber||!e.bankId||!e.pkuKey||!e.source||
    !e.debit?.startsWith('1102.02 ')||e.credit!=='1102 · Bank'||!/^\d{10,30}$/.test(e.reference)||
    e.reference!==e.bankReference||!e.pdId.endsWith('-'+e.amount/100))return;
 const links=new Set();
 for(const n of notes){
  if(n.bankId!==e.bankId||!n.by||!financeOwner({role:'admin',email:n.by})||typeof n.text!=='string')continue;
  const parts=n.text.split(' · ');
  if(parts[0]!=='Bukti transfer Mandiri'||parts[1]!==e.pdNumber||!parts.includes('Resi '+e.reference)||!parts.includes(e.source))continue;
  const url=parts.at(-1).match(/https:\/\/drive\.google\.com\/open\?id=[\w-]{12,150}$/)?.[0];
  if(url)links.add(url);
 }
 if(links.size===1)return [...links][0];
}
export async function receiptIndex(env,entries){
 const result=new Map();
 try{
  const read=async prefix=>(await env.DB.prepare("SELECT setting_value FROM finance_settings WHERE setting_key GLOB '"+prefix+":*'").all()).results.map(x=>JSON.parse(x.setting_value));
  const list=(entries||await read('journal_bank_posting')).filter(e=>e.internalTransfer&&e.posted&&e.pdId);
  if(!list.length)return result;
  const notes=await read('journal_bank_note');
  for(const e of list){
   if(list.some(x=>x!==e&&(x.pdId===e.pdId||x.bankId===e.bankId||x.pkuKey===e.pkuKey||x.source===e.source)))continue;
   const url=receiptFor(e,notes);
   if(url)result.set(e.source,{e,url});
  }
 }catch{return new Map()}
 return result;
}
