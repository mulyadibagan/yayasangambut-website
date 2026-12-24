// Integer sen throughout. Only compare within the selected project's register.
export function cashControl(p){
 const seen=new Set(), repeated=new Set();
 let incoming=0,outgoing=0,invalid=false;
 for(const r of p.rows){
  if(!r.id||!Number.isSafeInteger(r.amount))invalid=true;
  if(seen.has(r.id))repeated.add(r.id);
  seen.add(r.id);
  if(r.amount>0)incoming+=r.amount;
  else outgoing-=r.amount;
 }
 const difference=p.opening+p.incoming-p.outgoing+(p.internal??0)-(p.closeout??0)-p.balance;
 const totals=[p.opening,p.incoming,p.outgoing,p.balance,difference,incoming,outgoing];
 invalid ||= !totals.every(Number.isSafeInteger);
 const mismatch=incoming!==p.incoming||outgoing!==p.outgoing;
 return {difference,invalid,mismatch,repeated:[...repeated],
  ready:!invalid&&!mismatch&&!difference&&!repeated.size&&p.matched===true&&!p.funds?.review&&!p.funds?.pending};
}
function field(v){
 const s=String(v);
 return '"'+(/^[\s]*[=+@-]/.test(s)?"'":"")+s.replaceAll('"','""')+'"';
}
export function cashCSV(p,asOf){
 if(!cashControl(p).ready)throw Error('Periksa register sebelum ekspor');
 const amount=n=>(n/100).toFixed(2).replace('.',',');
 const rows=[['Proyek','Per','Tanggal','Referensi','Jenis','Uraian','Masuk (Rp)','Keluar (Rp)'],
 ...p.rows.map(r=>[p.key,asOf,r.date,r.id,r.kind,r.description,amount(Math.max(0,r.amount)),amount(Math.max(0,-r.amount))])];
 return '\ufeff'+rows.map(row=>row.map(field).join(';')).join('\r\n');
}

// Cumulative activity draft. Settled claims require separate journal reconciliation.
export function activityProblem(p,asOf,d){
 if(!cashControl(p).ready||!asOf||asOf!==d.asOf||p.key!==d.key||p.balance!==d.balance)
  return 'Periksa tanggal, proyek dan saldo register.';
 if(d.unavailable||!d.rows.length)return 'Rincian realisasi belum tersedia.';
 const codes=new Set();
 for(const r of d.rows){
  const code=String(r.code??'').trim().toUpperCase();
  if(!code||code==='?'||codes.has(code))return 'Periksa kode kegiatan kosong atau berulang.';
  codes.add(code);
  if(![r.budget,r.reported,r.review,r.pending,r.reserved].every(n=>Number.isSafeInteger(n)&&n>=0)
   ||r.review>r.reported||(d.historical&&r.review))return 'Periksa pagu dan nilai realisasi per kode.';
 }
 for(const k of ['budget','reported','review','pending','reserved']){
  if(!Number.isSafeInteger(d[k])||d.rows.reduce((sum,r)=>sum+r[k],0)!==d[k])
   return 'Total kegiatan berbeda dari rincian.';
 }
 return '';
}
export function activityCSV(p,asOf,d){
 const reason=activityProblem(p,asOf,d);
 if(reason)throw Error(reason);
 const amount=n=>(n/100).toFixed(2).replace('.',',');
 const table=[['Draf kumulatif',p.key,'Per',asOf,'IDR'],
  ['Cakupan',d.historical?'Laporan historis tanpa penambahan PJUM':'PJUM saja. Cocokkan KPB dan jurnal sebelum pelaporan donor.'],
  ['Sumber',d.source||'YG Finance'],
  ...d.warnings.map(w=>['Catatan',w]),
  ['Kode','Kegiatan','Pagu',d.historical?'Realisasi historis':'PJUM disetujui','Menunggu persetujuan','UM dalam proses','UM cair belum PJUM','Sisa setelah seluruh komitmen']];
 for(const r of [...d.rows,{...d,code:'TOTAL',name:''}]){
  const remaining=r.budget-r.reported-r.pending-r.reserved;
  table.push([r.code,r.name,...[r.budget,r.reported-r.review,r.review,r.pending,r.reserved,remaining].map(amount)]);
 }
 return '\ufeff'+table.map(row=>row.map(v=>typeof v==='string'&&/^-\d+,\d{2}$/.test(v)?v:field(v)).join(';')).join('\r\n');
}
