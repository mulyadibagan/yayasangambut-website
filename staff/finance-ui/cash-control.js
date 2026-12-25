// Keep the register's own key for its API. Journal and advances use the canonical project ID.
export const ledgerProjectCode=key=>encodeURIComponent(key==='CORE25'?'AK_CORE_2025':key);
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
 if(p.fundingPosition){
  const {net,outstanding}=p.fundingPosition;
  invalid ||= !Number.isSafeInteger(net)||!Number.isSafeInteger(outstanding)||outstanding<0||net!==p.balance-outstanding;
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
function cashTable(p,asOf){
 if(!cashControl(p).ready)throw Error('Periksa register sebelum ekspor');
 const amount=n=>(n/100).toFixed(2).replace('.',',');
 const rows=[['Proyek','Per','Tanggal','Referensi','Jenis','Uraian','Masuk (Rp)','Keluar (Rp)'],
 ...p.rows.map(r=>[p.key,asOf,r.date,r.id,r.kind,r.description,amount(Math.max(0,r.amount)),amount(Math.max(0,-r.amount))])];
 return rows;
}
export function cashCSV(p,asOf){
 return '\ufeff'+cashTable(p,asOf).map(row=>row.map(field).join(';')).join('\r\n');
}

// Cumulative activity report. Never write back to the register.
// Direct vendor payments already in GL. Never turn them into a claim or an advance.
export function directAudit(d){
 if(d.key!=='SPMCLS'||d.historical||d.unavailable||d.tieout?.audit!==1100000000)return 0;
 const rows=d.rows.filter(r=>r.code==='2.1.3');
 const row=rows[0];
 return rows.length===1&&row.budget>=d.tieout.audit&&row.reported===0&&!row.kpb&&!row.pending&&!row.reserved?
  d.tieout.audit:0;
}
export function activityProblem(p,asOf,d){
 if(!cashControl(p).ready||!asOf||asOf!==d.asOf||p.key!==d.key||p.balance!==d.balance)
  return 'Periksa tanggal, proyek dan saldo register.';
 if(d.unmappedClaims)return 'Cocokkan KPB dengan kode kegiatan dan jurnal sebelum ekspor.';
 const kpb=d.kpb??0,claims=d.claimed??[];
 if(!Number.isSafeInteger(kpb)||kpb<0||(kpb&&d.historical)||new Set(claims.map(c=>c.source)).size!==claims.length||
    new Set(claims.map(c=>c.id)).size!==claims.length||claims.some(c=>!c.source||!Number.isSafeInteger(c.amount)||c.amount<=0)||
    claims.reduce((n,c)=>n+c.amount,0)!==kpb||d.rows.some(r=>!Number.isSafeInteger(r.kpb??0)||r.kpb<0)||
    d.rows.reduce((n,r)=>n+(r.kpb??0),0)!==kpb)return 'Rincian KPB belum cocok.';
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
function activityTable(p,asOf,d){
 const reason=activityProblem(p,asOf,d);
 if(reason)throw Error(reason);
 const amount=n=>(n/100).toFixed(2).replace('.',',');
 const audit=directAudit(d);
 const table=[['Draf kumulatif',p.key,'Per',asOf,'IDR'],
  ['Cakupan',d.historical?'Laporan historis tanpa penambahan PJUM':'PJUM dan KPB terpetakan. Nilai dalam pemeriksaan dipisahkan.'],
  ['Sumber',d.source||'YG Finance'],
  ...(d.claimed??[]).map(c=>['KPB '+c.number,c.source,amount(c.amount)]),
  ...d.warnings.map(w=>['Catatan',w]),
  ['Kode','Kegiatan','Pagu',d.historical?'Realisasi historis':'PJUM disetujui','Menunggu persetujuan','UM dalam proses','UM cair belum PJUM','Sisa setelah seluruh komitmen','KPB dibayar',...(audit?['Pembayaran langsung']:[]),'Realisasi tanpa nilai dalam pemeriksaan']];
 for(const r of [...d.rows,{...d,code:'TOTAL',name:''}]){
  const direct=r.code==='2.1.3'||r.rows===d.rows?audit:0;
  const remaining=r.budget-r.reported-r.pending-r.reserved-(r.kpb??0)-direct;
  table.push([r.code,r.name,...[r.budget,r.reported-r.review,r.review,r.pending,r.reserved,remaining,r.kpb??0,...(audit?[direct]:[]),r.reported-r.review+(r.kpb??0)+direct].map(amount)]);
 }
 return table;
}
export function activityCSV(p,asOf,d){
 return '\ufeff'+activityTable(p,asOf,d).map(row=>row.map(v=>typeof v==='string'&&/^-\d+,\d{2}$/.test(v)?v:field(v)).join(';')).join('\r\n');
}

function portfolioTable(projects,asOf){
 if(!asOf||!projects.length||new Set(projects.map(p=>p.key)).size!==projects.length||
    projects.some(p=>!p.key||!cashControl(p).ready))throw Error('Periksa register proyek');
 const amount=n=>(n/100).toFixed(2).replace('.',',');
 const header=['Kas per proyek (IDR)','Per','Saldo awal','Masuk termasuk pengembalian','Keluar','Internal bersih','Penutupan ke YG','Saldo register','Mutasi','Posisi bersih'];
 return [header,...projects.map(p=>[p.key,asOf,...[p.opening,p.incoming,p.outgoing,p.internal??0,p.closeout??0,p.balance].map(amount),p.rows.length,amount(p.fundingPosition?.net??p.balance)])];
}
export function portfolioCSV(projects,asOf){
 const [header,...rows]=portfolioTable(projects,asOf);
 return '\ufeff'+[header.map(field).join(';'),...rows.map(([key,date,...values])=>[field(key),field(date),...values].join(';'))].join('\r\n');
}

// The preview receives exactly the same validated cells as the CSV.
export function reportView(kind,data,asOf,activity){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(asOf))throw Error('Tanggal laporan tidak tersedia');
 if(kind==='portfolio'){
  const [header,...rows]=portfolioTable(data,asOf);
  return {title:'Posisi kas per proyek',asOf,header,rows,notes:['Posisi bersih memperhitungkan talangan di luar saldo register. Transfer internal tidak menambah penerimaan yayasan.'],numbers:2};
 }
 if(kind==='cash'){
  const [header,...rows]=cashTable(data,asOf);
  return {title:'Mutasi kas · '+data.key,asOf,header,rows,notes:['Mutasi masuk mencakup pengembalian UM.'],numbers:6};
 }
 if(kind!=='activity')throw Error('Laporan tidak dikenal');
 const table=activityTable(data,asOf,activity);
 const index=table.length-activity.rows.length-2;
 return {title:'Draf anggaran dan realisasi · '+data.key,asOf,header:table[index],rows:table.slice(index+1),
  notes:table.slice(1,index).map(line=>line.join(' · ')),numbers:2};
}

export function renderReport(doc,view){
 const add=(parent,tag,value)=>{
  const el=doc.createElement(tag);
  if(value!=null)el.textContent=String(value);
  parent.appendChild(el);
  return el;
 };
 doc.documentElement.lang='id';
 doc.title=view.title+' — '+view.asOf;
 add(doc.head,'style',`
 @page{size:A4 landscape;margin:12mm}
 body{font:10pt/1.38 Arial,sans-serif;color:#193631;margin:24px auto;max-width:1180px}
 header{border-bottom:2px solid #195348;padding-bottom:10px;margin-bottom:12px}
 h1{font-size:17pt;margin:4px 0}p{margin:4px 0;overflow-wrap:anywhere}
 button{float:right;padding:10px 16px;background:#164b40;color:white;border:none;cursor:pointer}
 table{width:100%;border-collapse:collapse;font-size:8.5pt;margin-top:14px;font-variant-numeric:tabular-nums}
 th,td{padding:6px 4px;border-bottom:1px solid #b9ccc7;text-align:left;vertical-align:top;overflow-wrap:anywhere}
 th{background:#eef5f2;border-top:1px solid #789c93}
 td.num{text-align:right;white-space:normal;overflow-wrap:normal;word-break:normal}td.neg{color:#8b301b}
 tr.total{font-weight:bold;border-top:2px solid #195348}
 thead{display:table-header-group}tr{break-inside:avoid}
 @media print{button{display:none}body{margin:0}table{font-size:8pt}header{break-after:avoid}}
 `);
 const top=add(doc.body,'header');
 const button=add(top,'button','Cetak / Simpan PDF');
 button.onclick=()=>doc.defaultView.print();
 add(top,'strong','YAYASAN GAMBUT');
 add(top,'h1',view.title);
 add(top,'div',(view.asOf.includes(' s.d. ')?'':'Per ')+view.asOf+' · Rupiah (IDR)');
 for(const note of view.notes)add(doc.body,'p',note);
 const table=add(doc.body,'table'),header=add(add(table,'thead'),'tr');
 for(const col of view.header)add(header,'th',col).scope='col';
 const body=add(table,'tbody');
 for(const row of view.rows){
  const tr=add(body,'tr');
  if(row[0]==='TOTAL')tr.className='total';
  row.forEach((v,i)=>{
   const numeric=i>=view.numbers&&/^-?\d+,\d{2}$/.test(String(v));
   const td=add(tr,'td',numeric?String(v).replace(/\B(?=(\d{3})+,)/g,'.'):v);
   if(numeric)td.className=String(v).startsWith('-')?'num neg':'num';
  });
 }
}
/** @param {object|null} [activity] */
export function previewReport(kind,data,asOf,activity=null){
 const view=reportView(kind,data,asOf,activity);
 const page=window.open('','_blank');
 if(!page){window.alert('Izinkan jendela baru untuk pratinjau laporan.');return;}
 page.opener=null;
 renderReport(page.document,view);
}

export function statement(kind,p,asOf,d){
 const l=d.ledger;
 const position=[p.opening,p.internal??0,p.closeout??0,p.fundingPosition?.outstanding??0];
 if(!cashControl(p).ready||!asOf||asOf!==d.asOf||p.key!==d.key||p.balance!==d.balance||
    JSON.stringify(position)!==JSON.stringify(d.position))throw Error('Muat ulang posisi kas proyek.');
 if(!l?.accounts.length)throw Error('Periksa jurnal yang kosong, tidak lengkap atau berulang.');
 const bank=new Map(l.bank.map(r=>[r.id,r]));
 if(bank.size!==l.bank.length||bank.size!==p.rows.length||p.rows.some(r=>{
  const b=bank.get(r.id);
  return !b||r.date!==b.date||r.amount!==b.amount;
 }))throw Error('Referensi, tanggal atau nilai mutasi berbeda dari buku besar.');
 const sum=(side,re)=>l.accounts.reduce((n,a)=>n+(re.test(a.name)?a[side]:0),0);
 const debit=sum('debit',/.*/),credit=sum('credit',/.*/),cash=/^1102\b/;
 if(!Number.isSafeInteger(debit)||debit!==credit||sum('debit',cash)!==p.incoming||sum('credit',cash)!==p.outgoing)
  throw Error('Total buku besar dan arus bank belum cocok.');
 const amount=n=>(n/100).toFixed(2).replace('.',',');
 const rp=n=>'Rp'+amount(n).replace(/\B(?=(\d{3})+,)/g,'.');
 const title=p.key==='APRIL'?'APRIL Dayun':p.key;
 const period='1 Januari '+asOf.slice(0,4)+' s.d. '+asOf;
 if(kind==='financial'){
  const rows=l.accounts.map(a=>[a.name,amount(a.debit),amount(a.credit),amount(a.debit-a.credit)]);
  rows.push(['TOTAL',amount(debit),amount(credit),amount(0)]);
  return {title:'Laporan keuangan proyek · '+title,asOf:period,numbers:1,
   header:['Akun buku besar','Debit','Kredit','Perubahan (D − K)'],rows,notes:[
    'Saldo awal '+rp(p.opening)+' · Masuk '+rp(p.incoming)+' · Keluar '+rp(p.outgoing)+' · Alokasi internal '+rp(position[1])+' · Penutupan '+rp(position[2]),
    'Saldo register '+rp(p.balance)+' · Talangan di luar register '+rp(position[3])+' · Posisi bersih '+rp(p.balance-position[3]),
    p.rows.length+' mutasi cocok dengan jurnal bank. Tabel menunjukkan pergerakan akun selama periode laporan.']};
 }
 const problem=activityProblem(p,asOf,d);
 if(problem)throw Error(problem);
 if(d.historical||d.review||d.warnings?.some(w=>w!=='Ada transaksi ambigu di antrean Finance. Periksa sebelum pencairan.')||d.rows.some(r=>r.reported+(r.kpb??0)>r.budget))throw Error('Tinjau laporan historis, PJUM atau peringatan kegiatan sebelum cetak donor.');
 const expense=/^5\d+\b/,actual=sum('debit',expense)-sum('credit',expense);
 const audit=directAudit(d);
 if(d.key==='SPMCLS'){
  if(!audit||sum('debit',/^522\b/)-sum('credit',/^522\b/)!==audit)
   throw Error('Periksa alokasi pembayaran langsung kode 2.1.3.');
  if(d.tieout.advance||d.tieout.prepaid)throw Error('Periksa saldo UM dan biaya dibayar di muka sebelum cetak donor.');
 }
 const gap=d.reported+(d.kpb??0)+audit-actual;
 if(gap)throw Error('Selisih realisasi dengan beban buku besar '+rp(gap)+'.');
 const line=r=>{
  const direct=r===d||r.code==='2.1.3'?audit:0;
  const paid=r.kpb??0,total=r.reported+paid+direct;
  return [amount(r.budget),amount(r.reported),amount(paid),...(audit?[amount(direct)]:[]),amount(total),amount(r.budget-total)];
 };
 return {title:'Laporan realisasi anggaran · '+title,asOf:period,numbers:2,
  header:['Kode','Kegiatan','Anggaran','Pertanggungjawaban disetujui','Klaim dibayar',...(audit?['Pembayaran langsung']:[]),'Realisasi','Sisa anggaran'],
  rows:[...d.rows.map(r=>[r.code,r.name,...line(r)]),['TOTAL','',...line(d)]],
  notes:['Anggaran '+rp(d.budget)+' · Realisasi '+rp(actual)+' · Sisa anggaran '+rp(d.budget-actual),
   'Uang muka yang belum dipertanggungjawabkan tidak termasuk dalam realisasi.']};
}

// Legacy summaries render inside a separate component, not as direct React children.
export function retireSpmCards(root,reset=false){
 const stale=new Set(['Realisasi PJUM','Realisasi + klaim manajemen','UM belum dipertanggungjawabkan']);
 for(const card of root.querySelectorAll(':scope > .aramco-review-summary > article, :scope > .aramco-review-flags > span')){
  const label=card.querySelector('small')?.textContent?.trim();
  card.toggleAttribute('data-legacy-spm',!reset&&stale.has(label));
 }
}

// A bank credit is not necessarily a donor installment.
export function fundingBasis(key,receipts,asOf,ready){
 if(key==='APRIL'||key.startsWith('CORE')||key==='AK_CORE_2025')return null;
 const dated=receipts.every(r=>/^\d{4}-\d{2}-\d{2}$/.test(r.date)&&r.date<=asOf);
 return {
  amount:ready&&dated?receipts.reduce((sum,r)=>sum+r.amount,0):null,
  term:receipts.length>0&&receipts.every(r=>/\b(?:termin|tranche)\b/i.test(r.description))
 };
}

export function fundingGap(d,stale,paid,approved){
 if(stale||d.unavailable||(d.pjumAsOf&&d.pjumAsOf!==d.asOf)||
    !Number.isSafeInteger(paid)||paid<=0||!Number.isSafeInteger(approved))return null;
 return paid-approved;
}
