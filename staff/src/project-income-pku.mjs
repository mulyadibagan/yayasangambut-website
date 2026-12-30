import {pkuEntries,statementKey} from './pku-ledger.mjs';
import {jpikId} from './jpik-gci.mjs';
import {businessBank} from './business-bank.mjs';

export function linkedIncome(entries,rows){
 const seen=new Set(),out=[];
 for(const e of entries){
  if(!e.posted||e.internalTransfer||!e.pkuKey||!e.source||e.kind!=='jpik-termin-1'||
     e.project!==jpikId||e.cashKey!==jpikId||e.debit!==businessBank||!Number.isSafeInteger(e.amount)||e.amount<=0)continue;
  const linked=rows.filter(r=>r.key===e.pkuKey||r.source===e.source);
  const r=linked[0];
  if(linked.length!==1||r.key!==e.pkuKey||r.source!==e.source||r.date!==e.date||
     r.debit!==0||Math.round(r.credit*100)!==e.amount||seen.has(e.source)||seen.has(e.pkuKey))continue;
  seen.add(e.source);seen.add(e.pkuKey);
  out.push({id:e.source,year:e.date.slice(0,4),date:e.date,project:'JPIK',credit:e.amount,
    reference:e.reference,description:'JPIK GCI Riau · Termin I · Mandiri Pekanbaru'});
 }
 return out;
}

export async function businessIncome(env){
 const entries=await pkuEntries(env);
 if(!entries.some(e=>e.kind==='jpik-termin-1'))return [];
 const raw=await env.DB.prepare('SELECT setting_value FROM finance_settings WHERE setting_key=?').bind(statementKey).first();
 return linkedIncome(entries,JSON.parse(raw?.setting_value||'{}').rows);
}
