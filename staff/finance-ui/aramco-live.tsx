'use client';
import {createPortal} from 'react-dom';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {archiveReceipts,combineReceipts,allocationBreakdown} from './aramco-policy';

type Row={id:string;date:string;description:string;amount:number;grant:boolean;isReturn:boolean};
type Register={closedAt?:string;pjum?:Recap|null;salary?:{value:number;date:string;items:{name:string;amount:number}[]}|null;revision?:string|null;asOf:string;opening:number;incoming:number;outgoing:number;balance:number;internal:number;closeout:number;rows:Row[]};
type Receipt={label:string;date:string;amount:number;usd:number|null;links:{href:string;label:string}[]};
type Report=Register & {allocations:{label:string;value:number}[];receipts:Receipt[];total:number;usd:number|null;contract?:number;final:boolean};
const format=new Intl.NumberFormat('id-ID',{minimumFractionDigits:2,maximumFractionDigits:2});
const rp=(v:number)=>(v<0?'−':'')+'Rp'+format.format(Math.abs(v)/100);
const usd=(v:number|null)=>v===null?'Belum lengkap':'USD '+format.format(v/100);
const date=(s:string)=>new Date(s+'T12:00:00Z').toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});

export default function AramcoLive({selection,shared=false}:{selection:ReactNode;shared?:boolean}){
 const marker=useRef<HTMLDivElement>(null);
 const [timeline,setTimeline]=useState<Element|null>(null);
 const [active,setActive]=useState(false);
 const [data,setData]=useState<Report|null>(null);
 const [message,setMessage]=useState('');
 useEffect(()=>{
  const root=marker.current?.closest('.project-dossier');
  setActive(root?.querySelector<HTMLSelectElement>('.dossier-selector select')?.value==='ARC3'&&/Proyek\s+2026/i.test(root?.querySelector('.dossier-topbar')?.textContent||''));
  const heading=root?.querySelector('.aramco-plan-heading.cash');
  setTimeline(heading&&/Proyek\s+2026/i.test(root?.querySelector('.dossier-topbar')?.textContent||'')?heading:null);
 },[selection]);
 useEffect(()=>{
  if(!active){setData(null);setMessage('');return;}
  const controller=new AbortController();
  let busy=false;
  async function refresh(){
   if(busy||document.hidden)return;
   busy=true;
   try{
    const response=await fetch('/finance/bank/api?view=arc3',{cache:'no-store',signal:controller.signal});
    if(!response.ok)throw Error();
    const register:Register=await response.json();
    const root=marker.current?.closest('.project-dossier');
    if(controller.signal.aborted||!root)return;
    const archive=archiveReceipts(root);
    setData({...register,allocations:allocationBreakdown(root,register.internal+register.closeout+(register.salary?.value||0)*100),...combineReceipts(archive,register.rows)});
    setMessage('');
   }catch{
    if(!controller.signal.aborted)setMessage('Sinkronisasi gagal. Periksa tanggal data atau buka Lembar Kas.');
   }finally{busy=false;}
  }
  refresh();
  const timer=window.setInterval(refresh,60000);
  window.addEventListener('focus',refresh);
  document.addEventListener('visibilitychange',refresh);
  return ()=>{controller.abort();clearInterval(timer);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};
 },[active]);
 useEffect(()=>{
  const root=marker.current?.closest('.project-dossier');
  if(!root||!active||!data)return;
  const values:Record<string,string>={'337.500.000':'336.000.000','1.674.750.000':'1.673.250.000','77.250.000':data.salary?'0':'75.750.000'};
  if(data.salary)Object.assign(values,{'75.750.000':'0','260.250.000':'336.000.000','1.596.306.092':'1.672.056.092'});
  function sync(){
   if(root&&data?.pjum)syncPjum(root,data.pjum);
   if(!data?.final)return;
   root?.querySelectorAll('.aramco-review-summary,.aramco-review-flags,.aramco-activity-total,.aramco-activity-card,.aramco-reconcile-strip').forEach(box=>{
    if(box.matches('.aramco-activity-card')&&!box.textContent?.includes('Project Staff'))return;
    const walker=document.createTreeWalker(box,NodeFilter.SHOW_TEXT);
    let node:Node|null;
    while((node=walker.nextNode())){
     const old=node.nodeValue||'';
     const next=old.replace(/Rp(\s*)([\d.]+)/g,(all,space,num)=>values[num]!==undefined?'Rp'+space+values[num]:all);
     if(old!==next)node.nodeValue=next;
    }
   });
  }
  sync();
  const observer=new MutationObserver(sync);observer.observe(root,{subtree:true,childList:true,characterData:true});
  return ()=>observer.disconnect();
 },[active,data]);
 return <><div hidden ref={marker}/>{active&&<>
  {data&&timeline&&createPortal(<a href="#arc-mutations" onClick={()=>{const detail=document.querySelector<HTMLDetailsElement>('#arc-mutations');if(detail)detail.open=true;}}>Riwayat mutasi per {date(data.closedAt||data.asOf)} ↗</a>,timeline)}
  {message&&<p role="alert">{message} <a href="/finance/bank">Lembar Kas</a></p>}
  {data?<LiveReport data={data} shared={shared}/>:!message&&<p role="status">Memuat Lembar Kas Aramco…</p>}
 </>}</>;
}

// Archived Mandiri 2025 worksheet. Amounts below are the ARC3 share in whole rupiah.
const movements2025:[string,string,number][]=[
 ['2025-08-29','CK 259348 · Pembibitan Sepahat dan Tanjung Kuras',-127620000],
 ['2025-09-09','CK 259349 · Pemecah gelombang (porsi kopi SPM dikecualikan)',-127920000],
 ['2025-09-11','CK 657853 · Penanaman Sepahat',-119420000],
 ['2025-10-14','Sisa UM pembibitan Sepahat',12600],
 ['2025-10-21','CK 657856 · Pertukaran pembelajaran',-79700000],
 ['2025-10-22','Sisa UM pembibitan Tanjung Kuras',210000],
 ['2025-10-22','Sisa UM pemecah gelombang',8000],
 ['2025-11-01','Sisa UM penanaman Sepahat',63008],
 ['2025-11-25','CK 496127 · Penanaman Kelapa Pati I',-123160000],
 ['2025-12-26','Sisa UM pertukaran pembelajaran',45000]
];
function Reconciliation({d}:{d:Report}){
 const prior=d.receipts.filter(r=>r.date.startsWith('2025-'));
 const first=prior.reduce((n,r)=>n+r.amount,0);
 const back=movements2025.reduce((n,r)=>n+Math.max(0,r[2])*100,0);
 const paid=movements2025.reduce((n,r)=>n-Math.min(0,r[2])*100,0);
 const refunds=d.rows.filter(r=>r.isReturn&&r.amount>0);
 const returned=refunds.reduce((n,r)=>n+r.amount,0);
 const gap=d.total-d.incoming;
 const residual=gap-first+returned;
 const valid=prior.length===1&&prior[0].date==='2025-08-20'&&first===67229682500&&d.asOf.startsWith('2026')&&d.rows.every(r=>r.date.startsWith('2026'));
 return <section>
 <h3>Rekonsiliasi pencairan dan kas</h3>
 {d.contract===10500000&&d.final&&d.usd===10450365&&d.receipts.some(r=>r.usd===1050365&&r.date==='2026-12-18')&&
 <p>Laporan akhir dan invoice 12/YG-GEC/26 mencatat realisasi {usd(d.usd)} dari pagu {usd(d.contract)}. Sisa pagu {usd(d.contract-d.usd)} tidak ditagihkan. Pembayaran sebelumnya {usd(d.usd-1050365)} dan termin final {usd(1050365)} melunasi realisasi.</p>}
 {valid?<><p>Donor 2025–2026 {rp(d.total)} dikurangi dana masuk 2026 {rp(d.incoming)} menghasilkan selisih {rp(gap)}.</p>
 <p>Termin 1 tahun 2025 {rp(first)} dikurangi {refunds.length} pengembalian UM tahun 2026 sebesar {rp(returned)}. <strong>{residual===0?'Selisih tersisa Rp0,00':'Sisa yang perlu diperiksa '+rp(residual)}</strong></p>
 <details><summary>Arus kas 2025 dan rincian pengembalian UM 2026</summary>
 <p>Januari–Juli 2025 belum ada mutasi Fase 3. Transaksi Fase 2 dipisahkan.</p>
 <ul><li>20 Agustus 2025 · Termin 1 · {rp(first)}</li>
 {movements2025.map(([day,label,value])=><li key={day+label}>{date(day)} · {label} · {rp(value*100)}</li>)}</ul>
 <p>UM keluar {rp(paid)} · Kembali {rp(back)} · Neto sebelum alokasi internal {rp(first+back-paid)}. Nilai ini tidak ditambahkan ke saldo awal register 2026. Alokasi akhir 2025 perlu dicocokkan dengan jurnal penutupan.</p>
 <h4>Pengembalian UM 2026</h4><ul>{refunds.map(r=><li key={r.id}>{date(r.date)} · {r.description} · {rp(r.amount)}</li>)}</ul>
 </details></>:<p>Periksa periode register dan arsip termin pertama sebelum membandingkan penerimaan.</p>}
 </section>;
}

function StaffAllocation({d}:{d:Report}){
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 if(!d.final||d.usd!==10450365)return null;
 const net=d.total-167205609200;
 const diff=d.balance+d.closeout-(d.salary?0:7575000000)-net;
 return <section>
 <h3>5.1 · Gaji tim proyek</h3>
 <p>Pagu dan realisasi laporan final USD 21.000 × Rp16.000 = <b>Rp336.000.000</b>. Alokasi sampai Juni 2026 Rp260.250.000.</p>
 {d.salary?<><p><strong>Sudah dibukukan ke Saving Gaji · {date(d.salary.date)}</strong> · Juli–Desember 2026 · {rp(d.salary.value*100)}</p>
 <ul>{d.salary.items.map(i=><li key={i.name}>{i.name} · {rp(i.amount*100)}</li>)}</ul><p>Sisa pagu gaji Rp0</p></>:<>
 <p>Belum dibukukan ke Saving Gaji · Rp75.750.000</p>
 {d.revision&&<details><summary>Alokasikan gaji Juli–Desember 2026</summary>
 <form onSubmit={async e=>{
 e.preventDefault();if(busy)return;
 const amounts=new FormData(e.currentTarget).getAll('amount').map(Number);
 if(amounts.reduce((n,v)=>n+v,0)!==75750000){setError('Total harus Rp75.750.000.');return;}
 setBusy(true);
 try{
 const result=await fetch('/finance/bank/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'arc-salary',revision:d.revision,amounts})});
 const body=await result.json();
 if(!result.ok||!body.saved)throw Error(body.error||body.message||'Periksa register.');
 window.location.reload();
 }catch(err){setError(String(err));setBusy(false);}
 }}>
 <p>18 Desember 2026 · 12/YG-GEC/26 · Alokasi internal tanpa mutasi bank.</p>
 {['Mulyadi','Riena Rachmatillah','Riandra Hamdani'].map(name=><label style={{display:'block',marginBottom:8}} key={name}>{name} (Rp) <input name="amount" type="number" min="1" step="1" required/></label>)}
 <button type="submit" disabled={busy}>Bukukan ke Saving Gaji</button>
 <p role="alert">{error}</p></form></details>}</>}
 <h3>Rekonsiliasi saldo setelah alokasi gaji</h3>
 <p>Penerimaan donor {rp(d.total)} dikurangi biaya kegiatan Rp1.336.056.092 dan gaji Rp336.000.000 menyisakan {rp(net)} dari perbedaan kurs dan pembulatan. Laporan memakai Rp16.000 per USD.</p>
 {diff===31000000?<p className="arc-note">Selisih Rp310.000 sesuai dengan pengembalian UM Kelapa Pati I pada 6 Januari 2026. Talangan 2025 berdasarkan arus kas Rp50.934.567, sedangkan pemulihan tercatat Rp50.624.567. Kredit Rp310.000 juga masuk ke register 2026. Periksa jurnal penutupan untuk memastikan pengembalian hanya diperhitungkan sekali.</p>:<p>Selisih register terhadap laporan {rp(diff)}. Periksa penyesuaian setelah termin final.</p>}
 </section>;
}
type Paired={approval?:{amount:number;advance:number;refund:number}|null;approvedAt?:string;keys:string[];number:string;title:string;status:string;ok:boolean;pending:number;approved:number;draft:number;open:number;url:string|null};
type Recap={requests:Paired[];review:number;draft:number;approved:number;open:number};
function syncPjum(root:Element,recap:Recap){
 const put=(el:Element|null|undefined,value:string)=>{if(el&&el.textContent!==value)el.textContent=value;};
 const money=(v:number)=>rp(v).replace(/,00$/,'');
 const matched=new Map<string,Paired[]>();
 const find=(code:string)=>matched.get(code)||recap.requests.filter(r=>r.keys.includes(code));
 for(const cell of Array.from(root.querySelectorAll('.aramco-review-summary article'))){
  const key=cell.querySelector('small');
  if(/^Realisasi PJUM terverifikasi|^PJUM disetujui · semua periode/.test(key?.textContent||'')){
   put(key,'PJUM disetujui · semua periode');
   put(cell.querySelector('strong'),money(recap.approved));
  }
  if(key?.textContent==='Total pelaksanaan terkonfirmasi')put(key,'Total pelaksanaan dilaporkan');
 }
 const done=(items:Paired[])=>items.length>0&&items.every(r=>r.ok&&!r.open);
 const label=(items:Paired[])=>done(items)?'PJUM disetujui':items.find(r=>!r.ok)?.status||'PJUM disetujui · cek penyelesaian';
 for(const card of Array.from(root.querySelectorAll('.aramco-activity-card'))){
  const code=card.querySelector('code')?.textContent?.trim()||'';
  if(code==='5.1')continue;
  const aliases=Array.from(card.querySelectorAll('.aramco-package small')).map(s=>s.textContent?.replace(/^Kode arsip:\s*/,'').trim()).filter(s=>s?.startsWith('ARC3-'));
  const rows=recap.requests.filter(r=>r.keys.includes(code)||aliases.some(a=>a&&r.keys.includes(a)));
  if(!rows.length)continue;
  matched.set(code,rows);
  const badge=card.querySelector('.activity-report-status');
  put(badge,label(rows));
  badge?.classList.toggle('good',done(rows));badge?.classList.toggle('warn',!done(rows));
  const note=card.querySelector('[data-label^="Realisasi"] small');
  if(note&&(/PJUM sementara/.test(note.textContent||'')||note.hasAttribute('data-arc-live'))){
   note.setAttribute('data-arc-live','');
   const pending=rows.reduce((sum,r)=>sum+r.pending+r.draft,0);
   put(note,pending?'Dalam proses '+money(pending):'');
  }
 }
 const flag=Array.from(root.querySelectorAll('.aramco-review-flags span')).find(e=>/PJUM sementara|PJUM dalam proses/.test(e.textContent||''));
 if(flag){
  put(flag.querySelector('small'),'PJUM dalam proses · draf dan pemeriksaan');
  put(flag.querySelector('b'),money(recap.review+recap.draft));
  flag.classList.toggle('attention',recap.review+recap.draft>0);
 }
 for(const row of Array.from(root.querySelectorAll('.aramco-plan-row'))){
  const codes=row.querySelector('code')?.textContent?.split('+').map(k=>k.trim())||[];
  if(!codes.length||codes.some(c=>!find(c).length))continue;
  const badge=row.querySelector('.aramco-plan-status');
  const complete=codes.every(c=>done(find(c)));
  put(badge,complete?'PJUM disetujui':label(codes.flatMap(find)));
  if(!codes.includes('4.2'))continue;
  put(row.querySelector('p'),codes.map(c=>c+' · '+(find(c).length?label(find(c)):'Periksa rekap UM')).join(' | '));
 }
}
function ArchiveApproval({r}:{r:Paired}){
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 if(r.approvedAt)return <small>Persetujuan Direktur {new Date(r.approvedAt).toLocaleDateString('id-ID',{timeZone:'Asia/Jakarta'})}</small>;
 const approval=r.approval;
 if(!approval)return null;
 return <details><summary>Persetujuan arsip {r.number}</summary>
 <p>UM {rp(approval.advance)} · Realisasi {rp(approval.amount)} · Pengembalian {rp(approval.refund)} · Sisa Rp0</p>
 <button type="button" disabled={busy} onClick={async()=>{
  setBusy(true);
  try{
   const res=await fetch('/finance/bank/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'approve-archive',approval})});
   const body=await res.json();
   if(!res.ok||!body.saved)throw Error(body.error||'Periksa status arsip.');
   window.dispatchEvent(new Event('focus'));
  }catch(err){setError(String(err));setBusy(false);}
 }}>Setujui PJUM {r.number} · {rp(approval.amount)}</button>
 {error&&<p role="alert">{error}</p>}</details>;
}
function ReportStatus({recap}:{recap?:Recap|null}){
 if(!recap)return <p role="alert">Status PJUM belum tersinkron. <a href="/finance/um-pjum">Periksa rekap UM &amp; PJUM</a></p>;
 return <details><summary>Status UM &amp; PJUM · {recap.requests.length} pengajuan</summary>
 <div className="yg-totals arc-status-sums"><div>Disetujui<b>{rp(recap.approved)}</b></div><div>Dalam pemeriksaan<b>{rp(recap.review)}</b></div><div>Draf<b>{rp(recap.draft)}</b></div></div>
 <div className="arc-requests">
 <div className="arc-request arc-columns" aria-hidden="true"><span>Nomor UM</span><span>Kegiatan</span><span>Status</span><span>Nilai disetujui</span></div>
 {recap.requests.map((r,i)=><article className="arc-request" key={r.number+'-'+i}>
 <a href={r.url||'/finance/um-pjum'}>{r.number}</a><span>{r.title}</span>
 <span><b className={r.ok?'arc-done':'arc-wait'}>{r.status}</b></span>
 <div className="arc-value">{rp(r.approved)}{r.pending>0&&<small>Dalam pemeriksaan {rp(r.pending)}</small>}{r.draft>0&&<small>Draf {rp(r.draft)}</small>}</div>
 <div className="arc-sign"><ArchiveApproval r={r}/></div></article>)}</div>
 </details>;
}
function LiveReport({data:d,shared}:{data:Report;shared:boolean}){

 const [panel,setPanel]=useState('summary');
 const metrics:[string,number][]=[['Saldo awal '+d.asOf.slice(0,4),d.opening],['Penerimaan donor '+d.asOf.slice(0,4),d.rows.filter(r=>r.grant).reduce((n,r)=>n+r.amount,0)],['Pengembalian UM',d.rows.filter(r=>r.isReturn).reduce((n,r)=>n+r.amount,0)],['Dana keluar '+d.asOf.slice(0,4),-d.outgoing]];
 const extra=d.incoming-metrics[1][1]-metrics[2][1];
 if(extra)metrics.push(['Penerimaan lain',extra]);
 const other=d.internal+d.closeout+(d.salary?.value||0)*100;
 if(other===-16512456700){
  metrics.push(['Gaji Januari–Juni 2026',-11450000000],['Pemulihan talangan YG',-5062456700]);
 }else for(const item of d.allocations)metrics.push([item.label,item.value]);
 if(d.salary)metrics.push(['Saving gaji Juli–Desember 2026',-d.salary.value*100]);
 if(d.closeout)metrics.push(['Pemindahan ke saving umum',-d.closeout]);
 const credits=d.rows.reduce((n,r)=>n+Math.max(0,r.amount),0);
 const debits=d.rows.reduce((n,r)=>n+Math.max(0,-r.amount),0);
 let running=d.opening;
 return <><section className="arc-register" aria-label="Arus kas Aramco Phase 3">
  {!shared&&<div className="arc-head yg-balance"><div><h3>Aramco Phase 3 {d.closeout>0&&d.balance===0&&<em>Ditutup</em>}</h3>Per {date(d.closedAt||d.asOf)}</div><div><small>Saldo proyek</small><strong>{rp(d.balance)}</strong></div></div>}
  <details><summary>Ringkasan penutupan Aramco Phase 3 · {date(d.closedAt||d.asOf)}</summary>
  <div className="yg-totals"><div>Penerimaan donor 2025–2026<b>{rp(d.total)}</b></div><div>PJUM disetujui<b>{d.pjum?rp(d.pjum.approved):'—'}</b></div><div>Transfer ke Saving Umum<b>{rp(d.closeout)}</b></div></div></details>
  <details><summary>Rincian saldo dan mutasi {d.asOf.slice(0,4)}</summary>
  <div className="arc-metrics">{metrics.map(([label,v])=><div key={label}>{label}<b>{rp(v)}</b></div>)}</div>
  <p>Mutasi bank sampai {date(d.asOf)}. Saldo mencakup alokasi internal. <a href="/finance/bank">Lembar Kas ↗</a></p></details>
  <details><summary>Penerimaan donor · {d.receipts.length} pencairan{d.final?' · Termin final diterima':''}</summary>
  <div className="arc-scroll"><table><thead><tr><th>Termin</th><th>Tanggal masuk</th><th>Nilai invoice</th><th>Kurs efektif</th><th>Rupiah diterima</th><th>Bukti</th></tr></thead>
   <tbody>{d.receipts.map((r,i)=><tr key={i}><th>{r.label}</th><td data-label="Tanggal">{date(r.date)}</td><td data-label="Invoice">{usd(r.usd)}</td><td data-label="Kurs">{r.usd?rp(r.amount*100/r.usd):'—'}</td><td data-label="Diterima">{rp(r.amount)}</td>
    <td>{r.links.map((link,j)=><a key={j} href={link.href} target="_blank" rel="noreferrer">{link.label} </a>)}{!r.links.length&&<a href="/finance/bank">Lembar Kas ↗</a>}</td></tr>)}</tbody>
   <tfoot><tr><th colSpan={2}>Total diterima</th><td data-label="Total USD">{usd(d.usd)}</td><td data-label="Kurs rata-rata">{d.usd?rp(d.total*100/d.usd):'—'}</td><td data-label="Total rupiah">{rp(d.total)}</td><td/></tr></tfoot>
  </table></div>
  {d.contract&&d.usd!==null&&<p>Nilai kontrak {usd(d.contract)} · Selisih terhadap pagu {usd(d.contract-d.usd)}</p>}
  {d.usd===null&&<p>Nilai USD menunggu pencocokan invoice di jurnal.</p>}
  </details><ReportStatus recap={d.pjum}/><details><summary>Alokasi gaji dan rekonsiliasi biaya</summary><StaffAllocation d={d}/></details><details><summary>Rekonsiliasi penerimaan lintas tahun</summary><Reconciliation d={d}/></details>
  <details id="arc-mutations"><summary>Riwayat mutasi dan alokasi dana · {d.rows.length} transaksi</summary>
   <div className="arc-scroll"><table><thead><tr><th>Tanggal</th><th>Uraian</th><th>Masuk</th><th>Keluar</th><th>Saldo sebelum alokasi</th></tr></thead>
    <tbody>{d.rows.map(row=>{
     running+=row.amount;
     return <tr key={row.id}><td>{date(row.date)}</td><td>{row.isReturn?'Pengembalian UM · ':''}{row.description}</td><td data-label="Masuk">{row.amount>0?rp(row.amount):'—'}</td><td data-label="Keluar">{row.amount<0?rp(-row.amount):'—'}</td><td data-label="Saldo sebelum alokasi">{rp(running)}</td></tr>;
    })}</tbody>
    <tfoot><tr><th colSpan={2}>Alokasi internal termasuk pemindahan</th><td>{d.internal>0?rp(d.internal):'—'}</td><td>{d.internal<0?rp(-d.internal):'—'}</td><td>{rp(d.balance)}</td></tr></tfoot>
   </table></div>
   {(credits!==d.incoming||debits!==d.outgoing)&&<p role="alert">Rincian alokasi mutasi berbeda dari total register. Periksa Lembar Kas.</p>}
  </details>
  <style>{`
   .project-dossier>.arc-register~header,.project-dossier>.arc-register~.dossier-rollforward,
   .project-dossier>.arc-register~.linked-project-status,.project-dossier>.arc-register~.funding-history,
   .project-dossier>.arc-register~.aramco-cash-timeline .aramco-cash-timeline-heading>span,
   .project-dossier>.arc-register~.aramco-cash-timeline .aramco-contract-controls>.payment,
   .project-dossier>.arc-register~.aramco-cash-timeline>.aramco-plan-heading.cash~:not(.aramco-cash-rule){display:none!important}
   .arc-register{min-width:0;max-width:100%;background:white;border:1px solid #d4e3dd;border-radius:14px;padding:16px;color:#183f36;box-sizing:border-box}
   .arc-register a{color:#07634c;display:inline-block;margin-right:.5em}
   .arc-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:14px;background:#e4f5ec;border-radius:10px}
   .arc-head strong{font-size:clamp(16px,3vw,24px)}
   .arc-metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(180px,100%),1fr));gap:12px;margin:16px 0}
   .arc-register .arc-metrics{grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr));gap:8px}
   .arc-metrics>div{background:#f5f8f7;padding:12px;border-radius:10px;font-size:13px;color:#45645c}
   .arc-register .arc-metrics b{display:block;font-size:16px;color:#163c34;margin-top:5px;font-variant-numeric:tabular-nums}
   .arc-register h3{font-size:17px;margin:22px 0 8px}
   .arc-register p,.arc-register li{line-height:1.55;overflow-wrap:anywhere}
   .arc-register .arc-scroll td:nth-last-child(2),.arc-register .arc-scroll td:nth-child(3),.arc-register .arc-scroll td:nth-child(4){text-align:right;font-variant-numeric:tabular-nums}
   .arc-register .arc-note{background:#fff6df;padding:12px;border-radius:8px;color:#69470f}
   @media(max-width:640px){
    .arc-register{padding:10px}
    .arc-register .arc-scroll table,.arc-register .arc-scroll tbody,.arc-register .arc-scroll tfoot{display:block;min-width:0}
    .arc-register .arc-scroll thead{display:none}
    .arc-register .arc-scroll tr{display:block;padding:8px;border-bottom:1px solid #dce5e1}
    .arc-register .arc-scroll tr>*{display:block;text-align:left!important;min-width:0!important;white-space:normal;overflow-wrap:anywhere;border:none;padding:4px}
    .arc-register .arc-scroll td[data-label]::before{content:attr(data-label);display:block;color:#526f65;font-size:12px}
   }
   .arc-register summary{cursor:pointer;font-weight:700;margin:16px 0}
   .arc-scroll{overflow:auto;max-width:100%}.arc-register table{width:100%;border-collapse:collapse;font-size:14px}
   .arc-register td,.arc-register th{border-bottom:1px solid #dce5e1;padding:10px;text-align:left;white-space:nowrap}
   .arc-register details td:nth-child(2){white-space:normal;min-width:180px;overflow-wrap:anywhere}
   .arc-register tfoot,.arc-register thead{background:#edf6f1;font-weight:700}

.arc-register .arc-requests{border:1px solid #d8e6e0;border-radius:10px;overflow:hidden;margin:12px 0 18px}
.arc-register .arc-request{display:grid;grid-template-columns:minmax(110px,1fr) minmax(160px,2.6fr) minmax(130px,1.2fr) minmax(155px,1.3fr);align-items:center;gap:4px 14px;padding:12px 15px;font-size:14px;line-height:1.4;color:#183d35;background:white;border-bottom:1px solid #e1ebe6;overflow-wrap:anywhere}
.arc-register article.arc-request:hover{background:#f5faf8}
.arc-request a{color:#096650;font-weight:700;text-underline-offset:3px}
.arc-request .arc-value,.arc-columns span:last-child{text-align:right;font-weight:700}
.arc-value small{display:block;font-weight:500}
.arc-register .arc-columns{background:#edf5f2;color:#42635a;font-size:12px;font-weight:700}
.arc-sign{grid-column:2/-1;color:#527067}
.arc-sign:empty{display:none}
.arc-done,.arc-wait{display:inline-block;font-size:12px;line-height:1.4;padding:4px 9px;border-radius:12px;color:#085941;background:#def5ea}
.arc-wait{color:#794509;background:#fff1d6}
.yg-cash-view .arc-register>details[open]>summary{color:#075b48;background:#edf7f2;padding-inline:10px;border-radius:7px}
.arc-panels{display:flex;gap:6px;flex-wrap:wrap;margin:14px 0 8px}
.arc-panels button{border:1px solid #ccdcd6;border-radius:8px;background:white;color:#215949;font-family:inherit;font-weight:600;font-size:14px;padding:10px 16px;cursor:pointer}
.arc-panels button[aria-pressed=true]{background:#105949;color:white}
.project-dossier:has(>.arc-panels:not([data-panel=activity]))>.aramco-activity-review,
.project-dossier:has(>.arc-panels:not([data-panel=plan]))>.aramco-cash-timeline,
.project-dossier:has(>.arc-panels[data-panel=plan])>:is(.aramco-period-filter,.dossier-period-result,.aramco-review-summary,.aramco-review-flags){display:none!important}
.yg-cash-view>.aramco-review-summary,.yg-cash-view>.aramco-review-flags{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:8px!important;margin:10px 0!important}
.yg-cash-view>.aramco-review-flags{grid-template-columns:repeat(4,minmax(0,1fr))!important}
.yg-cash-view>.aramco-review-summary article,.yg-cash-view>.aramco-review-flags span{border:1px solid #dce8e2!important;background:#f6faf8!important;color:#184a3f!important;padding:12px!important;border-radius:9px!important;display:flex!important;flex-direction:column;justify-content:space-between;gap:5px}
.yg-cash-view :is(.aramco-review-summary,.aramco-review-flags) small{font-size:13px!important;line-height:1.4;color:#44635b!important}
.yg-cash-view :is(.aramco-review-summary strong,.aramco-review-flags b){font-size:17px!important;color:#123e34!important}
.yg-cash-view .aramco-activity-card,.yg-cash-view article.aramco-plan-row{border:0!important;border-bottom:1px solid #dce8e2!important;border-radius:0!important;box-shadow:none!important;margin:0!important;padding-block:12px!important;line-height:1.45}
.yg-cash-view :is(.aramco-activity-card,.aramco-plan-row):hover{background:#f2f8f5}
.yg-cash-view .aramco-activity-main code,.yg-cash-view .aramco-plan-row code{color:#135b4c;background:#e5f2ec;border-radius:5px;padding:2px 5px}
.yg-cash-view .aramco-document-review>summary{font-size:12px;cursor:pointer;line-height:1.4}
@media(max-width:900px){
.arc-register .arc-columns{display:none}
.arc-register article.arc-request{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:7px;padding:12px}
.arc-request>span:nth-child(2){grid-column:1/-1;grid-row:2;font-weight:600}
.arc-request>span:nth-child(3){grid-column:2;grid-row:1;text-align:right}
.arc-request .arc-value,.arc-sign{grid-column:1/-1;text-align:left}
.arc-request .arc-value:before{content:'Disetujui ';font-weight:400;color:#527067}
.yg-cash-view>.aramco-review-summary,.yg-cash-view>.aramco-review-flags{grid-template-columns:repeat(auto-fit,minmax(min(165px,100%),1fr))!important}
.arc-panels button{flex:1 1 auto;padding:9px;font-size:13px}
}
  `}</style>
 </section>
 <div className="arc-panels" role="group" aria-label="Tampilan pelaksanaan" data-panel={panel}>
 {Object.entries({summary:'Ringkasan',activity:'Rincian kegiatan',plan:'Jadwal dan tindak lanjut'}).map(([id,title])=><button key={id} type="button" aria-pressed={panel===id} onClick={()=>setPanel(id)}>{title}</button>)}
 </div></>;
}
