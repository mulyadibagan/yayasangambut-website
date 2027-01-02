// Read-only checks. Internal transfers are evidence, never new cash movements.
const sen=v=>Number.isFinite(v)&&Number.isSafeInteger(Math.round(v*100))?Math.round(v*100):NaN;
const sum=(rows,fn)=>rows.reduce((n,r)=>n+fn(r),0);

export function savingAudit(c,report,source,staffKey,journal,projects,pending,second=null){
 if(!report||!journal||report.sourceAsOf!==c.asOf||report.bankBalance!==c.bankClosing)return null;
 const bank=sen(c.bankClosing);
 const total=bank+(second?sen(second.balance):0);
 const problems=[];
 if(second&&(second.pending||second.unique!==second.count||second.book!==sen(second.balance)))
  problems.push('Periksa mutasi dan jurnal Pekanbaru 1102.02.');
 const moves=(c.liveTransfers??[]).filter(t=>t.to==='STAFF');
 const ids=new Set(),legs=new Set();
 const transfers=[];
 for(const t of moves){
  const posted=c.transfers.filter(row=>row.id===t.id);
  if(!t.id||ids.has(t.id)||posted.length!==1||posted[0].value!==t.value||
     !Number.isFinite(t.value)||t.value<=0||posted[0].from!==t.from||posted[0].to!==t.to||!t.items?.length||
     sum(t.items,i=>sen(i.amount))!==sen(t.value)){
   problems.push('Transfer internal hilang, berbeda, atau berulang.');
   continue;
  }
  ids.add(t.id);
  transfers.push({from:t.from,value:t.value});
  const originalYear=Number(String(t.date||c.asOf).slice(0,4));
  if(source.savingYear&&originalYear<Number(source.savingYear))continue;
  for(const item of t.items){
   const key=staffKey(item.name),id=t.id+':'+key;
   const rows=source.rows.filter(row=>row.savingId===id);
   if(legs.has(id)||rows.length!==1||staffKey(rows[0].staff)!==key||
      sen(rows[0].claimAmount)!==sen(item.amount)||Number(rows[0].year)!==originalYear)
     problems.push('Periksa alokasi staf dari '+t.from+'.');
   legs.add(id);
  }
 }
 for(const row of source.rows){
  if(row.postedInternal&&Number(row.year)>=Number(source.savingYear||c.asOf.slice(0,4))&&
     (row.transferId||row.savingId?.includes(':staff:'))&&!legs.has(row.savingId))
    problems.push('Alokasi staf tidak tertaut ke transfer internal.');
 }
 const staff=sum(report.staff,r=>Math.max(0,sen(r.position)));
 if(!report.staff.length||staff!==sen(report.salaryReserve)||new Set(report.staff.map(r=>r.id)).size!==report.staff.length||
    report.staff.some(r=>sen(r.opening)+sen(r.allocation)-sen(r.paid)-sen(r.usage)!==sen(r.position)))
  problems.push('Rincian saldo staf tidak sesuai.');
 if(report.issues?.length||report.bankAdditional||sen(report.donationAdditional??0)!==(second?.donations??0)||sen(report.bookBalance)!==total)
  problems.push('Periksa tautan pembayaran atau donasi ke mutasi.');
 if(sen(pending)!==0)problems.push('Ada alokasi staf yang belum selesai.');
 const project=sum(c.projects,r=>sen(r.balance));
 if(project!==sen(c.projectCash)||projects.some(p=>!p.matched))problems.push('Periksa rincian kas proyek.');
 if(sen(c.ygCash)+sen(c.staffCash)+sen(c.pendingStaffCash??0)+project!==bank)
  problems.push('Pembagian kas register tidak sesuai.');
 if(journal.closing!==bank||journal.difference!==0||journal.bookBalance!==bank||journal.unlinkedJournalCount||
    journal.remaining||journal.count!==c.transactionCount||new Set(c.entries.map(e=>e.index)).size!==c.transactionCount||c.entries.length!==c.transactionCount)
  problems.push('Periksa mutasi dan Buku Besar 1102.');
 const gap=total-staff-sen(report.generalSaving)-sen(pending)-project-(second?.projectDelta??0);
 if(!Number.isSafeInteger(gap)||gap!==0)problems.push('Total alokasi berbeda dari Mandiri.');
 return {gap:Number.isSafeInteger(gap)?gap/100:null,book:journal.bookBalance==null?null:(journal.bookBalance+(second?.book??0))/100,
  count:journal.count+(second?.count??0),remaining:journal.remaining+(second?.pending??0),transfers,problems:[...new Set(problems)]};
}
