// Scope before aggregation: a single cheque can fund several projects.
export function printLedger(entries,id,asOf,accountLedger,bankIdentity){
 const year=asOf.slice(0,4);
 const scoped=entries.filter(e=>e.project===id&&e.posted===true);
 if(scoped.some(e=>!/^20\d\d-\d\d-\d\d$/.test(e.date)))return null;
 const selected=scoped.filter(e=>e.date.startsWith(year)&&e.date<=asOf);
 const seen=new Set(),bank=new Map();
 for(const e of selected){
  if(!e.source||!e.debit||!e.credit||!Number.isSafeInteger(e.amount)||e.amount<=0)return null;
  const key=JSON.stringify([e.source,e.date,e.debit,e.credit,e.amount,e.bankId,e.pkuKey]);
  if(seen.has(key))return null;
  seen.add(key);
 }
 const accounts=[];
 for(const {name,debit,credit,lines} of accountLedger(selected)){
  accounts.push({name,debit,credit});
  if(!/^1102(?:\.\d+)?\b/.test(name))continue;
  for(const {entry:e,debit:dr,credit:cr} of lines){
   const ref=e.pkuKey?e.source:bankIdentity(e.bankId)||bankIdentity(e.source);
   if(!ref)return null;
   const row=bank.get(ref)??{id:ref,date:e.date,amount:0};
   if(row.date!==e.date||row.amount*(dr-cr)<0)return null;
   row.amount+=dr-cr;
   bank.set(ref,row);
  }
 }
 return {accounts,bank:[...bank.values()]};
}
