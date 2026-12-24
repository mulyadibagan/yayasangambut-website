import {aprilCash,aprilFunding} from '../finance-ui/april-cash-policy.js';

// Amounts are integer sen. Keep bank rows immutable. Replay the subfund
// register in date order so later receipts release only the relevant advance.
export function dayunFunds(history){
 const rows=aprilCash(history?.rows??[]).rows;
 const seen=new Set(),days=new Map(),entries=[];
 const totals={activities:0,services:0};
 let pending=0,review=false;
 for(const r of rows){
  if(!r.id||seen.has(r.id)||r.dateIssue||!/^20\d\d-\d\d-\d\d$/.test(r.date)||
     ![r.credit,r.debit].every(n=>Number.isSafeInteger(n)&&n>=0)||r.credit&&r.debit){
   review=true;continue;
  }
  seen.add(r.id);
  const fund=aprilFunding(r),amount=r.credit-r.debit;
  if(fund==='pending'){pending+=amount;review=true;continue;}
  if(!days.has(r.date))days.set(r.date,{activities:0,services:0});
  days.get(r.date)[fund]+=amount;
 }
 for(const date of [...days.keys()].sort()){
  for(const fund of Object.keys(totals)){
   const before=Math.max(0,-totals[fund]);
   totals[fund]+=days.get(date)[fund];
   const delta=Math.max(0,-totals[fund])-before;
   if(!delta)continue;
   const name=fund==='activities'?'kegiatan':'jasa';
   const saving='Dana internal · Saving Umum YG',project='Dana internal · APRIL Dayun '+name;
   const source='JV-INT-APRIL-'+fund.toUpperCase()+'-'+date;
   entries.push({source,date,project:'APRIL',amount:Math.abs(delta),posted:true,internalAdvance:true,
    debit:delta>0?saving:project,credit:delta>0?project:saving,
    stage:(delta>0?'Talangan':'Pengembalian talangan')+' dana '+name+' APRIL Dayun · alokasi internal otomatis',
    reference:source,url:'/finance/projects/april/cash',advance:'Register dana APRIL Dayun'});
  }
 }
 const advance=Math.max(0,-totals.activities)+Math.max(0,-totals.services);
 return {...totals,pending,advance,entries,review};
}
