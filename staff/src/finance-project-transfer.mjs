import {financeOwner} from './finance-access.mjs';
import {fail} from './core.mjs';

const cents=n=>{if(!Number.isFinite(n)||!Number.isSafeInteger(Math.round(n*100)))fail(409,'Saldo tidak valid.');return Math.round(n*100);};
export const arcSalaryId='ARC3:5.1:2026-H2';
const staffNames=['Mulyadi','Riena Rachmatillah','Riandra Hamdani'];
function applySalary(c,t){
 const p=c.projects.find(x=>x.key==='ARC3');
 const bad=()=>fail(409,'Periksa saldo, alokasi staf dan riwayat ARC3.');
 if(!p||t.id!==arcSalaryId||t.from!=='ARC3'||t.to!=='STAFF'||t.date!=='2026-12-18'||
    !Array.isArray(t.items)||t.items.length!==3||t.value!==75750000||c.transfers.some(x=>x.id===t.id)||
    !Number.isInteger(t.cutoff)||t.cutoff<1||t.cutoff>c.entries.length||cents(c.difference)!==0)bad();
 const amount=cents(t.value);
 let available=cents(p.balance);
 for(const e of c.entries.slice(t.cutoff))for(const a of e.allocations)if(a.bucket===p.key)available-=cents(a.amount);
 if(available<amount)bad();
 let delta=0,total=0;
 for(const [i,item] of t.items.entries()){
  if(item.name!==staffNames[i]||!Number.isSafeInteger(item.amount)||item.amount<=0)bad();
  const rows=c.staff.filter(s=>s.name===item.name);
  if(rows.length!==1)bad();
  const r=rows[0],old=cents(r.cash),v=cents(item.amount);
  total+=v;
  r.claim=(cents(r.claim)+v)/100;
  r.position=(cents(r.position)+v)/100;
  r.net=r.position;r.cash=Math.max(0,r.position);
  r.newAdvance=Math.max(0,-r.position-(r.oldAdvance||0));
  delta+=cents(r.cash)-old;
 }
 if(total!==amount||delta<0||delta>amount)bad();
 addInternalOut(c,p,amount);
 p.balance=(cents(p.balance)-amount)/100;
 c.projectCash=(cents(c.projectCash)-amount)/100;
 c.staffCash=(cents(c.staffCash)+delta)/100;
 c.ygCash=(cents(c.ygCash)+amount-delta)/100;
 const move={...t,recovered:(amount-delta)/100};
 c.transfers.push(move);
 (c.liveTransfers??=[]).push(move);
}
export function planArcSalary(history,user,data){
 if(!financeOwner(user))fail(403,'Hanya Direktur dapat membukukan alokasi.');
 const next=structuredClone(history),c=next.closing;
 if(!Array.isArray(data.amounts)||data.amounts.length!==3||!c.asOf.startsWith('2026')||c.asOf<'2026-12-18'||
    c.entries.length!==c.transactionCount||c.transfers.some(t=>t.from==='ARC3'&&t.to==='STAFF'&&t.date>='2026-12-18'))
    fail(409,'Periksa periode dan alokasi sebelumnya.');
 applySalary(c,{id:arcSalaryId,from:'ARC3',to:'STAFF',date:'2026-12-18',createdAt:new Date().toISOString(),
  actor:user.email,value:75750000,cutoff:c.entries.length,reason:'Aramco III · 5.1 · Jul–Des 2026 · 12/YG-GEC/26',
  items:staffNames.map((name,i)=>({name,amount:data.amounts[i]}))});
 return next;
}
export const reserveId='YG:reserve:2026:four-months:riena';
function applyReserve(c,t){
 const failReserve=()=>fail(409,'Periksa cadangan staf dan saldo Saving Umum.');
 const rows=c.staff.filter(s=>s.name===staffNames[1]);
 if(t.from!=='YG'||t.to!=='STAFF'||t.items?.length!==1||t.items[0].name!==staffNames[1]||
    t.value!==28606500||t.items[0].amount!==t.value||rows.length!==1||c.transfers.some(x=>x.id===reserveId)||
    cents(c.difference)!==0||cents(c.ygCash)<cents(t.value))failReserve();
 const r=rows[0],old=cents(r.cash),value=cents(t.value);
 r.claim=(cents(r.claim)+value)/100;
 r.position=(cents(r.position)+value)/100;
 r.net=r.position;r.cash=Math.max(0,r.position);
 r.newAdvance=Math.max(0,-r.position-(r.oldAdvance||0));
 const delta=cents(r.cash)-old;
 if(delta<0||delta>value)failReserve();
 c.staffCash=(cents(c.staffCash)+delta)/100;
 c.ygCash=(cents(c.ygCash)-delta)/100;
 const move={...t,recovered:(value-delta)/100};
 c.transfers.push(move);
 (c.liveTransfers??=[]).push(move);
}
export function applyTransfer(c,t){
 if(t.id===reserveId)return applyReserve(c,t);
 if(t.id===arcSalaryId)return applySalary(c,t);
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
