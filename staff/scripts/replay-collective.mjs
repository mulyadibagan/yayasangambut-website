// Adapt the private build copy only. Its staff reconciler applies individual
// allocations after reading the bank leg, so that leg must start pending.
export async function replayCollective(updates,query){
 const copy=updates.map(u=>structuredClone(u));
 const seen=new Set();
 for(const u of copy){
  if(!u.allocations?.some(a=>a.bucket==='STAFF'))continue;
  const b=u.row;
  const bank='bank:'+u.asOf.slice(0,4)+':'+b.archiveIndex;
  const reject=()=>{throw Error('Collective payroll validation failed.');};
  if(u.allocations.length!==1||!Number.isSafeInteger(b.debit)||b.debit<=0||b.credit!==0||u.allocations[0].amount!==-b.debit)reject();
  const rows=(await query(`SELECT p.request_id,p.amount,p.paid_date,p.reference,p.allocations,r.period,r.total,r.items
    FROM yg_payroll_payments p JOIN yg_payroll_requests r ON p.request_id=r.id
    WHERE p.bank_entry_id=? AND r.status='approved' AND r.cancelled_at IS NULL
    AND (SELECT COUNT(*) FROM yg_payroll_payments x WHERE x.request_id=r.id)=1`,[bank]))[0].results;
  const [p]=rows;
  if(rows.length!==1||!p.request_id||seen.has(p.request_id)||p.amount!==b.debit||p.total!==b.debit||
     p.paid_date!==u.asOf||p.period!==u.asOf.slice(0,7)||!/^\d{6,8}$/.test(p.reference)||
     !b.description.endsWith('CA Cash Withdrawal '+p.reference)||(b.payrollRequestId&&b.payrollRequestId!==p.request_id))reject();
  const items=JSON.parse(p.items),allocations=JSON.parse(p.allocations);
  if(!items.length||items.length!==allocations.length||new Set(items.map(i=>i.staff_id)).size!==items.length||
     items.some(i=>!i.staff_id||!Number.isSafeInteger(i.net)||i.net<=0||!allocations.some(a=>a.staff_id===i.staff_id&&a.amount===i.net))||
     items.reduce((sum,i)=>sum+i.net,0)!==p.amount)reject();
  seen.add(p.request_id);
  b.payrollRequestId=p.request_id;
  u.allocations[0].bucket='STAFF_PENDING';
 }
 return copy;
}
