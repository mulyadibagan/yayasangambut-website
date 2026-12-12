import {isoDate} from '../scripts/finance-history-policy.mjs';

// Resolve only uniquely linked, balanced donations. Keep the original bank entry intact.
function resolveDonation(matches,date,credit,debit,parts){
 if(matches?.length!==1||debit!==0||credit<=0||!parts.length||
    !parts.every(p=>['STAFF_PENDING','STAFF','YG'].includes(p.key)&&p.amount>0)||
    parts.reduce((sum,p)=>sum+p.amount,0)!==credit)return null;
 const {id,payload}=matches[0];
 if(payload.date!==date||payload.amount*100!==credit||!Array.isArray(payload.allocations))return null;
 const sums=new Map();
 for(const a of payload.allocations){
  if(!['salary','general'].includes(a.kind)||!Number.isSafeInteger(a.amount)||a.amount<=0)return null;
  const key=a.kind==='general'?'YG':a.cluster==='APRIL'?'DONATION_APRIL':'STAFF';
  sums.set(key,(sums.get(key)||0)+a.amount*100);
 }
 if([...sums.values()].reduce((n,v)=>n+v,0)!==credit)return null;
 return {donationId:id,parts:Array.from(sums,([key,amount])=>({key,amount}))};
}

export function sheetReport(closing,donations=[]){
 const linked=new Map();
 for(const item of donations){
  const id=item.payload?.bankId;if(!id)continue;
  if(!linked.has(id))linked.set(id,[]);
  linked.get(id).push(item);
 }
 const rows=closing.entries.map(e=>{
  const date=isoDate(e.date,closing.asOf?.slice(0,4));
  const allocations=(e.bankAllocations||e.allocations||[]).filter(a=>a.amount!==0);
  const parts=allocations.map(a=>({key:a.bucket,amount:Math.round(a.amount*100)}));
  const debit=Math.round(e.debit*100),credit=Math.round(e.credit*100);
  const donation=resolveDonation(linked.get(date.slice(0,4)+':'+e.index),date,credit,debit,parts);
  const valid=parts.length&&parts.every(p=>Number.isSafeInteger(p.amount)&&Math.sign(p.amount)===Math.sign(credit-debit))&&parts.reduce((n,p)=>n+p.amount,0)===credit-debit;
  return {index:e.index,date,stamp:e.date,description:e.description,reference:e.reference,debit,credit,balance:Math.round(e.balance*100),...(donation??{parts:valid?parts:[{key:'UNSPLIT',amount:credit-debit}]})};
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
