'use client';
import {createContext,useContext,useState,type ReactNode} from 'react';
import {useRegisterFeed} from './live-bank';
import {availableCash} from './available-cash.js';

type Part={bucket:string;amount:number};
type Entry={reference?:string;index:number;date:string;description:string;debit:number;credit:number;allocations:Part[];bankAllocations?:Part[]};
type StaffLine={id:string;name:string;wage:number;position:number;opening:number;allocation:number;paid:number;usage:number;due:number;thr:number;review:boolean;free:number;through:string|null;end?:string};
type StaffPlan={month:string;rows:StaffLine[];obligation:number;reserve:number;free:number};
type Audit={gap:number|null;book:number|null;count:number;remaining:number;transfers:{from:string;value:number}[];problems:string[]};
type Snapshot={allocationReady?:boolean;pekanbaruBalance?:number;reviewIndex?:Record<string,string>|null;evidenceCounts?:Record<string,number>|null;pekanbaruPending?:number;combinedBank?:number;pekanbaruDate?:string;pekanbaruCount?:number;extraSaving?:{date:string;description:string;source:string;amount:number}[];audit?:Audit|null;payroll?:StaffPlan|null;entries:Entry[];transactionCount:number;bankClosing:number;asOf:string;staffAdvance:number;generalSaving:number;salaryReserve:number;pendingStaffCash:number;projectCash:number;projects:{balance:number;bookedAdvance?:number;fundAdvance?:number;fundReview?:boolean;name?:string;key?:string}[]};
export const SavingContext=createContext<Snapshot|null>(null);
export function useSavingSnapshot(){
 return useRegisterFeed<Snapshot|null>('/finance/bank/api?view=saving-detail',null,true);
}
const fmt=new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',minimumFractionDigits:2});
const money=(v:number)=>fmt.format(v);
export function LiveSaving({children}:{children:ReactNode}){
 const data=useContext(SavingContext);
 const [search,setSearch]=useState('');
 const archive=<details><summary>Arsip perhitungan saat penerbitan · saldo historis</summary>{children}</details>;
 if(!data)return <><p role="status">Menunggu register Mandiri. <a href="/finance/bank">Buka lembar kas</a></p>{archive}</>;
 const cash=availableCash(data,data.projects);
 const mainRows=data.entries.map(e=>({...e,sen:(e.bankAllocations??e.allocations??[]).reduce((sum,a)=>a.bucket==='YG'?sum+Math.round(a.amount*100):sum,0)}))
 .filter(e=>e.sen&&String(e.description).toLowerCase().includes(search.trim().toLowerCase())).reverse();
 const rows=[...(data.extraSaving??[]).filter(r=>r.description.toLowerCase().includes(search.trim().toLowerCase())).map(r=>({index:r.source,description:r.description,date:r.date,sen:Math.round(r.amount*100)})).reverse(),...mainRows];
 const incoming=rows.reduce((s,e)=>s+Math.max(0,e.sen),0);
 const outgoing=rows.reduce((s,e)=>s+Math.max(0,-e.sen),0);
 return <div style={{minWidth:0,overflowWrap:'anywhere'}}>
 <h2>Saving umum YG tersedia</h2><strong>{money(cash.generalAvailable)}</strong>
 <p>Bintaro per {data.asOf} · {data.transactionCount} mutasi {data.pekanbaruDate&&<> · Pekanbaru per {data.pekanbaruDate} · {data.pekanbaruCount} mutasi</>} · <a href="/finance/journal?view=rekonsiliasi-bank&mutasi=semua">Periksa jurnal</a></p>
 <p>Talangan proyek belum kembali {money(cash.projectAdvance)}. Saldo tersedia sudah memperhitungkan transfer talangan yang dibukukan.</p>
 {Math.round(cash.totalCash*100)!==Math.round((data.combinedBank??data.bankClosing)*100)&&<p role="alert">Periksa selisih alokasi terhadap saldo Mandiri.</p>}
 <details open><summary>Talangan per proyek</summary>
 {data.projects.map(p=>{
  const amount=(Math.max(0,Math.round(-100*p.balance),Math.round(100*(p.fundAdvance??0)))+Math.round(100*(p.bookedAdvance??0)))/100;
  return amount||p.fundReview?<p key={p.key}>{p.name||p.key} · {money(amount)} {p.fundReview?'· Periksa klasifikasi dana':''}</p>:null;
 })}
 <small>Sudah diperhitungkan dalam saldo tersedia. Pengembalian talangan mengikuti penerimaan pada dana yang sama.</small></details>
 <h3>Mutasi bank Saving Umum</h3>
 <p>Alokasi internal memengaruhi saldo tersedia secara terpisah. PJUM tidak menambah pengeluaran bank.</p>
 <label>Cari uraian <input type="search" style={{maxWidth:'100%'}} value={search} onChange={e=>setSearch(e.target.value)}/></label>
 <p>{rows.length} mutasi · Masuk {money(incoming/100)} · Keluar {money(outgoing/100)} · Neto {money((incoming-outgoing)/100)}</p>
 {rows.map(e=><div key={e.index} style={{display:'flex',flexWrap:'wrap',gap:8,padding:'10px 0',borderBottom:'1px solid #ccdcd5'}}>
 <div style={{flex:'1 1 230px'}}><a href={typeof e.index==='string'?'/finance/journal/pekanbaru#'+encodeURIComponent(e.index):'/finance/journal?view=rekonsiliasi-bank&mutasi=semua#mutasi-'+data.asOf.slice(0,4)+':'+e.index}>{e.date}</a><br/>{e.description}</div>
 <strong>{e.sen>0?'Masuk':'Keluar'} {money(Math.abs(e.sen)/100)}</strong></div>)}
 {archive}</div>;
}

const periodLabel=(period:string)=>new Date(period+'-01T00:00:00Z').toLocaleDateString('id-ID',{month:'short',year:'numeric',timeZone:'UTC'});
const rp=(amount:number)=>money(amount).replace(/,00$/,'');
export function LiveStaffSaving(){
 const snapshot=useContext(SavingContext);
 const plan=snapshot?.payroll;
 const report=<a href="/finance/payroll/report">Laporan pembayaran dan alokasi staf ↗</a>;
 if(!snapshot||!plan)return <div role="status"><h2>Saving gaji</h2><p>{snapshot?'Rincian belum terverifikasi. Periksa akses atau rekonsiliasi pada laporan.':'Memuat alokasi terbaru…'}</p>{report}</div>;
 const columns=['Staf','Saldo aktual','Gaji / bulan','Kewajiban gaji','Cadangan THR','Sisa proyeksi','Cukup sampai'];
 return <div className="yg-staff-plan">
 <style>{`
 .yg-staff-plan{min-width:0;max-width:100%;overflow-wrap:anywhere}
 .yg-staff-plan .yg-plan-row{display:grid;grid-template-columns:1.5fr repeat(6,minmax(0,1fr));gap:8px;padding:14px 4px;border-bottom:1px solid #d4e1db;align-items:start;font-size:13px;font-variant-numeric:tabular-nums}
 .yg-staff-plan .yg-plan-row>div:not(:first-child){text-align:right}
 .yg-staff-plan .yg-plan-head{background:#e7f3ef;color:#164737;font-weight:650}
 .yg-staff-plan .yg-plan-row small{display:block;margin-top:4px}
 .yg-staff-plan .yg-plan-label{display:none}
 .yg-staff-plan summary{cursor:pointer;font-weight:650}
 @media(max-width:1080px){
 .yg-staff-plan .yg-plan-head{display:none}
 .yg-staff-plan .yg-plan-data{grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;padding:16px 4px}
 .yg-staff-plan .yg-plan-data>div:first-child{grid-column:1/-1}
 .yg-staff-plan .yg-plan-data>div:not(:first-child){text-align:left}
 .yg-staff-plan .yg-plan-label{display:block;color:#49645b;font-size:12px}
 }`}</style>
 <h2>Saving gaji tercatat</h2><strong>{rp(snapshot.salaryReserve)}</strong>
 <p>Per {snapshot.asOf} · {report}</p>
 <p>Kewajiban hingga {periodLabel(plan.month)} <b>{rp(plan.obligation)}</b> · THR <b>{rp(plan.reserve)}</b> · Sisa proyeksi <b>{rp(plan.free)}</b></p>
 <div role="table" aria-label="Ketahanan gaji per staf">
 <div role="row" className="yg-plan-row yg-plan-head">{columns.map(c=><div role="columnheader" key={c}>{c}</div>)}</div>
 {plan.rows.map(r=><div role="row" className="yg-plan-row yg-plan-data" key={r.id}>
 <div role="cell"><details><summary>{r.name}</summary><small>Awal {rp(r.opening)}<br/>Alokasi {rp(r.allocation)}<br/>Dibayar {rp(r.paid)}<br/>Penggunaan {rp(r.usage)}</small></details></div>
 {[rp(r.position),rp(r.wage),rp(r.due),rp(r.thr),rp(r.free),r.through?periodLabel(r.through):r.wage?'Belum cukup':'Tidak aktif'].map((v,i)=>
 <div role="cell" key={i}><span className="yg-plan-label">{columns[i+1]}</span>{v}
 {i===3&&r.review&&<small>Estimasi sementara</small>}
 {i===5&&r.end&&r.end===r.through&&<small>Akhir kerja</small>}</div>)}
 </div>)}</div>
 <p>Saldo aktual menjumlahkan posisi positif. Klik nama untuk rincian. Proyeksi per staf memakai gaji penuh dan asumsi THR dari Gaji Tim, tanpa memakai saving umum. Pembayaran yang sudah tercatat tidak dicadangkan lagi.</p>
 </div>;
}

export function RegisterEvidence(){
 const data=useContext(SavingContext);
 const [query,setQuery]=useState('');
 const [filter,choose]=useState('');
 const journal='/finance/journal?view=rekonsiliasi-bank&mutasi=semua';
 if(!data?.evidenceCounts)return <p><a href={journal}>Periksa bukti di register jurnal</a> · Jumlah tautan belum tersedia.</p>;
 const counts=data.evidenceCounts;
 const rows=data.entries.map(e=>{
  const id=data.asOf.slice(0,4)+':'+e.index;
  return {...e,id,count:counts[id],review:data.reviewIndex?.[id]||'Status tidak tersedia'};
 });
 const missing=rows.filter(e=>e.count===0);
 const known=rows.filter(e=>e.count>0);
 const hasMatch=(s:string)=>s.toLowerCase().includes(query.trim().toLowerCase());
 const flagged=rows.filter(e=>e.review==='Tinjau catatan'||e.review==='Versi lama');
 const results=rows.filter(e=>(!filter||filter===e.review)&&hasMatch([e.id,e.date,e.description,e.reference,e.debit,e.credit].join(' '))).reverse();
 return <section aria-label="Bukti mutasi kedua rekening" style={{padding:'12px 0',overflowWrap:'anywhere'}}>
 <strong>Bukti dan jurnal per rekening</strong>
 <p>Bintaro · {known.length} dari {rows.length} mutasi memiliki tautan. {missing.length>0&&<a href={journal+'&bukti=belum'}>{missing.length} belum tertaut.</a>} {rows.length-known.length-missing.length>0&&'Sebagian ID belum dapat dicocokkan.'}</p>
 <p><a href="/finance/journal/pekanbaru">Pekanbaru · {data.pekanbaruCount??0} mutasi</a> · {data.pekanbaruPending??0} belum tertaut ke jurnal.</p>
 <p>{data.audit&&data.audit.gap===0&&!data.audit.problems.length&&data.audit.remaining===0&&data.audit.count===known.length+(data.pekanbaruCount||0)&&known.length===rows.length&&data.pekanbaruCount&&data.pekanbaruPending===0?'Rekonsiliasi bank cocok · '+data.audit.count+' mutasi':'Periksa cakupan rekonsiliasi'} · Catatan dan tautan tidak membuktikan persetujuan isi dokumen.</p>
 {data.reviewIndex?<><p>Bintaro · {rows.filter(e=>e.review==='Ada catatan').length} dengan catatan lain · {rows.filter(e=>e.review==='Tanpa catatan').length} tanpa catatan · {flagged.length} ditandai untuk ditinjau dari teks atau versi catatan.</p>
 {flagged.map(e=><p key={e.id}><a href={journal+'&catatan='+encodeURIComponent(e.id)+'#mutasi-'+e.id}>{e.review} · {e.id} · {e.description} · {money(e.credit||e.debit)}</a></p>)}</>:<p>Catatan pemeriksaan belum tersedia.</p>}
 <details><summary>Cari bukti Bintaro dan catatan jurnal</summary>
 <label>Tanggal, uraian, nominal atau nomor cek <input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
 <label>Catatan Bintaro <select value={filter} onChange={e=>choose(e.target.value)}><option value="">Semua</option>{Array.from(new Set(rows.map(e=>e.review))).map(s=><option key={s}>{s}</option>)}</select></label>
 <p>{results.length} mutasi</p>
 {results.map(e=><div key={e.id} style={{padding:'10px 0',borderBottom:'1px solid #cadbd6'}}>
 <a href={journal+'&catatan='+encodeURIComponent(e.id)+'#mutasi-'+e.id}>{e.id} · {e.date} · {e.description}</a>
 <div>{e.credit?'Masuk':'Keluar'} {money(e.credit||e.debit)} · {e.count==null?'Periksa ID':e.count+' tautan'} · {e.review} · Buka bukti dan catatan</div>
 </div>)}</details></section>;
}

export function SavingChecks(){
 const data=useContext(SavingContext);
 const audit=data?.audit;
 if(!audit||!data)return <p role="status">Pemeriksaan saldo aktif belum tersedia. <a href="/finance/journal?view=rekonsiliasi-bank">Periksa jurnal Mandiri</a></p>;
 const ok=audit.problems.length===0&&audit.gap===0;
 const labels:Record<string,string>={YG:'Saving umum YG',ARC3:'Aramco III',SPMCLS:'SPM-CLS'};
 return <>
  <div className="recon-checks">
   <div><b>Buku Besar · 1102 + 1102.02</b><span>{audit.book===null?'Belum tersedia':money(audit.book)}</span></div>
   <div><b>Mutasi Mandiri</b><span>{audit.count} transaksi · {audit.remaining} perlu ditelusuri</span></div>
   <div><b>Rincian gaji &amp; proyek</b><span>{ok?'Cocok':'Perlu diperiksa'}</span></div>
   <div><b>Sumber aktif terhadap bank</b><span>{ok?'Cocok':'Perlu diperiksa'} · Selisih {audit.gap===null?'belum tersedia':money(audit.gap)}</span></div>
  </div>
  <RegisterEvidence />
  {!ok&&<p role="alert" className="recon-live-warning">Jangan posting otomatis. {audit.problems.join(' ')}</p>}
  {audit.transfers.length>0&&<details><summary>Alokasi internal ke staf · {money(audit.transfers.reduce((n,t)=>n+t.value,0))}</summary>
   {audit.transfers.map((t,i)=><p key={i}>{labels[t.from]||t.from} · {money(t.value)}</p>)}
   <p>Alokasi ini sudah tercakup dalam saldo dan tidak menambah mutasi Mandiri.</p>
  </details>}
 </>;
}
