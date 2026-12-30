'use client';
import {useEffect,useMemo,useState,useRef,type FormEvent} from 'react';
import baselineHistory from './finance-history.json';
import {useLiveBankHistory} from './live-bank';
import {projectReceiptDonor,summarize,summarizeProjectReceipts} from './finance-history-policy.js';
import './finance-history.css';
const money=(n:number)=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',minimumFractionDigits:2,maximumFractionDigits:2}).format(n/100);
const date=(s:string)=>!s?'Tanggal belum pasti':new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(s+'T00:00:00Z'));
const protect=(v:unknown)=>{const s=String(v??'');return '"'+(/^[=+@\-\t\r]/.test(s)?"'"+s:s).replaceAll('"','""')+'"';};
function download(name:string,rows:unknown[][]){const blob=new Blob(['\ufeff'+rows.map(r=>r.map(protect).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}

function AnnualChart({rows,selected,onSelect}:{rows:any[],selected:string,onSelect:(year:string)=>void}){
 const data=useMemo(()=>summarize(rows,'year'),[rows]);
 const peak=Math.max(1,...data.flatMap((r:any)=>[r.incoming,r.outgoing])),power=10**Math.floor(Math.log10(peak/4)),raw=peak/4/power,step=(raw<=1?1:raw<=2?2:raw<=5?5:10)*power,maximum=Math.ceil(peak/step)*step;
 const ticks=Array.from({length:Math.round(maximum/step)+1},(_,i)=>i*step),left=86,top=30,height=218,width=810,slot=width/Math.max(1,data.length),bar=Math.min(42,slot*.28);
 const axis=(v:number)=>(v/100000000000).toLocaleString('id-ID',{maximumFractionDigits:2});
 return <section className="history-panel history-annual" aria-labelledby="annual-chart-title"><div className="history-section-title"><div><p className="history-eyebrow">PERBANDINGAN TAHUNAN</p><h2 id="annual-chart-title">Penerimaan dan pengeluaran per tahun</h2></div><div className="history-chart-legend"><span><i className="annual-income"/>Penerimaan</span><span><i className="annual-expense"/>Pengeluaran</span></div></div><p className="history-note">Grafik membandingkan seluruh tahun dan mengikuti filter proyek, jenis, arus kas, tanggal, serta pencarian. Klik tahun untuk melihat rincian transaksinya.{selected&&<> Tahun terpilih: <b>{selected}</b>. <button className="annual-reset" onClick={()=>onSelect('')}>Tampilkan seluruh tahun</button></>}</p>
 {data.length?<><div className="history-chart-scroll"><svg className="history-annual-svg" viewBox="0 0 920 302" role="group" aria-labelledby="annual-chart-title annual-chart-description"><desc id="annual-chart-description">Grafik batang berpasangan untuk penerimaan dan pengeluaran dalam miliar rupiah. Angka lengkap tersedia pada tabel angka grafik. Tahun berjalan mencakup transaksi yang telah tercatat.</desc><text x={left} y="16" className="annual-axis-title">Rp miliar</text>
 {ticks.map((value:number)=>{const y=top+height-value/maximum*height;return <g key={value}><line x1={left} x2={900} y1={y} y2={y} className="annual-grid"/><text x={left-12} y={y+4} textAnchor="end" className="annual-axis">{axis(value)}</text></g>;})}
 {data.map((r:any,index:number)=>{const x=left+slot*(index+.5),a=r.incoming/maximum*height,b=r.outgoing/maximum*height,isSelected=selected===r.label;return <g key={r.label} role="button" tabIndex={0} aria-label={r.label+': penerimaan '+money(r.incoming)+', pengeluaran '+money(r.outgoing)+'. Lihat rincian tahun '+r.label} aria-pressed={isSelected} className={'annual-year'+(isSelected?' selected':'')} onClick={()=>onSelect(isSelected?'':r.label)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onSelect(isSelected?'':r.label);}}}><title>{r.label+'\nPenerimaan: '+money(r.incoming)+'\nPengeluaran: '+money(r.outgoing)+'\nArus kas bersih: '+money(r.net)}</title><rect x={x-slot*.44} y={top-6} width={slot*.88} height={height+47} rx="7" className="annual-year-highlight"/><rect x={x-bar-4} y={top+height-a} width={bar} height={a} rx="3" className="annual-income"/><rect x={x+4} y={top+height-b} width={bar} height={b} rx="3" className="annual-expense"/><text x={x} y={top+height+26} textAnchor="middle" className="annual-year-label">{r.label}</text></g>;})}</svg></div>
 <details className="annual-values"><summary>Lihat angka grafik per tahun</summary><div className="history-scroll"><table><thead><tr><th>Tahun</th><th>Penerimaan</th><th>Pengeluaran</th><th>Arus kas bersih</th></tr></thead><tbody>{data.map((r:any)=><tr key={r.label}><th><button onClick={()=>onSelect(r.label)}>{r.label}</button></th><td>{money(r.incoming)}</td><td>{money(r.outgoing)}</td><td>{money(r.net)}</td></tr>)}</tbody></table></div></details></>:<p className="history-note">Tidak ada transaksi untuk ditampilkan pada grafik sesuai filter.</p>}
 <p className="history-note">Tahun berjalan mencakup transaksi yang sudah tercatat, bukan proyeksi setahun penuh. Selisih penerimaan dan pengeluaran menunjukkan arus kas bersih.</p></section>;
}


function CashBreakdown({rows,group,onSelect}:{rows:any[],group:string,onSelect:(label:string,direction:string)=>void}){
 const sides=[{key:'in',title:'Sumber penerimaan kas',field:'incoming',filter:(r:any)=>r.credit>0},{key:'out',title:'Tujuan pengeluaran kas',field:'outgoing',filter:(r:any)=>r.debit>0}];
 return <div className="history-cash-breakdown">{sides.map(side=>{
  const grouped=summarize(rows.filter(side.filter),group).sort((a:any,b:any)=>b[side.field]-a[side.field]),total=grouped.reduce((n:number,r:any)=>n+r[side.field],0);
  return <section key={side.key} className={'history-cash-panel cash-'+side.key} aria-label={side.title}><div className="history-cash-heading"><h3>{side.title}</h3><strong>{money(total)}</strong></div>
  <div className="history-scroll"><table><thead><tr><th>{group==='project'?'Proyek / pos dana':'Jenis transaksi'}</th><th>Jumlah</th><th>Porsi</th></tr></thead><tbody>{grouped.map((r:any)=><tr key={r.label}><th><button className="cash-detail-link" onClick={()=>{onSelect(r.label,side.key);document.getElementById('history-transactions')?.scrollIntoView({behavior:'smooth',block:'start'});}}>{r.label}<span className="cash-row-count">{r.count} transaksi · lihat rincian →</span></button><span className="cash-share-track" aria-hidden="true"><span style={{width:(total?r[side.field]/total*100:0)+'%'}}/></span></th><td>{money(r[side.field])}</td><td>{(total?r[side.field]/total*100:0).toLocaleString('id-ID',{maximumFractionDigits:1})}%</td></tr>)}{!grouped.length&&<tr><td colSpan={3}>Tidak ada transaksi sesuai filter.</td></tr>}</tbody><tfoot><tr><th>Total</th><td>{money(total)}</td><td>{total?'100%':'—'}</td></tr></tfoot></table></div></section>;
 })}</div>;
}


const receiptHistoryApi='/finance/project-income/api';
type ReceiptRow={year:string;project:string;credit:number;rawDate:string;reference:string;description:string};

export function ProjectIncomeSummary({full=false}:{full?:boolean}){
 const source=useLiveBankHistory(baselineHistory);
 const [year,setYear]=useState(full?'':source.coverage.at(-1)?.year||'');
 const panel=useRef<HTMLElement>(null);
 useEffect(()=>{
  const heading=panel.current?.closest('.multi-year')?.querySelector('.section-intro p');
  if(!heading||full)return;
  const sync=()=>{
   const selected=heading.textContent?.match(/\b20\d{2}\b/)?.[0];
   if(selected){setYear(selected);setProject('');}
  };
  sync();
  const watch=new MutationObserver(sync);
  watch.observe(heading,{characterData:true,childList:true,subtree:true});
  return ()=>watch.disconnect();
 },[full]);
 const [project,setProject]=useState('');
 const [business,setBusiness]=useState<(Omit<ReceiptRow,'rawDate'>&{id:string;date:string})[]>([]);
 const [archive,setArchive]=useState<ReceiptRow[]>([]);
 const [canEdit,setCanEdit]=useState(false);
 const [loadError,setLoadError]=useState(false);
 const [input,setInput]=useState('');
 const [message,setMessage]=useState('');
 const [saving,setSaving]=useState(false);
 useEffect(()=>{
  if(full){
   const query=new URLSearchParams(window.location.search);
   setYear(query.get('year')||'');
   setProject(query.get('project')||'');
  }
  const controller=new AbortController();
  (async()=>{
   try{
    const response=await fetch(receiptHistoryApi,{signal:controller.signal});
    if(!response.ok)throw Error();
    const data=await response.json();
    setBusiness(data.business??[]);setArchive(data.rows);setCanEdit(data.canEdit);
   }catch(error){if(!controller.signal.aborted)setLoadError(true);}
  })();
  return ()=>controller.abort();
 },[full]);
 const combined=useMemo(()=>{
  const importedYears=new Set(archive.map(row=>row.year));
  const historicalRows=archive.map(row=>({...row,id:row.year+':'+row.reference,date:'',debit:0,projectIncome:true}));
  const coverage=[...source.coverage];
  for(const historicalYear of importedYears)if(!coverage.some(entry=>entry.year===historicalYear)){
   const entry=source.coverage[0];
   coverage.push({...entry,year:historicalYear,from:'',to:''});
  }
  coverage.sort((a,b)=>a.year.localeCompare(b.year));
  const extra=business.filter(b=>!source.rows.some(r=>r.id===b.id||(b.reference&&r.reference===b.reference&&r.date===b.date&&r.credit===b.credit))).map(b=>({...b,rawDate:date(b.date),debit:0,projectIncome:true}));
  return {coverage,rows:[...historicalRows,...extra,...source.rows.filter(row=>!importedYears.has(row.year))]};
 },[archive,source,business]);
 const report=useMemo(()=>summarizeProjectReceipts(combined,year),[combined,year]);
 const peak=Math.max(1,...report.years.map((entry:{incoming:number})=>entry.incoming));
 const current=report.years.find((entry:{year:string;to:string})=>entry.year===year);
 const details=(name='')=>{
  const query=new URLSearchParams();
  if(year)query.set('year',year);
  if(name)query.set('project',name);
  return '/finance/project-income'+(query.size?'?'+query:'')+(name?'#project-receipt-transactions':'');
 };
 const transactions=useMemo(()=>full?combined.rows.filter(row=>row.projectIncome&&(!year||row.year===year)&&(!project||(row.project===project||projectReceiptDonor(row.project)===project))).sort((a,b)=>Number(b.year)-Number(a.year)):[],[combined,year,project,full]);
 async function saveHistory(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  setSaving(true);setMessage('');
  try{
   const rows=JSON.parse(input);
   const response=await fetch(receiptHistoryApi,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({rows})});
   const data=await response.json();
   if(!response.ok)throw Error(data.error||'Histori gagal disimpan.');
   setArchive(data.rows);setInput('');setMessage('Histori penerimaan disimpan.');
  }catch(error){setMessage(error instanceof Error?error.message:'Histori gagal disimpan.');}
  finally{setSaving(false);}
 }
 return <section ref={panel} className="history-panel project-receipts" id="penerimaan-proyek" aria-labelledby="project-income-title">
  <div className="history-section-title project-receipts-header">
   <div><h2 id="project-income-title">Penerimaan proyek</h2>
    <strong className="project-receipts-total">{money(report.incoming)}</strong>
    <p>{report.count} {year&&year<'2022'?'termin':'penerimaan'} · {year||'Seluruh tahun'}{current?.to&&' · Mutasi sampai '+date(current.to)}</p>
   </div>
   <label>Tahun<select value={year} onChange={event=>{setYear(event.target.value);setProject('');}}>
    <option value="">Seluruh tahun</option>
    {report.years.map((entry:{year:string})=><option key={entry.year}>{entry.year}</option>)}
   </select></label>
  </div>
  {loadError&&<p className="history-warning">Histori tambahan belum dapat dimuat.</p>}
  <section className="project-receipts-chart" aria-label="Grafik penerimaan proyek per tahun">
   <div className="project-receipts-chart-heading"><h3>Penerimaan per tahun</h3>{year&&<button type="button" onClick={()=>{setYear('');setProject('');}}>Seluruh tahun</button>}</div>
   <ul>{report.years.map((entry:{year:string;incoming:number})=><li key={entry.year}>
    <button type="button" aria-pressed={year===entry.year} aria-label={'Lihat penerimaan '+entry.year+' sebesar '+money(entry.incoming)}
     onClick={()=>{setYear(entry.year);setProject('');}}>
     <span>{entry.year}</span><span className="project-receipts-track" aria-hidden="true"><span style={{width:(100*entry.incoming/peak)+'%'}}/></span>
     <span className="project-receipts-amount">{money(entry.incoming)}</span>
    </button>
   </li>)}</ul>
  </section>
  <details className="project-receipts-history">
   <summary>Lihat angka dan sumber per tahun</summary>
   <div className="history-scroll"><table><thead><tr><th>Tahun</th><th>Penerimaan</th><th>Sumber</th></tr></thead>
    <tbody>{report.years.map((entry:{year:string;incoming:number})=><tr key={entry.year}><th><button type="button" aria-pressed={year===entry.year} onClick={()=>{setYear(entry.year);setProject('');}}>{entry.year}</button></th><td>{money(entry.incoming)}</td><td>{entry.year<'2022'?'Histori proyek':'Mutasi rekening'}</td></tr>)}</tbody>
   </table></div>
  </details>
  <h3>Rincian per donor</h3>
  <div className="history-scroll"><table><thead><tr><th scope="col">Donor</th><th scope="col">Penerimaan</th><th scope="col">Jumlah</th></tr></thead>
   <tbody>{report.donors.map((entry:{label:string;incoming:number;count:number})=><tr key={entry.label}><th><a href={details(entry.label)}>{entry.label}</a></th><td>{money(entry.incoming)}</td><td>{entry.count}</td></tr>)}
   {!report.donors.length&&<tr><td colSpan={3}>Belum ada penerimaan proyek teridentifikasi pada periode ini.</td></tr>}</tbody>
  </table></div>
  <p className="history-note project-receipts-note">Histori 2020–2021 berasal dari rekap penerimaan proyek. Mulai 2022, nilai penerimaan mengikuti mutasi rekening.</p>
  {!full&&<a className="project-receipts-link" href="/finance/project-income">Buka laporan penerimaan proyek →</a>}
  {full&&<section id="project-receipt-transactions" className="history-transactions">
   <h3>Rincian penerimaan{project?' · '+project:''}</h3>
   {project&&<button type="button" onClick={()=>setProject('')}>Semua donor</button>}
   <div className="history-scroll"><table><thead><tr><th>Tahun</th><th>Proyek</th><th>Tanggal</th><th>Uraian / referensi</th><th>Penerimaan</th></tr></thead>
    <tbody>{transactions.map(row=><tr key={row.id}><td>{row.year}</td><th>{row.project}</th><td>{row.rawDate||'—'}</td><td>{business.some(b=>b.id===row.id)?<a href={'/finance/journal/pekanbaru#'+encodeURIComponent(row.id)}>{row.description}</a>:row.description}{row.reference&&<small>{row.year<'2022'?'Baris histori ':'Referensi '}{row.reference}</small>}</td><td>{money(row.credit)}</td></tr>)}</tbody>
   </table></div>
   {!transactions.length&&<p>Tidak ada penerimaan untuk pilihan ini.</p>}
  </section>}
  {full&&canEdit&&<details><summary>Perbarui histori penerimaan 2020–2025</summary>
   <form onSubmit={saveHistory}><label>Data histori (JSON)<textarea rows={5} value={input} onChange={event=>setInput(event.target.value)} required/></label>
    <button disabled={saving}>{saving?'Menyimpan…':'Simpan histori'}</button><p role="status">{message}</p>
   </form>
  </details>}
 </section>;
}

export function ProjectIncomeReport(){
 return <main className="yg-history"><header className="history-header"><a className="history-back" href="/finance">← Ringkasan keuangan</a></header><ProjectIncomeSummary full/></main>;
}

export default function HistoryReport(){
 const source=useLiveBankHistory(baselineHistory);
 const [year,setYear]=useState(''),[project,setProject]=useState(''),[kind,setKind]=useState(''),[direction,setDirection]=useState(''),[group,setGroup]=useState('category'),[breakdownBy,setBreakdownBy]=useState('category'),[search,setSearch]=useState(''),[from,setFrom]=useState(''),[to,setTo]=useState(''),[page,setPage]=useState(1);
 const [projectIncomeOnly,setProjectIncomeOnly]=useState(false);
 useEffect(()=>{
  const query=new URLSearchParams(window.location.search);
  if(query.get('projectIncome')!=='1')return;
  setProjectIncomeOnly(true);
  setYear(query.get('year')||'');
  setProject(query.get('project')||'');
  setDirection('in');
  setGroup('project');
  setBreakdownBy('project');
 },[]);
 const chartRows=useMemo(()=>source.rows.filter(r=>(!projectIncomeOnly||r.projectIncome)&&(!project||r.project===project)&&(!kind||r.category===kind)&&(!from||(!!r.date&&!r.dateIssue&&r.date>=from))&&(!to||(!!r.date&&!r.dateIssue&&r.date<=to))&&(!direction||(direction==='in'?r.credit>0:r.debit>0))&&(!search||[r.description,r.reference,r.project,r.category].join(' ').toLowerCase().includes(search.toLowerCase()))),[source,projectIncomeOnly,project,kind,direction,search,from,to]);
 const rows=useMemo(()=>chartRows.filter(r=>!year||r.year===year),[chartRows,year]);
 const groups=useMemo(()=>summarize(rows,group),[rows,group]),incoming=rows.reduce((n,r)=>n+r.credit,0),outgoing=rows.reduce((n,r)=>n+r.debit,0),projects=[...new Set(source.rows.map(r=>r.project))].sort(),categories=[...new Set(source.rows.map(r=>r.category))].sort(),count=new Set(rows.map(r=>r.id.split(':').slice(0,2).join(':'))).size,pages=Math.max(1,Math.ceil(rows.length/40)),currentPage=Math.min(page,pages);
 const change=(setter:any)=>(event:any)=>{setter(event.target.value);setPage(1);};
 return <main className="yg-history"><header className="history-header"><div><a href="/finance" className="history-back">← Ringkasan keuangan</a><p className="history-eyebrow">LAPORAN KEUANGAN</p><h1>{projectIncomeOnly?'Penerimaan proyek':'Penerimaan & pengeluaran'}</h1><p>Arsip {source.coverage[0].year}–{source.coverage.at(-1)?.year} · seluruh periode tercatat</p></div><div className="history-actions"><button onClick={()=>download('ringkasan-keuangan.csv',[['Kelompok','Penerimaan (Rp)','Pengeluaran (Rp)','Arus kas bersih (Rp)','Transaksi'],...groups.map((r:any)=>[r.label,(r.incoming/100).toFixed(2),(r.outgoing/100).toFixed(2),(r.net/100).toFixed(2),r.count])])}>Unduh ringkasan CSV</button><button onClick={()=>window.print()}>Cetak ringkasan / PDF</button></div></header>
 <p className="history-note">Filter: {year||'Seluruh tahun'} · {project||'Semua proyek dan pos'} · {kind||'Semua jenis transaksi'} · {direction==='in'?'Penerimaan':direction==='out'?'Pengeluaran':'Masuk dan keluar'}{from?' · dari '+date(from):''}{to?' · sampai '+date(to):''}{search?' · pencarian: '+search:''}</p>
 <section className="history-coverage"><h2>Cakupan laporan</h2><p>Arus kas masuk dan keluar berdasarkan mutasi rekening. Saldo awal, alokasi antarpos, dan realisasi PJUM tidak ditambahkan sebagai transaksi kas baru. Pencairan UM merupakan kas keluar; rincian penggunaannya tetap tersedia di UM & PJUM.</p><details><summary>Saldo dan rekonsiliasi per tahun</summary><div className="history-scroll"><table><thead><tr><th>Tahun</th><th>Periode mutasi</th><th>Transaksi</th><th>Saldo awal</th><th>Penerimaan</th><th>Pengeluaran</th><th>Saldo akhir bank</th><th>Selisih hitung</th></tr></thead><tbody>{source.coverage.map((c:any)=><tr key={c.year}><th>{c.year}</th><td>{date(c.from)} – {date(c.to)}{c.uncertainDates>0&&<small>{c.uncertainDates} tanggal perlu verifikasi</small>}</td><td>{c.transactions}</td><td>{money(c.opening)}</td><td>{money(c.incoming)}</td><td>{money(c.outgoing)}</td><td>{money(c.ending)}</td><td>{money(c.difference)}{c.carryDifference?<> · selisih antarperiode {money(c.carryDifference)}</>:null}</td></tr>)}</tbody></table></div></details>{source.coverage.some((c:any)=>Math.abs(c.difference)>1||Math.abs(c.carryDifference||0)>1)&&<p className="history-warning">Terdapat selisih pada sumber historis. Rinciannya ditampilkan pada rekonsiliasi per tahun; nilai sumber tetap dipertahankan.</p>}</section>
 {source.coverage.some((c:any)=>c.uncertainDates>0)&&<p className="history-warning">Beberapa tanggal pada arsip lama perlu verifikasi. Transaksinya tetap termasuk dalam total dan tahun sumber. Filter rentang tanggal hanya mencakup tanggal yang teridentifikasi.</p>}
 <section className="history-filters" aria-label="Filter laporan"><label>Tahun<select value={year} onChange={change(setYear)}><option value="">Seluruh tahun</option>{source.coverage.map(c=><option key={c.year}>{c.year}</option>)}</select></label><label>Proyek / pos dana<select value={project} onChange={change(setProject)}><option value="">Semua proyek dan pos</option>{projects.map(p=><option key={p}>{p}</option>)}</select></label><label>Jenis transaksi<select value={kind} onChange={change(setKind)}><option value="">Semua jenis</option>{categories.map(p=><option key={p}>{p}</option>)}</select></label><label>Arus kas<select value={direction} onChange={change(setDirection)}><option value="">Masuk dan keluar</option><option value="in">Penerimaan</option><option value="out">Pengeluaran</option></select></label><label>Dari tanggal<input type="date" value={from} onChange={change(setFrom)}/></label><label>Sampai tanggal<input type="date" value={to} onChange={change(setTo)}/></label><label className="history-search">Cari transaksi<input type="search" placeholder="Uraian atau referensi" value={search} onChange={change(setSearch)}/></label><button onClick={()=>{setYear('');setProject('');setKind('');setDirection('');setFrom('');setTo('');setSearch('');setProjectIncomeOnly(false);setPage(1);}}>Hapus filter</button></section>
 {from&&to&&from>to&&<p role="alert" className="history-warning">Tanggal awal harus sebelum tanggal akhir.</p>}
 <section className="history-metrics" aria-label="Ringkasan sesuai filter"><article><span>Total penerimaan</span><strong>{money(incoming)}</strong></article><article><span>Total pengeluaran</span><strong>{money(outgoing)}</strong></article><article><span>Arus kas bersih</span><strong>{money(incoming-outgoing)}</strong></article><article><span>Transaksi bank</span><strong>{count}</strong><small>{rows.length!==count?'Beberapa transaksi memiliki lebih dari satu alokasi.':'Sesuai filter terpilih'}</small></article></section>
 <AnnualChart rows={chartRows} selected={year} onSelect={value=>{setYear(value);setPage(1);}}/>
 <section className="history-panel"><div className="history-section-title"><div><p className="history-eyebrow">RINCIAN ARUS KAS</p><h2>Rincian penerimaan dan pengeluaran</h2></div><label>Rincian berdasarkan<select value={breakdownBy} onChange={change(setBreakdownBy)}><option value="category">Jenis transaksi</option><option value="project">Proyek / pos dana</option></select></label></div><p className="history-note">Mengikuti tahun dan seluruh filter terpilih. Klik nama kelompok untuk membuka uraian, tanggal, dan bukti transaksi.</p><CashBreakdown rows={rows} group={breakdownBy} onSelect={(label,flow)=>{if(breakdownBy==='project')setProject(label);else setKind(label);setDirection(flow);setPage(1);}}/><p className="history-note">Penerimaan kas mencakup dana proyek, donasi, pengembalian UM, pelunasan piutang, serta penerimaan lain sesuai sumber. Pencairan UM merupakan transfer dana kegiatan; rincian realisasinya tersedia pada UM &amp; PJUM dan tidak dihitung lagi sebagai pengeluaran kas baru. Pos yang belum jelas tetap ditandai “perlu klasifikasi”.</p></section>
 <section className="history-panel"><div className="history-section-title"><h2>Ringkasan menurut kelompok</h2><label>Kelompokkan berdasarkan<select value={group} onChange={change(setGroup)}><option value="category">Jenis transaksi</option><option value="project">Proyek / pos dana</option><option value="year">Tahun</option><option value="month">Bulan</option></select></label></div><div className="history-scroll"><table><thead><tr><th>Kelompok</th><th>Transaksi</th><th>Penerimaan</th><th>Pengeluaran</th><th>Arus kas bersih</th></tr></thead><tbody>{groups.map((r:any)=><tr key={r.label}><th>{r.label}</th><td>{r.count}</td><td>{money(r.incoming)}</td><td>{money(r.outgoing)}</td><td>{money(r.net)}</td></tr>)}{!rows.length&&<tr><td colSpan={5}>Tidak ada transaksi sesuai filter.</td></tr>}</tbody><tfoot><tr><th>Total</th><td>{count}</td><td>{money(incoming)}</td><td>{money(outgoing)}</td><td>{money(incoming-outgoing)}</td></tr></tfoot></table></div><p className="history-note">Kelompok mengikuti label dan alokasi pada sumber. Transaksi yang belum cukup jelas tetap masuk dalam total dan ditandai untuk klasifikasi. Total jumlah transaksi antarkelompok dapat beririsan bila satu transaksi memiliki beberapa alokasi.</p></section>
 <section id="history-transactions" className="history-panel history-transactions"><div className="history-section-title"><h2>Rincian transaksi</h2><button onClick={()=>download('rincian-transaksi-keuangan.csv',[['Tanggal','Proyek / pos','Jenis','Uraian','Referensi','Penerimaan (Rp)','Pengeluaran (Rp)','Tahun arsip','Status tanggal'],...rows.map(r=>[r.date||r.rawDate,r.project,r.category,r.description,r.reference,(r.credit/100).toFixed(2),(r.debit/100).toFixed(2),r.year,r.dateIssue||'Teridentifikasi'])])}>Unduh rincian CSV</button></div><div className="history-scroll"><table><thead><tr><th>Tanggal</th><th>Proyek / pos dana</th><th>Jenis</th><th>Uraian / referensi</th><th>Penerimaan</th><th>Pengeluaran</th></tr></thead><tbody>{rows.slice((currentPage-1)*40,currentPage*40).map(r=><tr key={r.id}><td>{r.date?date(r.date):r.rawDate||'Tanggal belum pasti'}{r.dateIssue&&<small>{r.dateIssue} · arsip {r.year}</small>}</td><td>{r.project}</td><td>{r.category}</td><td>{r.description}<small>{r.reference}</small>{r.evidence.map((e:any,i:number)=><a key={i} href={e.url} target="_blank" rel="noopener noreferrer">{e.label||'Bukti'} ↗</a>)}</td><td>{money(r.credit)}</td><td>{money(r.debit)}</td></tr>)}</tbody></table></div><div className="history-pagination"><span>Halaman {currentPage} dari {pages} · {rows.length} baris alokasi</span><button disabled={currentPage===1} onClick={()=>setPage(currentPage-1)}>Sebelumnya</button><button disabled={currentPage===pages} onClick={()=>setPage(currentPage+1)}>Berikutnya</button></div></section>
 </main>;
}
