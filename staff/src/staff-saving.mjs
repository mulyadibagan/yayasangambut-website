import {estimateStaffThr} from '../finance-ui/payroll-thr.mjs';
import {canonicalStaffName} from './payroll-identity.mjs';

const next=period=>new Date(Date.UTC(Number(period.slice(0,4)),Number(period.slice(5)),1)).toISOString().slice(0,7);
const sen=n=>Math.round(n*100);

// Assign each payment to exactly one period. A bank-confirmed form consumes
// the corresponding archive payment before applying any unmatched remainder.
export function paidPeriods(archive,payments){
 const paid=new Map(),claimed=new Map();
 const add=(key,value)=>paid.set(key,(paid.get(key)||0)+value);
 for(const p of payments){
  for(const a of p.allocations){
   add(a.staff_id+'|'+p.period,a.amount);
   if(p.resolved_bank_id){
    const k=a.staff_id+'|'+p.paid_date;
    claimed.set(k,(claimed.get(k)||0)+a.amount);
   }
  }
 }
 for(const {id,date,period,amount} of archive){
  const k=id+'|'+date,covered=Math.min(claimed.get(k)||0,amount);
  claimed.set(k,(claimed.get(k)||0)-covered);
  add(id+'|'+period,amount-covered);
 }
 return paid;
}

export function staffSaving(report,assumptions,archive,month){
 if(report.issues?.length||report.salaryReserve==null)return null;
 const paid=paidPeriods(archive,report.payments);
 const rows=[],ids=new Set();
 let total=0,obligation=0,reserve=0;
 for(const s of report.staff){
  if(ids.has(s.id)||!Number.isFinite(s.position))return null;
  ids.add(s.id);
  const name=canonicalStaffName(s.name);
  const terms=assumptions[name]??assumptions[s.name]??{};
  const end=terms.end?.slice(0,7);
  const wage=s.active?s.monthlySalary:0;
  if(s.active&&(!Number.isSafeInteger(wage)||wage<=0))return null;
  const holiday=terms.holiday??(month<='2027-12'?'2027-03-10':'');
  const thr=s.active?estimateStaffThr({...terms,holiday,start:terms.start??(s.effectiveMonth?s.effectiveMonth+'-01':''),
    wage:Number(terms.wage||wage),paid:!!holiday&&terms.paid===holiday,full:!!holiday&&terms.fullThrHoliday===holiday}):{amount:0};
  // The first outstanding period at the migration cutover was December 2026.
  // Carry unpaid months forward even when the bank register advances.
  const first=[month<'2026-12'?month:'2026-12',s.effectiveMonth,terms.start?.slice(0,7)].filter(Boolean).sort().at(-1);
  const cost=p=>Math.max(0,wage-(paid.get(s.id+'|'+p)||0));
  let due=0;
  for(let p=first;wage&&p<=month&&(!end||p<=end);p=next(p))due+=cost(p);
  const free=sen(s.position)-sen(thr.amount)-sen(due);
  let remaining=free,through=free>=0&&wage&&first<=month?(end&&end<month?end:month):null;
  for(let p=next(month),i=0;through&&i<600&&(!end||p<=end);i++,p=next(p)){
   if(remaining<sen(cost(p)))break;
   remaining-=sen(cost(p));through=p;
  }
  total+=Math.max(0,sen(s.position));obligation+=due;reserve+=thr.amount;
  rows.push({id:s.id,name:s.name,wage,position:s.position,opening:s.opening,allocation:s.allocation,paid:s.paid,usage:s.usage,
   due,thr:thr.amount,review:!!thr.review,free:free/100,through,end});
 }
 if(total!==sen(report.salaryReserve))return null;
 return {month,rows,obligation,reserve,free:rows.reduce((n,r)=>n+sen(r.free),0)/100};
}
