export const spmReassignmentKey='spmcls_saving_reassignment_2026';
export const spmReassignment=Object.freeze({
 from:'Riandra Hamdani',to:'Riena Rachmatillah',through:'2027-02-28',
 salaryMonths:2,monthlySalary:6500000,thr:6500000,reserve:19500000,
 amount:13337000,previousBalance:32837000
});

export const spmReassignmentCorrection=6500000;

export function spmReassignmentRows(record,sourceAsOf){
 if(!record||sourceAsOf.slice(0,4)!=='2026'||sourceAsOf<record.sourceAsOf)return [];
 const p=spmReassignment;
 const label='Pengalihan saving gaji Riandra ke Riena · SPM-CLS';
 const legs=[[p.from,-p.amount,record.date],[p.to,p.amount,record.date]];
 if(record.correction){
  legs.push([p.to,-spmReassignmentCorrection,record.correction.date],[p.from,spmReassignmentCorrection,record.correction.date]);
 }
 return legs.map(([staff,claimAmount,expenseDate],index)=>({
  savingId:spmReassignmentKey+':'+index,year:2026,expenseDate,postedInternal:true,
  project:index<2?label:'Koreksi saving gaji · Cadangan THR Riandra',staff,claimAmount,carryForward:0,paidAmount:0,usageAmount:0,status:'AVAILABLE',
  currency:'IDR',sourceDescription:label
 }));
}
