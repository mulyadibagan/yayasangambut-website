// Salary advances are already deducted in the general ledger. Only outstanding
// negative project positions are reclassified here; this never writes a journal.
export function availableCash(position, projects) {
 const cents = value => {if(!Number.isFinite(value))throw Error('Invalid cash position');return Math.round(value*100);};
 // A deficit inside a restricted fund can already be partly reflected in
 // the net project deficit. Cover the larger amount once, never their sum.
 const cover=p=>Math.max(0,-cents(p.balance),cents(p.fundAdvance??0));
 const unbookedAdvance=projects.reduce((sum,p)=>sum+cover(p),0);
 const bookedAdvance=projects.reduce((sum,p)=>sum+cents(p.bookedAdvance??0),0);
 const projectAdvance=unbookedAdvance+bookedAdvance;
 const projectAvailable=projects.reduce((sum,p)=>sum+cents(p.balance)+cover(p),0);
 const generalAvailable=cents(position.generalSaving)-unbookedAdvance;
 const savingAvailable=generalAvailable+cents(position.salaryReserve);
 const totalCash=savingAvailable+projectAvailable+cents(position.pendingStaffCash??0);
 return {projectAdvance:projectAdvance/100,projectAvailable:projectAvailable/100,generalAvailable:generalAvailable/100,savingAvailable:savingAvailable/100,totalCash:totalCash/100};
}
