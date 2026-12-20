export const spmReassignmentKey='spmcls_saving_reassignment_2026';
export const spmReassignment=Object.freeze({
 from:'Riandra Hamdani',to:'Riena Rachmatillah',through:'2027-02-28',
 salaryMonths:2,monthlySalary:6500000,thr:6500000,reserve:19500000,
 amount:13337000,previousBalance:32837000
});

export function spmReassignmentRows(record,sourceAsOf){
 if(!record||sourceAsOf.slice(0,4)!=='2026'||sourceAsOf<record.sourceAsOf)return [];
 const p=spmReassignment;
 const label='Pengalihan saving gaji Riandra ke Riena · SPM-CLS';
 return [[p.from,-p.amount],[p.to,p.amount]].map(([staff,claimAmount],index)=>({
  savingId:spmReassignmentKey+':'+index,year:2026,expenseDate:record.date,postedInternal:true,
  project:label,staff,claimAmount,carryForward:0,paidAmount:0,usageAmount:0,status:'AVAILABLE',
  currency:'IDR',sourceDescription:label
 }));
}
