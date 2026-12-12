import {applyTransfer} from '../src/finance-project-transfer.mjs';
import {createHash} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

const fail=()=>{throw Error('Project closeout does not match reviewed balances.');};
const cents=x=>{if(!Number.isFinite(x)||!Number.isSafeInteger(Math.round(x*100)))fail();return Math.round(x*100);};
const date='2026-12-12';
const keys=['RESTO','MAEARTH'];
const reviewed='c4eba998513fb1e322fe3eaa6947afe8386a302b3b1f645a89a5a2b9816fa184';

export function closeProjects(input,digest=reviewed){
 const c=structuredClone(input);
 if(c.entries.length<156||c.transactionCount!==c.entries.length||c.asOf<date||cents(c.difference)!==0)fail();
 const moves=keys.map(key=>{
  const id='close:'+date+':'+key;
  const prior=c.transfers.filter(t=>t.id===id);
  const rows=c.projects.filter(p=>p.key===key);
  if(rows.length!==1||prior.length>1)fail();
  const p=rows[0];
  // Only release funds present at the approved register cutoff.
  let amount=cents(p.balance);
  for(const entry of c.entries.slice(156)){
   for(const a of entry.allocations)if(a.bucket===key)amount-=cents(a.amount);
  }
  if(prior.length){
   if(amount!==0||prior[0].from!==key||prior[0].to!=='YG')fail();
   amount=cents(prior[0].value);
  }
  return {id,key,p,amount,done:prior.length===1};
 });
 if(createHash('sha256').update(moves.map(m=>m.amount).join(',')).digest('hex')!==digest)fail();
 if(moves.every(m=>m.done))return c;
 if(moves.some(m=>m.done||m.amount<=0))fail();
 const before=cents(c.projectCash)+cents(c.ygCash);
 for(const {p,key,id,amount} of moves){
  const field=Object.keys(p).find(k=>/^(internal|netInternal|internalNet|internalTransfer|internalTransfers|transfer|transfers|netTransfer|transferNet|adjustment|adjustments|reclass|reclassification|realokasi)$/i.test(k)&&typeof p[k]==='number');
  if(field)p[field]=(cents(p[field])-amount)/100;
  p.balance=(cents(p.balance)-amount)/100;
  p.closeoutToYG=amount/100;
  c.projectCash=(cents(c.projectCash)-amount)/100;
  c.ygCash=(cents(c.ygCash)+amount)/100;
  c.transfers.push({id,date,from:key,to:'YG',value:amount/100,reason:'Donasi saldo akhir '+(key==='RESTO'?'Imbo Putui':'MA Earth')+' ke saving umum YG setelah tutup buku'});
 }
 if(cents(c.projectCash)+cents(c.ygCash)!==before)fail();
 return c;
}
export async function applyProjectClose(root,query){
 const path=resolve(root,'app/closing-august-2026.json');
 const result=closeProjects(JSON.parse(await readFile(path,'utf8')));
 const prior=await query("SELECT json_extract(setting_value,'$.closing.liveTransfers') AS moves FROM finance_settings WHERE setting_key=?",['finance_bank_history_v1']);
 for(const t of JSON.parse(prior[0].results[0]?.moves||'[]'))applyTransfer(result,t);
 await writeFile(path,JSON.stringify(result,null,2)+'\n');
}
