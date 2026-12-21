// No postings or approvals here. All ledger amounts are in sen.
const norm=v=>String(v||'').trim().toUpperCase().replace(/^UM[ -]*/,'').replace(/\/20(\d\d)$/,'/$1');
const active=new Set(['submitted','checked','approved']);
const ref=v=>String(v||'').trim().toUpperCase().replace(/^(?:CK|JM)[ -]*/,'').replace(/^0+(?=\d+$)/,'');
const project=v=>v==='AK_CORE_2025'?'CORE25':v;
const validDate=d=>/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
function numbers(text){
 return new Set((String(text).toUpperCase().match(/[A-Z0-9_/-]+/g)||[]).map(norm).filter(n=>/^\d+\/[A-Z0-9_-]+\/\d\d\/\d\d$/.test(n)));
}
function byNumber(items){
 const index=new Map();
 for(const i of items){
  if(i.kind!=='UM'||!i.number||['cancelled','draft','returned'].includes(i.status))continue;
  const n=norm(i.number);
  index.set(n,index.has(n)?null:i);
 }
 return index;
}
function eligible(i,date){
 return i&&i.id&&i.project&&Number.isSafeInteger(i.amount)&&i.amount>0&&validDate(i.from)&&i.from<=date;
}
// Suggest a compound allocation only if all documents and the whole debit reconcile.
function claimsIn(text){
 return new Set([...String(text).matchAll(/\bKPB[ /-]*0*(\d+)\b/gi)].map(m=>Number(m[1])));
}
function paidClaims(items,row){
 const found=[];
 for(const number of claimsIn(row.description)){
  const list=items.filter(i=>i.kind==='KPB'&&Number(i.number)===number);
  if(list.length!==1||list[0].paid!==row.date||!list[0].project||!Number.isSafeInteger(list[0].amount)||list[0].amount<=0)return null;
  found.push(list[0]);
 }
 return found;
}
export function combinedAllocation(items,row){
 const ids=numbers(row.description);
 const claims=paidClaims(items,row);
 if(!claims||!ids.size||ids.size+claims.length<2||row.credit!==0||!validDate(row.date))return null;
 const index=byNumber(items),parts=new Map(),docs=[];
 for(const n of ids){
  const i=index.get(n);
  if(!eligible(i,row.date)||!active.has(i.status)||i.paid||i.reference)return null;
  const key=project(i.project);
  parts.set(key,(parts.get(key)||0)-i.amount);
  docs.push(i.number);
 }
 for(const i of claims){
  const key=project(i.project);
  parts.set(key,(parts.get(key)||0)-i.amount);
  docs.push('KPB '+i.number);
 }
 if(-[...parts.values()].reduce((a,b)=>a+b,0)*100!==row.debit)return null;
 return {docs,allocations:[...parts].map(([bucket,amount])=>({bucket,amount}))};
}
export function matchPayments(items,rows,today){
 const index=byNumber(items),candidates=[],blocked=new Set(),used=new Set();
 const legacy=new Map([['699038','02/YG-APRDYN/11/26'],['699039','03/YG_SAV/11/26']]);
 for(const i of items)if(i.reference)used.add(ref(i.reference));
 for(const row of rows){
  if(!validDate(row.date)||row.date>today||row.dateIssue||!Number.isInteger(row.index)||row.index<0||
   !Number.isSafeInteger(row.debit)||row.debit<=0||row.credit!==0)continue;
  const bankId=row.date.slice(0,4)+':'+row.index;
  const cheque=/(?:\bCK[ -]+|\bJM[ -]+|\bCA Cash Withdrawal\s+|\bSA\s+)(\d{6,})\b/i.exec(row.description)?.[1];
  const raw=String(row.reference||'').trim();
  const reference=(cheque&&/^(?:CK|JM)[ -]/i.test(row.description)?cheque.padStart(8,'0'):cheque)||(/^[A-Z0-9][A-Z0-9/-]{2,80}$/i.test(raw)?raw:'BANK-'+bankId.replace(':','-'));
  const ids=numbers(row.description);
  if(!ids.size&&row.date==='2026-11-25'&&legacy.has(ref(reference)))ids.add(legacy.get(ref(reference)));
  const groups=new Map();
  const claims=paidClaims(items,row)||[];
  for(const n of ids){
   const i=index.get(n);
   if(!eligible(i,row.date))continue;
   const key=project(i.project);
   if(!groups.has(key))groups.set(key,[]);
   groups.get(key).push(i);
  }
  const parts=row.parts||[];
  const balanced=parts.length&&parts.every(p=>p.key&&p.key!=='UNSPLIT'&&Number.isSafeInteger(p.amount)&&p.amount<0)&&
   parts.reduce((a,p)=>a-p.amount,0)===row.debit;
  for(const [key,group] of groups){
   const allocations=parts.filter(p=>p.key===key);
   const subtotal=group.reduce((a,v)=>a+v.amount*100,0);
   const withClaims=claims.filter(i=>project(i.project)===key).reduce((n,c)=>n+c.amount*100,subtotal);
   const split=parts.length>1||group.length>1||withClaims>subtotal;
   for(const i of group){
    if(!active.has(i.status)||i.paid||i.reference)continue;
    const paymentRef=split?reference+'-'+bankId.replace(':','-')+'-'+i.id:reference;
    if(!balanced||allocations.length!==1||![subtotal,withClaims].includes(-allocations[0].amount)||
       used.has(ref(reference))||used.has(ref(paymentRef))||paymentRef.length>160){
     blocked.add(i.id);continue;
    }
    candidates.push({id:i.id,bankId,bankReference:reference,reference:paymentRef,date:row.date,
     amount:i.amount,project:i.project,split,number:i.number});
   }
  }
 }
 const counts=new Map(),banks=new Map();
 for(const m of candidates){
  counts.set(m.id,(counts.get(m.id)||0)+1);
  const key=ref(m.bankReference);
  if(banks.has(key)&&banks.get(key)!==m.bankId)banks.set(key,null);
  else banks.set(key,m.bankId);
 }
 for(const m of candidates)if(counts.get(m.id)!==1||!banks.get(ref(m.bankReference)))blocked.add(m.id);
 return {matches:candidates.filter(m=>!blocked.has(m.id)),blocked};
}
