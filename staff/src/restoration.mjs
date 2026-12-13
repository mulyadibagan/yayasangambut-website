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
