// Integer sen. Enrich an existing report only, never insert another activity or journal.
export function documentedParts(project,um,r,codes){
 if(project!=='SPMCLS'||!um.paid||!r.approved||um.amount!==r.amount||
    um.reports.filter(x=>x.submitted).length!==1)return null;
 if(um.id==='UM-2026-BANK-001'&&r.id==='PJUM-2026-EMAIL-021'&&r.amount===327000000&&codes.has('2.1.2'))
  return [{code:'2.1.2',amount:r.amount}];
 // PJUM workbook 1OEPbE_Dv_V6hogV9wHdX07tD18iZJAkt, UM allocation subtotals.
 if(um.number==='05/YG_SPMCLS/11/2026'&&r.number===um.number&&r.amount===8616000000&&
    codes.has('1.1.3')&&codes.has('2.1.1'))
  return [{code:'1.1.3',amount:7716000000},{code:'2.1.1',amount:900000000}];
 return null;
}

export function projectTieout(entries,id,asOf,d){
 const lines=entries.filter(e=>e.project===id&&e.posted===true&&e.date>=asOf.slice(0,4)+'-01-01'&&e.date<=asOf);
 if(!lines.length||lines.some(e=>!Number.isSafeInteger(e.amount)||!e.source||!e.debit||!e.credit))return null;
 const net=re=>lines.reduce((n,e)=>n+e.amount*(Number(re.test(e.debit))-Number(re.test(e.credit))),0);
 const advance=net(/^117\b/),prepaid=net(/^1141\b/),expense=net(/^5\d+\b/);
 const documents=d.unavailable||d.historical?null:d.reported-d.review+(d.kpb??0);
 // The donor progress report identifies these two direct payments as 2.1.3.
 // Display them as a subset of ledger expenses, never add to PJUM or cash.
 const audit=id==='SPMCLS'&&[
  ['JV-M-36ed9d20-e980-4f7a-b3e3-077d9dccfe1b',711500000],
  ['JV-M-2af1bdd6-cd43-4c35-ab74-1136d38a57c9',388500000]
 ].every(([source,amount])=>{
  const match=lines.filter(e=>e.source===source);
  return match.length===1&&match[0].amount===amount&&/^522\b/.test(match[0].debit)&&/^1102\b/.test(match[0].credit);
 });
 return {advance,prepaid,expense,documents,difference:documents===null?null:documents-expense,audit:audit?1100000000:null};
}

// The bank export may end before an approved non-cash PJUM is posted.
// Preserve the original bank cutoff, including in the printable statement.
export function projectPostingWindow(entries,id,bankDate,today){
 const through=today||new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Jakarta'});
 let asOf=bankDate;
 const selected=entries.filter(e=>{
  if(e.date<=bankDate)return true;
  const pjum=/^JV-PJUM-/.test(e.source)&&/^117\b/.test(e.credit)&&/^(5\d+|1141)\b/.test(e.debit);
  const annual=id==='SPMCLS'&&e.source==='JV-ANNUAL-HOSTING-2026-2026'&&
    e.date==='2026-12-31'&&!!e.annualParent&&/^1141\b/.test(e.credit)&&/^5201\b/.test(e.debit);
  if(e.project!==id||e.posted!==true||(!pjum&&!annual)||
     !/^\d{4}-\d{2}-\d{2}$/.test(e.date)||e.date.slice(0,4)!==bankDate.slice(0,4)||e.date>through)return false;
  if(e.date>asOf)asOf=e.date;
  return true;
 });
 return {selected,asOf};
}
