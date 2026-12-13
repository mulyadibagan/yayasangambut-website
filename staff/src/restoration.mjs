export function parseRestoration(text){
 if(typeof text!=='string'||text.length>12000)throw Error('Format data tidak valid.');
 const [first,...lines]=text.trim().split(/\r?\n/);
 const contract=Number(first),docs=[],rows=[];
 const positive=n=>Number.isSafeInteger(n)&&n>0&&n<=1e12;
 if(!positive(contract))throw Error('Isi nilai kontrak dalam rupiah.');
 for(const line of lines){
  const [kind,label,value,...other]=line.split('|').map(s=>s.trim());
  if(!label||!value||other.length||label.length>180)throw Error('Periksa baris '+line.slice(0,40));
  if(kind==='Dokumen'){
   if(!/^https:\/\/(drive\.google\.com\/file\/d\/|docs\.google\.com\/(document|spreadsheets)\/d\/|mail\.google\.com\/mail\/)/.test(value))throw Error('Gunakan tautan dokumen Drive atau Gmail.');
   docs.push({label,url:value});
  }else{
   if(!['Masuk 2025','PJUM 2025','PJUM 2026'].includes(kind)||!positive(Number(value)))throw Error('Periksa jenis dan jumlah transaksi.');
   rows.push({kind,label,amount:Number(value)});
  }
 }
 if(!docs.length||new Set(rows.map(r=>r.kind)).size!==3||new Set(rows.map(r=>r.kind+r.label)).size!==rows.length)throw Error('Dokumen, penerimaan dan PJUM kedua tahun wajib lengkap tanpa duplikasi.');
 return {contract,docs,rows};
}
export function restorationBank(c){
 const receipts=[];
 for(const e of c.entries){
  // Closing entries use both Mandiri display dates and ISO dates.
  const date=String(e.date||e.postedAt||'');
  const year=date.match(/\b20\d{2}\b/)?.[0]||String(c.asOf||'').slice(0,4);
  if(!(e.credit>0)||year!=='2026')continue;
  const amount=e.allocations.filter(a=>a.bucket==='RESTO'&&a.amount>0).reduce((n,a)=>n+a.amount,0);
  if(amount)receipts.push({label:date+' · '+(e.description||'Penerimaan donor'),amount});
 }
 const transfers=c.transfers.filter(t=>t.from==='RESTO'&&t.to==='YG'&&t.date.startsWith('2026-')).map(t=>({label:t.date+' · Saving Umum',amount:t.value}));
 return {receipts,transfers};
}

// Archive invoices are supporting documents only. Never create a posting or
// treat a combined withdrawal as a donor payment.
export function projectEvidence(history,record){
 if(!record||!history?.rows)return history;
 const refs=new Map(),counts=new Map();
 for(const doc of record.docs){
  const match=doc.label.match(/^Invoice .+ · Rp([1-9]\d{0,2}(?:\.\d{3})*) · Mutasi (2026:\d+) \((2026-\d\d-\d\d)\)$/);
  if(!match||!/^https:\/\/drive\.google\.com\/file\/d\//.test(doc.url))continue;
  const [,nominal,id,date]=match;
  refs.set(id,refs.has(id)?null:{date,amount:Number(nominal.replaceAll('.',''))*100,doc});
 }
 if(!refs.size)return history;
 const key=r=>String(r.id).split(':').slice(0,2).join(':');
 for(const r of history.rows)counts.set(key(r),(counts.get(key(r))||0)+1);
 return {...history,rows:history.rows.map(r=>{
  const id=key(r),ref=refs.get(id);
  if(!ref||counts.get(id)!==1||r.dateIssue||r.date!==ref.date||r.debit!==0||
    !Number.isSafeInteger(ref.amount)||r.credit!==ref.amount||!['RESTO','Restorasi Imbo Putui'].includes(r.project))return r;
  const evidence=r.evidence||[];
  if(evidence.some(e=>e.url?.split('?')[0]===ref.doc.url.split('?')[0]))return r;
  return {...r,evidence:[...evidence,{...ref.doc,origin:'system'}]};
 })};
}
export function archiveSummary(record){
 const total=kind=>record.rows.filter(r=>r.kind===kind).reduce((n,r)=>n+r.amount,0);
 return {prior:total('PJUM 2025'),current:total('PJUM 2026'),reports:record.docs.filter(d=>d.label.startsWith('PJUM '))};
}
