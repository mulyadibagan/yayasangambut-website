import {dayunFunds} from './fund-advance.mjs';
import {sheetReport} from './finance-sheet.mjs';
import {spmAdvanceOutstanding,spmAllocationId} from './finance-project-transfer.mjs';

function cents(value){
 const result=Math.round(value*100);
 if(!Number.isFinite(value)||!Number.isSafeInteger(result))throw Error('Invalid project amount');
 return result;
}

function kind(amount,description){
 if(amount<0)return 'Pengeluaran';
 if(/\b(?:p?jum|pum|um)\b|uang muka/i.test(description)&&/sisa|kembali|kelebihan|setor|refund/i.test(description))return 'Pengembalian UM';
 if(/refund|donasi|donat|bunga|reversal|koreksi|internal|pinjaman|pengembalian|setor kembali/i.test(description))return 'Kredit lain';
 if(/\b(?:grant|hibah|pencairan|termin|invoice|payment|gec|pembayaran)\b|global environment cent|aliansi kolibri|yayasan pena\s*bulu|penerimaan (?:dana|program)|riau andalan pulp|madame express/i.test(description))return 'Penerimaan proyek';
 return 'Kredit lain';
}

// Use the same register revision for the summary, allocated movements and evidence.
const spmManagementLimit=97500000;
// The verified May–August management entries are part of the historical baseline.
const spmManagementOpening=39000000;

function spmManagementBudget(closing){
 const current=(closing.transfers??[]).find(move=>move.id===spmAllocationId&&move.from==='SPMCLS'&&move.to==='STAFF');
 const budget=cents(spmManagementLimit);
 const allocated=cents(spmManagementOpening)+cents(current?.value??0);
 return {budget,allocated,remaining:budget-allocated};
}

export function projectRegister({closing,rows=[]},index){
 const projects=new Map();
 for(const p of closing.projects){
  if(['STAFF','STAFF_PENDING','YG'].includes(p.key))continue;
  if(projects.has(p.key))throw Error('Duplicate project');
  const opening=cents(p.opening??0),incoming=cents(p.incoming),outgoing=cents(p.outgoing),balance=cents(p.balance);
  const closeout=cents(p.closeoutToYG??0);
  const outstanding=p.key==='SPMCLS'?cents(spmAdvanceOutstanding(closing)):null;
  let split={};
  if(p.key==='APRIL'){
   const {entries,...funds}=dayunFunds({rows});
   split={funds,fundHistory:entries.map(e=>({date:e.date,source:e.source,amount:e.amount,stage:e.stage}))};
  }
  // Legacy closeouts have a YG transfer but no closeoutToYG field.
  // Never infer closure from an empty register or treat the transfer as a second debit.
  const coreClosed=['CORE25','AK_CORE_2025'].includes(p.key) && balance===0 &&
   p.closed!==false && p.status!=='active' &&
   (closing.transfers??[]).some(t=>t.from===p.key && t.to==='YG' && t.value>0 &&
    cents(t.value)===opening+incoming-outgoing);
  projects.set(p.key,{...split,
   ...(typeof p.closed==='boolean'?{closed:p.closed}:{}),
   ...(['active','closed'].includes(p.status)?{status:p.status}:{}),
   ...(p.closedAt?{closedAt:p.closedAt}:{}),
   ...(coreClosed?{closed:true,status:"closed"}:{}),
   key:p.key,opening,incoming,outgoing,balance,closeout,
   internal:balance-opening-incoming+outgoing+closeout,rows:[],
   ...(outstanding===null?{}:{fundingPosition:{outstanding,net:balance-outstanding},managementBudget:spmManagementBudget(closing)})});

 }
 const evidence=new Map();
 for(const row of rows){
  if(!row.evidence?.length)continue;
  const id=row.id.split(':').slice(0,2).join(':');
  const links=evidence.get(id)??new Map();
  for(const e of row.evidence)if(/^https:\/\/(drive|docs)\.google\.com\//.test(e.url))links.set(e.url,{label:e.label||'Bukti',url:e.url});
  evidence.set(id,links);
 }
 const seen=new Set();
 for(const row of sheetReport(closing).rows){
  const id=row.date.slice(0,4)+':'+row.index;
  if(seen.has(id))throw Error('Duplicate bank identity');
  seen.add(id);
  const amounts=new Map();
  for(const {key,amount} of row.parts)amounts.set(key,(amounts.get(key)||0)+amount);
  for(const [key,amount] of amounts){
   const project=projects.get(key);
   if(!project||!amount)continue;
   project.rows.push({id,date:row.date,description:row.description,amount,kind:kind(amount,row.description),
    links:index?index.links(id,key,row.date,amount):[...(evidence.get(id)?.values()??[])]});
  }
 }
 for(const p of projects.values()){
  const sum=sign=>p.rows.reduce((total,r)=>total+Math.max(0,sign*r.amount),0);
  p.matched=sum(1)===p.incoming&&sum(-1)===p.outgoing;
 }
 return {asOf:closing.asOf,projects:[...projects.values()]};
}
