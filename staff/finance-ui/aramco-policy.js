// Read only the archived instalments and their private evidence. Bank totals
// always come from the live register, never from formatted balance labels.
function minor(text){
 const value=text.replace(/^(USD|Rp)\s*/i,'').replace(/\s/g,'');
 if(!/^\d+(?:\.\d{3})*(?:,\d{1,2})?$/.test(value))throw Error('Format nominal arsip berubah');
 return Math.round(Number(value.replaceAll('.','').replace(',','.'))*100);
}
const months='Januari Februari Maret April Mei Juni Juli Agustus September Oktober November Desember'.split(' ');
export function archiveReceipts(root){
 const receipts=Array.from(root.querySelectorAll('.funding-history tbody tr'),tr=>{
  const cells=Array.from(tr.querySelectorAll('th,td'),cell=>cell.textContent.trim());
  const [day,month,year]=cells[1].split(/\s+/);
  if(!months.includes(month)||!/^20\d\d$/.test(year))throw Error('Tanggal arsip tidak valid');
  const date=[year,String(months.indexOf(month)+1).padStart(2,'0'),day.padStart(2,'0')].join('-');
  const links=Array.from(tr.querySelectorAll('a[href]'),a=>({href:a.href,label:a.textContent}));
  return {label:cells[0],date,usd:minor(cells[2]),amount:minor(cells[4]),links};
 });
 if(!receipts.length)throw Error('Arsip pencairan belum tersedia');
 return receipts;
}

export function combineReceipts(archive,rows){
 const receipts=archive.slice(),used=new Set(),seen=new Set(),invoiceIds=new Set();
 for(const row of rows){
  if(row.amount<=0||seen.has(row.id))continue;
  seen.add(row.id);
  const historical=archive.find(a=>!used.has(a)&&a.date===row.date&&a.amount===row.amount);
  if(historical){used.add(historical);continue;}
  if(!row.grant)continue;
  const inv=row.invoice;
  const unique=inv&&!invoiceIds.has(inv.id);
  if(inv)invoiceIds.add(inv.id);
  receipts.push({date:row.date,amount:row.amount,final:row.final||!!inv?.final,
   label:row.final||inv?.final?'Termin final':'Pencairan donor',
   usd:unique?inv.usd:null,contract:inv?.contract,
   links:inv?[{href:'/finance/invoices/print/'+encodeURIComponent(inv.id),label:inv.number}]:[]});
 }
 const total=receipts.reduce((n,r)=>n+r.amount,0);
 const usd=receipts.every(r=>Number.isSafeInteger(r.usd))?receipts.reduce((n,r)=>n+r.usd,0):null;
 return {receipts,total,usd,final:receipts.some(r=>r.final),contract:receipts.find(r=>r.contract)?.contract};
}

export function allocationBreakdown(root,internal){
 const details=[];
 for(const tr of root.querySelectorAll('.aramco-cash-table-wrap tbody tr')){
  const cells=Array.from(tr.querySelectorAll('th,td'),cell=>cell.textContent.trim());
  if(!/^s\.d\./i.test(cells[0])||!/^Rp/.test(cells[4]))continue;
  const label=/pemulihan talangan/i.test(cells[2])?'Pemulihan talangan':cells[1];
  details.push({label,value:-minor(cells[4])});
 }
 return details.length&&details.reduce((sum,d)=>sum+d.value,0)===internal?details:[{label:'Alokasi internal bersih',value:internal}];
}
