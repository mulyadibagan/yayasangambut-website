// Salary advances are already deducted in the general ledger. Only outstanding
// negative project positions are reclassified here; this never writes a journal.
 const cents = value => {if(!Number.isFinite(value))throw Error('Invalid cash position');return Math.round(value*100);};
 // A deficit inside a restricted fund can already be partly reflected in
 // the net project deficit. Cover the larger amount once, never their sum.
 const cover=p=>Math.max(0,-cents(p.balance),cents(p.fundAdvance??0));
export function availableCash(position, projects) {
 const unbookedAdvance=projects.reduce((sum,p)=>sum+cover(p),0);
 const bookedAdvance=projects.reduce((sum,p)=>sum+cents(p.bookedAdvance??0),0);
 const projectAdvance=unbookedAdvance+bookedAdvance;
 const projectAvailable=projects.reduce((sum,p)=>sum+cents(p.balance)+cover(p),0);
 const generalAvailable=cents(position.generalSaving)-unbookedAdvance;
 const savingAvailable=generalAvailable+cents(position.salaryReserve);
 const totalCash=savingAvailable+projectAvailable+cents(position.pendingStaffCash??0);
 return {projectAdvance:projectAdvance/100,projectAvailable:projectAvailable/100,generalAvailable:generalAvailable/100,savingAvailable:savingAvailable/100,totalCash:totalCash/100};
}

// Check the current snapshot independently of the archive fallback used on older pages.
export function directorStatus(bank,cash){
 const unavailable={difference:null,advances:[],review:[],valid:false};
 if(!bank||bank.allocationReady!==true||!bank.asOf||!bank.pekanbaruDate||
    !Array.isArray(bank.projects)||!bank.projects.length||
    ![bank.bankClosing,bank.pekanbaruBalance,bank.combinedBank,bank.generalSaving,
      bank.salaryReserve,bank.staffAdvance,cash.totalCash].every(Number.isFinite)||
    cents(bank.bankClosing)+cents(bank.pekanbaruBalance)!==cents(bank.combinedBank))return unavailable;
 const keys=new Set(),advances=[],review=[];
 for(const p of bank.projects){
  const key=String(p.key??'').trim().toUpperCase();
  if(!key||keys.has(key))return unavailable;
  keys.add(key);
  const amount=cover(p)+cents(p.bookedAdvance??0);
  const label=({APRIL:'APRIL Dayun',SPMCLS:'SPM-CLS',PENABULU:'Penabulu'})[key]||p.name||key;
  if(amount>0)advances.push({key,label,amount:amount/100});
  if(p.fundReview)review.push(label);
 }
 if(advances.reduce((n,p)=>n+cents(p.amount),0)!==cents(cash.projectAdvance))return unavailable;
 advances.sort((a,b)=>b.amount-a.amount);
 const refund=bank.refundPending?.amount;
 const waiting=Number.isFinite(refund)&&refund>0&&refund<=bank.pekanbaruBalance?cents(refund):0;
 return {valid:true,difference:(cents(bank.combinedBank)-cents(cash.totalCash)-waiting)/100,advances,review,...(waiting?{refundPending:waiting/100}:{})};
}
