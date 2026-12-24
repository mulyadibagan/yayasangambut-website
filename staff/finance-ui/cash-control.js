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
