import {bankIdentity} from './finance-monthly-sources.mjs';

const reference=value=>String(value??'').trim().toLowerCase();
const physical=row=>bankIdentity(row.id)??row.id;

// A qualifying bank debit can settle only one full expense claim.
export function claimBankLinks(rows,claims,inScope){
 const candidates=new Map();
 const useCount=new Map();
 for(const claim of claims){
  const matches=new Map();
  const ref=reference(claim.payment_reference);
  const number=Number(claim.claim_number);
  const token=Number.isSafeInteger(number)&&number>0?new RegExp('\\bKPB[ /-]*0*'+number+'\\b','i'):null;
  for(const row of rows){
   if(ref.startsWith('pku:')!==!!row.pkuKey)continue;
   const id=physical(row);
   if(!id||row.credit||row.debit!==claim.amount*100||!inScope(row,claim))continue;
   if(claim.payment_date&&row.date!==claim.payment_date)continue;
   const matchesRef=!!ref&&ref!=='-'&&[row.id,id,row.reference].some(value=>reference(value)===ref);
   if(!matchesRef&&!token?.test(row.description??''))continue;
   matches.set(id,row);
  }
  candidates.set(claim,[...matches.values()]);
  for(const id of matches.keys())useCount.set(id,(useCount.get(id)??0)+1);
 }
 return new Map([...candidates].map(([claim,matches])=>{
  const row=matches.length===1&&useCount.get(physical(matches[0]))===1?matches[0]:null;
  return [claim,{row,ambiguous:matches.length>0&&!row}];
 }));
}

