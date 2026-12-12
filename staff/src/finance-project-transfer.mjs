import {financeOwner} from './finance-access.mjs';
import {fail} from './core.mjs';

const cents=n=>{if(!Number.isFinite(n)||!Number.isSafeInteger(Math.round(n*100)))fail(409,'Saldo tidak valid.');return Math.round(n*100);};
export function applyTransfer(c,t){
 const projects=c.projects.filter(p=>p.key===t.from);
 if(projects.length!==1||t.to!=='YG'||!t.id||c.transfers.some(x=>x.id===t.id)||!Number.isInteger(t.cutoff)||t.cutoff>c.entries.length||t.cutoff<1)fail(409,'Pemindahan tidak dapat diterapkan.');
 const p=projects[0],value=cents(t.value);
 let atCutoff=cents(p.balance);
 for(const e of c.entries.slice(t.cutoff))for(const a of e.allocations)if(a.bucket===p.key)atCutoff-=cents(a.amount);
 if(value<=0||value!==atCutoff)fail(409,'Saldo proyek berubah. Muat ulang sebelum melanjutkan.');
 addInternalOut(c,p,value);
 p.balance=(cents(p.balance)-value)/100;
 p.closeoutToYG=(cents(p.closeoutToYG??0)+value)/100;
 c.projectCash=(cents(c.projectCash)-value)/100;
 c.ygCash=(cents(c.ygCash)+value)/100;
 c.transfers.push(t);
 (c.liveTransfers??=[]).push(t);
}
export function planTransfer(history,user,data){
 if(!financeOwner(user))fail(403,'Hanya Direktur dapat memindahkan saldo.');
 const c=history.closing;
 const reason=typeof data.reason==='string'?data.reason.trim():'';
 if(!reason||reason.length>180||cents(c.difference)!==0||c.entries.length!==c.transactionCount)fail(400,'Periksa alasan dan rekonsiliasi.');
 const p=c.projects.find(row=>row.key===data.key);
 if(!p||['YG','STAFF','STAFF_PENDING'].includes(data.key)||data.amount!==p.balance||p.balance<=0)fail(409,'Periksa saldo proyek terbaru.');
 const next=structuredClone(history);
 const now=new Date();
 const t={id:crypto.randomUUID(),date:now.toLocaleDateString('sv-SE',{timeZone:'Asia/Jakarta'}),createdAt:now.toISOString(),actor:user.email,from:p.key,to:'YG',value:p.balance,reason,cutoff:c.transactionCount};
 applyTransfer(next.closing,t);
 return next;
}

// Keep the archive's positive "Alokasi internal keluar" column consistent.
// Older snapshots use different labels. Identify the column using existing
// project transfer totals, never an unrelated balance or bank counter.
export function addInternalOut(c,p,value){
 const keys=new Set(c.projects.flatMap(row=>Object.keys(row)));
 const explicit=[...keys].filter(k=>/^(internalOut|internalOutgoing|internalOutflow|transferOut|transfersOut|internalTransferOut|internalTransfersOut|allocationOut|allocatedOut|outgoingInternal|reclassOut)$/i.test(k));
 const matched=[...keys].filter(k=>!['balance','opening','incoming','outgoing','closeoutToYG'].includes(k)&&
  c.projects.filter(row=>{
   const out=c.transfers.filter(t=>t.from===row.key).reduce((sum,t)=>sum+Math.round(t.value*100),0);
   return out>0&&Number.isFinite(row[k])&&Math.round(row[k]*100)===out;
  }).length>=2);
 const fields=new Set([...explicit,...matched]);
 for(const k of fields)p[k]=(cents(p[k]??0)+value)/100;
 if(!fields.size&&typeof p.internal==='number')p.internal=(cents(p.internal)-value)/100;
}
