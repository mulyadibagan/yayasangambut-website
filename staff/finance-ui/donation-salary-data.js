const current=(report,year)=>report&&Number(report.sourceAsOf?.slice(0,4))===year&&Array.isArray(report.staff)&&!report.issues?.length;
export function liveSalaryRows(rows,report,year,canonical=name=>name){
 if(!current(report,year))return rows;
 const out=rows.slice(),cents=n=>Math.round(Number(n||0)*100);
 for(const staff of report.staff){
  const name=canonical(staff.name),base=rows.filter(r=>canonical(r.staff)===name&&Number(r.year)===year);
  const delta={};
  for(const [key,value] of Object.entries({carryForward:staff.opening,claimAmount:staff.allocation,paidAmount:staff.paid,usageAmount:staff.usage}))delta[key]=(cents(value)-base.reduce((n,r)=>n+cents(r[key]),0))/100;
  for(const source of staff.sources||[]){
   if(source.cluster!=='APRIL'||source.amount<=0)continue;
   delta.claimAmount=(cents(delta.claimAmount)-cents(source.amount))/100;
   out.push({year,staff:name,project:source.program,projectGroup:'YG',savingId:source.id+':'+staff.id,expenseDate:source.date,monthKey:source.date.slice(0,7),carryForward:0,claimAmount:source.amount,paidAmount:0,usageAmount:0,amount:source.amount,balance:source.amount,currency:'IDR',status:'AVAILABLE',sourceType:'DONATION_CONFIRMED',sourceLabel:'Kwitansi donasi',sourceDescription:source.program,sourceFileName:'Kwitansi donasi',sourceFileId:'',sourceRow:'',location:'',sourceUrl:source.url,notes:''});
  }
  if(!Object.values(delta).some(Boolean))continue;
  out.push({year,staff:name,project:'Donasi',projectGroup:'YG',savingId:'live:'+staff.id,expenseDate:report.sourceAsOf,monthKey:report.sourceAsOf.slice(0,7),...delta,amount:delta.claimAmount,balance:delta.carryForward+delta.claimAmount-delta.paidAmount-delta.usageAmount,currency:'IDR',status:'AVAILABLE',sourceType:'DONATION_CONFIRMED',sourceLabel:'Donasi dan pembayaran tercatat',sourceDescription:'Donasi dan pembayaran tercatat',sourceFileName:'Laporan tersimpan',sourceFileId:'',sourceRow:'',location:'',sourceUrl:'/finance/donations',notes:'Penyesuaian dari laporan donasi dan pembayaran tersimpan.'});
 }
 return out;
}
export function liveSalaryPosition(position,report,year,bank){
 if(!current(report,year))return position;
 // Use the same project balances as reconciliation. Booked advances are already in generalSaving.
 const matched=bank&&bank.asOf===report.sourceAsOf&&bank.bankClosing===report.bankBalance&&
  bank.salaryReserve===report.salaryReserve&&bank.generalSaving===report.generalSaving&&Array.isArray(bank.projects);
 return {...position,...(matched?{salaryProjects:bank.projects}:{}),bank:report.bookBalance,generalSaving:report.generalSaving,salaryReserve:report.salaryReserve,ygAdvance:report.staff.reduce((n,s)=>n+Math.max(0,-s.position),0)};
}
