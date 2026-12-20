const cents=n=>{if(!Number.isFinite(n))throw Error('Invalid advance amount');return Math.round(n*100);};
// Recovered means an explicitly posted recovery, not revenue or a closing surplus.
export function advanceBreakdown(ledger,allocations=[],staffRecoveries={}){
 const projects=ledger.projects.map(p=>({kind:'Proyek',id:p.key,label:p.key,outstanding:Math.max(0,-cents(p.balance)),recovered:0,evidence:[]}));
 const staff=ledger.staff.map(s=>({kind:'Gaji',id:s.name,label:s.name,outstanding:Math.max(0,-cents(s.position)),recovered:0,evidence:[]}));
 const seen=new Set();
 for(const movement of ledger.projectAdvanceMovements||[]){
  if(seen.has(movement.id))throw Error('Duplicate project advance movement');seen.add(movement.id);
  const row=projects.find(p=>p.id===movement.project);
  const entry=ledger.entries.find(e=>e.index===movement.bankIndex);
  const allocation=entry?.allocations.filter(a=>a.bucket===movement.project)||[];
  const expected=Math.max(0,Math.max(0,-cents(movement.before))-Math.max(0,-cents(movement.after)));
  if(!row||!entry||entry.reference!==movement.reference||entry.date!==movement.date||allocation.length!==1||cents(movement.after)-cents(movement.before)!==cents(allocation[0].amount)||cents(movement.recovered)!==expected)throw Error('Project advance recovery does not match bank allocation');
  row.recovered+=expected;
  if(expected)row.evidence.push(`${movement.date} · ref ${movement.reference}: penerimaan proyek memulihkan talangan ${new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR'}).format(expected/100)} terlebih dahulu; hanya kelebihannya menjadi dana proyek tersedia.`);
 }
 for(const t of ledger.transfers){
  if(t.to!=='YG'||!/pemulih|memulih|pengembalian talangan/i.test(t.reason))continue;
  let row=projects.find(p=>p.id===t.from);
  if(t.from==='STAFF'){
   const matches=staff.filter(s=>new RegExp('\\b'+s.label.split(' ')[0]+'\\b','i').test(t.reason));
   if(matches.length!==1)throw Error('Advance recovery needs an explicit staff attribution');
   row=matches[0];
  }
  if(row){row.recovered+=cents(t.value);row.evidence.push(t.reason);}
 }
 // Reconstruct only the verified reclassifications; existing salary journal
 // recovery transfers above must not be replayed from every salary row.
 const positions=new Map(ledger.staff.map(s=>[s.name,cents(s.position)]));
 const staffEntries=new Set(),unattributed=[];
 for(const update of allocations){if(staffEntries.has(update.index))throw Error('Duplicate staff recovery entry');staffEntries.add(update.index);}
 for(const update of [...allocations].reverse())for(const r of [...update.rows].reverse())positions.set(r.staff,positions.get(r.staff)-cents(r.claimAmount)+cents(r.paidAmount));
 for(const update of allocations){
  const entry=ledger.entries.find(e=>e.index===update.index);
  if(!entry||entry.reference!==update.reference||entry.date!==update.date||cents(entry.credit)!==cents(update.credit)||cents(entry.debit)!==cents(update.debit))throw Error('Staff recovery needs a verified bank entry');
  const calculated=new Map();
  for(const r of update.rows){
   const before=positions.get(r.staff),after=before+cents(r.claimAmount)-cents(r.paidAmount);
   const recovered=Math.max(0,Math.max(0,-before)-Math.max(0,-after));
   positions.set(r.staff,after);
   if(recovered)calculated.set(r.staff,(calculated.get(r.staff)||0)+recovered);
  }
  if(update.credit<=0)continue;
  const expected=entry.allocations.filter(a=>a.bucket==='YG').reduce((sum,a)=>sum+cents(a.amount),0);
  const verified=staffRecoveries[update.index];
  const recovered=verified===undefined?calculated:new Map(verified.map(r=>[r.staff,cents(r.amount)]));
  const attributed=[...recovered.values()].reduce((sum,amount)=>sum+amount,0);
  if(verified!==undefined&&(recovered.size!==verified.length||[...recovered].some(([name,amount])=>amount<=0||!update.rows.some(r=>r.staff===name))||attributed!==expected))throw Error('Invalid staff recovery reconciliation metadata');
  if(attributed!==expected){
   // A historical credit without a per-staff split is still bank-verified.
   // Do not attribute its recovery to a person using a later salary balance.
   if(expected<0)throw Error('Invalid bank allocation for staff recovery');
   unattributed.push({index:update.index,amount:expected/100});
   continue;
  }
  for(const [name,amount] of recovered){
   const row=staff.find(s=>s.id===name);
   row.recovered+=amount;
   row.evidence.push(`${update.date}: ${update.note}`);
  }
 }
 const rows=[...projects,...staff].map(r=>({...r,used:(r.outstanding+r.recovered)/100,recovered:r.recovered/100,outstanding:r.outstanding/100}));
 const totals=rows.reduce((t,r)=>({used:t.used+cents(r.used),recovered:t.recovered+cents(r.recovered),outstanding:t.outstanding+cents(r.outstanding)}),{used:0,recovered:0,outstanding:0});
 return {rows,unattributed,totals:Object.fromEntries(Object.entries(totals).map(([k,v])=>[k,v/100]))};
}

