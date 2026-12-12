import {isoDate} from '../scripts/finance-history-policy.mjs';

export function sheetReport(closing){
 const rows=closing.entries.map(e=>{
  const date=isoDate(e.date,closing.asOf?.slice(0,4));
  const allocations=(e.bankAllocations||e.allocations||[]).filter(a=>a.amount!==0);
  const parts=allocations.map(a=>({key:a.bucket,amount:Math.round(a.amount*100)}));
  const debit=Math.round(e.debit*100),credit=Math.round(e.credit*100);
  const valid=parts.length&&parts.every(p=>Number.isSafeInteger(p.amount)&&Math.sign(p.amount)===Math.sign(credit-debit))&&parts.reduce((n,p)=>n+p.amount,0)===credit-debit;
  return {index:e.index,date,stamp:e.date,description:e.description,reference:e.reference,debit,credit,balance:Math.round(e.balance*100),parts:valid?parts:[{key:'UNSPLIT',amount:credit-debit}]};
 });
 const totals=new Map();
 for(const row of rows){
  for(const part of row.parts){
   const month=row.date.slice(0,7),id=month+'|'+part.key;
   if(!totals.has(id))totals.set(id,{month,key:part.key,debit:0,credit:0});
   const t=totals.get(id);
   if(part.amount>0)t.credit+=part.amount;else t.debit-=part.amount;
  }
 }
 return {rows,totals:[...totals.values()]};
}
