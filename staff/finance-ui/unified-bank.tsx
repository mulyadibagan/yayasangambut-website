'use client';
import {Fragment,useEffect,useState,useRef} from 'react';
const states={complete:'Bukti lengkap',waiting:'Menunggu rekening koran',admin:'Selisih administratif',pending:'Perlu diperiksa',queue:'Mengantre'};
type Review={state?:keyof typeof states,issue?:string,support?:string,journals?:string[],partial?:boolean,reviewed?:string,monthly?:boolean,statement?:boolean,receipt?:boolean,recheck?:boolean,candidateCount?:number,gmail?:string,status:string,confirmed?:boolean,checked?:number,errors?:string[],hits?:{url:string,source:string,name?:string,reading?:string}[]};
function Evidence({item}:{item:Review|undefined}){
 if(!item)return null;
 return <details className="yg-proof" data-ok={!!item.confirmed}>
  <summary>{item.support?'Bukti ditelaah · '+item.support:item.reviewed?'Bukti bank diperiksa manual':item.partial?'Rekening koran cocok':item.status}</summary>
  {item.support&&<p>Telaah 24 Des 2026 · tautan sumber, mutasi, jurnal dan alokasi kas cocok. Isi file mengacu pada tanggal telaah.</p>}
  {!!item.journals?.length&&<p>Jurnal · {item.journals.join(' · ')}</p>}
  {(item.support||item.reviewed||item.partial)&&<p>Pemeriksaan otomatis · {item.status}</p>}
  {item.recheck&&<p>Pemeriksaan ulang terjadwal</p>}
  {item.statement&&<p>{item.partial?'Rekening koran Bintaro 1–18 Des 2026 · delapan mutasi cocok':item.monthly?'Cocok dengan rekening koran Bintaro yang diperiksa 24 Des 2026 · tanggal, jam, debit, kredit dan saldo sebulan penuh':'Baris rekening koran cocok'}</p>}
  {item.reviewed&&<p>Bukti bank diperiksa manual 24 Des 2026 · {item.reviewed}</p>}
  {item.receipt&&<p>Struk terverifikasi</p>}
  {(item.candidateCount??0)>5&&<p>Menampilkan 5 dari {item.candidateCount} kandidat. Periksa dokumen lainnya.</p>}
  <small>{item.checked?new Date(item.checked).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})+' WIB':'Antrean berjalan setiap 5 menit.'}</small>
  {!!item.errors?.length&&<p>Pencarian terbatas · {item.errors.join(', ')}</p>}
  {item.gmail&&<div><a href={item.gmail} target="_blank" rel="noopener noreferrer">Telusuri riwayat Gmail</a></div>}
  {item.hits?.map((h,i)=><div key={h.url}><a href={h.url} target="_blank" rel="noopener noreferrer">{h.source} · {h.name||i+1}</a>{h.reading&&<div>{h.reading}</div>}</div>)}
 </details>
}
function Inspect({id}:{id:string}){
 const [result,set]=useState<Review|null>(null),[busy,wait]=useState(false);
 async function run(){
  wait(true);
  try{
   const r=await fetch('/finance/bank/api?view=unified&inspect='+encodeURIComponent(id),{cache:'no-store'});
   if(!r.ok)throw Error();
   set(await r.json());
  }catch{set({status:'Pencarian gagal. Coba lagi.',checked:Date.now()})}
  finally{wait(false)}
 }
 return <div style={{marginTop:6}}><button type="button" disabled={busy} onClick={run}>{busy?'Mencari…':'Cari bukti'}</button>
 {result&&<div aria-live="polite"><small>Pratinjau Gmail dan Drive · tanpa menyimpan</small><Evidence item={result}/></div>}</div>
}
type Row={review?:Review,account:string,id:string,date:string,time:string,reference:string,description:string,incoming:number,outgoing:number,balance:number,projects:string[],allocations?:[string,number][],source?:string,pair?:string,status:string,evidence?:number};
const names:Record<string,string>={ALL:'Semua Rekening',BTR:'Bintaro •8440',PKU:'Pekanbaru •9894',TR:'Transfer Internal'};
const money=(n:number)=>'Rp '+(n/100).toLocaleString('id-ID',{minimumFractionDigits:2,maximumFractionDigits:2});
const flow=(r:Row)=>r.incoming-r.outgoing;
const total=(rows:Row[],fn:(r:Row)=>number)=>rows.reduce((n,r)=>n+fn(r),0);
export default function UnifiedBank(){
 const [detail,expand]=useState('');
 const [year,setYear]=useState(''),[month,setMonth]=useState('');
 useEffect(()=>{
  const requestedYear=new URLSearchParams(location.search).get('year');if(requestedYear&&/^20\d{2}$/.test(requestedYear))calendar(requestedYear,'');
  const readTab=()=>{const k=new URLSearchParams(location.search).get('rekening');choose(k&&Object.prototype.hasOwnProperty.call(names,k)?k:'ALL')};
  readTab();window.addEventListener('popstate',readTab);return ()=>window.removeEventListener('popstate',readTab);
 },[]);
 const anchor=useRef<HTMLDivElement>(null);
 const [canInspect,allow]=useState(false);
 const [proof,setProof]=useState('');
 const [archive,skip]=useState(false);
 const [checks,audit]=useState<Record<string,number|null>>({});
 const [data,set]=useState<Row[]|null>(null),[error,fail]=useState(false),[version,reload]=useState(0);
 const [tab,choose]=useState('ALL'),[start,from]=useState(''),[end,to]=useState(''),[query,search]=useState(''),[project,pick]=useState(''),[kind,type]=useState(''),[status,check]=useState('');
 useEffect(()=>{
  if(anchor.current?.closest('.multi-year')){skip(true);return}
  const controller=new AbortController();
  if(!version&&window.location.hash==='#bukti')setProof('pending');
  const refresh=()=>reload(v=>v+1);
  window.addEventListener('focus',refresh);
  fetch('/finance/bank/api?view=unified',{cache:'no-store',signal:controller.signal}).then(async r=>{
   if(!r.ok)throw Error();
   const d=await r.json();if(!Array.isArray(d.rows))throw Error();
   allow(d.canInspect===true);audit(d.checks||{});set(d.rows);fail(false);
  }).catch(()=>{if(!controller.signal.aborted)fail(true)});
  return ()=>{controller.abort();window.removeEventListener('focus',refresh)};
 },[version]);
 if(archive)return null;
 if(error)return <p role="alert">Register belum dapat diverifikasi. <button type="button" onClick={()=>{fail(false);set(null);reload(v=>v+1)}}>Coba lagi</button></p>;
 if(!data)return <div ref={anchor}>Memeriksa kedua rekening…</div>;
 const both=tab==='ALL'||tab==='TR';
 const accounts=both?['BTR','PKU']:[tab];
 const base=data.filter(r=>accounts.includes(r.account));
 const initial=total(accounts.map(a=>base.find(r=>r.account===a)).filter((r):r is Row=>!!r),r=>r.balance-flow(r));
 const sorted=base.filter(r=>!both||!r.pair||!r.incoming).sort((a,b)=>a.date.localeCompare(b.date)||(a.account===b.account?0:(a.time||'').localeCompare(b.time||'')));
 const running=new Map<string,number>();
 let balance=initial;
 for(const r of sorted){
  if(!both||!r.pair)balance+=flow(r);
  running.set(r.id,both?balance:r.balance);
 }
 const opening=initial+total(base.filter(r=>r.date<start),flow);
 const period=base.filter(r=>r.date>=start&&(!end||r.date<=end));
 const external=period.filter(r=>!both||!r.pair);
 const inSum=total(external,r=>r.incoming),outSum=total(external,r=>r.outgoing);
 const other=(r:Row)=>r.pair?data.find(x=>x.id===r.pair):undefined;
 const amountText=query.trim().replace(/^rp\s*/i,'');
 const nominal=/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(amountText)
  ?Math.round(Number(amountText.replace(/\./g,'').replace(',','.'))*100):NaN;
 const match=(r:Row)=>[r.id,r.reference,r.description,r.source,...(r.review?.journals||[]),...r.projects].join(' ').toLowerCase().includes(query.trim().toLowerCase())||
  (nominal>0&&(r.incoming===nominal||r.outgoing===nominal));
 const scope=period.filter(r=>tab!=='TR'||r.pair);
 const queued=scope.filter(r=>!r.review?.checked).length;
 const checked=scope.filter(r=>r.review?.checked).length;
 const category=(r:Row)=>r.review?.state||(!r.review?.checked?'queue':'pending');
 const settled=(r:Row)=>category(r)==='complete';
 const countState=(k:string)=>scope.filter(r=>category(r)===k).length;
 const passed=scope.filter(settled).length;
 const priority=(r:Row)=>category(r)==='pending'&&
  (!!r.review.errors?.length||/belum cocok|referensi|kode proyek|berubah|belum lengkap/i.test(r.review.status)||r.status!=='Cocok dengan jurnal'||checks[r.account]!==0);
 const uncovered=(r:Row)=>category(r)!=="waiting"&&!r.review?.statement&&!r.review?.receipt&&!r.review?.reviewed;
 const fits=(r:Row)=>Object.prototype.hasOwnProperty.call(states,proof)?category(r)===proof:proof==='manual'?!!r.review?.support:proof==='uncovered'?uncovered(r):proof==='priority'?priority(r):proof==='queue'?!r.review?.checked:!!r.review&&(proof==='new'||(!!r.review.checked&&(proof==='done')===settled(r)));
 const visible=sorted.filter(r=>r.date>=start&&(!end||r.date<=end)&&(tab!=='TR'||r.pair));
 const rows=visible.filter(r=>
  (!proof||fits(r)||!!(both&&other(r)&&fits(other(r)!)))&&
  (!project||r.projects.includes(project))&&(!status||(status==='ok')===(r.status==='Cocok dengan jurnal'))&&
  (!kind||(kind==='in'?r.incoming:r.outgoing))&&(match(r)||!!(both&&other(r)&&match(other(r)!))));
 const invalid=!!end&&start>end;
 // Paging only changes the viewport. CSV uses all matches, including both legs of paired transfers.
 const exportRows=rows.flatMap(r=>{
  const peer=both&&r.pair?other(r):undefined;
  return peer?[r,peer]:[r];
 });
 const exportIds=new Set(exportRows.map(r=>r.id));
 const exportConflict=exportIds.size!==exportRows.length||rows.some(r=>both&&r.pair&&!other(r));
 const canExport=!invalid&&!exportConflict&&exportRows.length>0;
 function csv(){
  if(!canExport)return;
  const cell=(v:unknown)=>'"'+String(v??'').replace(/^([\s]*[=+@-])/,"'$1").replace(/"/g,'""')+'"';
  // The API preserves statement order within each account. Expand transfer pairs before sorting.
  const sequence=new Map(data.map((r,i)=>[r,i] as const));
  const exported=exportRows.slice().sort((a,b)=>
   b.date.localeCompare(a.date)||b.time.localeCompare(a.time)||sequence.get(b)!-sequence.get(a)!);
  const lines=[['Tanggal','Jam','Rekening','ID','Referensi','Uraian','Proyek','Masuk','Keluar','Saldo rekening','Pasangan','Jurnal','Status','Telaah 24 Des 2026','Hasil otomatis','Alokasi kas'],...exported.map(r=>[r.date,r.time,names[r.account],r.id,r.reference,r.description,r.projects.join(', '),r.incoming/100,r.outgoing/100,r.balance/100,r.pair,r.review?.journals?.join(' | ')||r.source,r.status,r.review?.support||'',r.review?.status||'',r.allocations?.map(([p,n])=>p+' '+n/100).join(' | ')||''])];
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+lines.map(l=>l.map(cell).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}));a.download='Mandiri-'+tab+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
 }
 const reset=()=>{setProof('');from('');to('');setMonth('');setYear('');check('');pick('');type('');search('');expand('')};
 const years=Array.from(new Set([new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jakarta',year:'numeric'}).format(new Date()),...base.map(r=>r.date.slice(0,4))])).sort().reverse();
 function calendar(y:string,m:string){
  setYear(y);setMonth(m);expand('');
  from(y?y+'-'+(m||'01')+'-01':'');
  to(!y?'':!m?y+'-12-31':new Date(Date.UTC(+y,+m,0)).toISOString().slice(0,10));
 }
 const amount=(v:number)=>'Rp '+(v/100).toLocaleString('id-ID',{minimumFractionDigits:v%100?2:0,maximumFractionDigits:2});
 const fmt=new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
 const columns=['Tanggal',...(both?['Rekening']:[]),'Uraian transaksi','Referensi','Debit','Kredit',both?'Saldo gabungan':'Saldo'];
  return <section className="yg-mutations" id="bukti">
 <style>{'.archive-section:not(.multi-year):has(> .yg-mutations) > .section-intro h2::before{content:"Bintaro •8440 · "} .archive-section:not(.multi-year):has(> .yg-mutations) > .section-intro h2{font-size:1rem}.yg-mutations{background:white;color:#153f39;padding:16px;border:1px solid #cdded8;border-radius:14px;min-width:0;max-width:100%;box-sizing:border-box}.yg-mutations nav,.yg-mutations header{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}.yg-mutations button[aria-pressed=true]{background:#11574c;color:white}.yg-mutations header div{flex:1;padding:12px;background:#eef6f3;border-radius:8px}.yg-mutations strong{display:block;white-space:nowrap}.yg-mutations td,.yg-mutations th{padding:9px;text-align:left;border-bottom:1px solid #dbe7e4;font-size:13px}.yg-mutations a{text-decoration:underline}.yg-mutations input,.yg-mutations select{max-width:100%;padding:6px}@media print{.yg-mutations nav{display:none}.yg-mutations article{overflow:visible!important;max-height:none!important}}'}</style>
 <style>{`
 .yg-mutations .yg-proof{overflow-wrap:anywhere}
 .yg-mutations nav{
  display:grid!important;grid-template-columns:repeat(auto-fit,minmax(min(100%,165px),1fr))!important;
  gap:8px!important;align-items:stretch!important;width:100%!important;min-width:0!important}
 .yg-mutations nav>:is(button,a,label,select,input),.yg-mutations nav>label input{
  contain:none!important;container-type:normal!important;inline-size:100%!important;min-inline-size:0!important;max-inline-size:100%!important;
  width:100%!important;min-width:0!important;max-width:100%!important;box-sizing:border-box!important;
  overflow-wrap:normal!important;word-break:normal!important;white-space:normal!important;
  height:auto!important;min-height:44px;line-height:1.35!important}
 .yg-mutations nav>:is(button,a){display:flex!important;align-items:center;justify-content:center;text-align:center;padding:9px 10px}
 .yg-mutations nav:has(>label){align-items:end!important}
 @media(max-width:720px){
  .yg-mutations nav{grid-template-columns:repeat(auto-fit,minmax(min(100%,138px),1fr))!important}
  .yg-mutations nav>input[type=search]{grid-column:1/-1}
 }
 `}</style>
 <div className="mb-head"><h2>Mutasi Rekening</h2>
 <details><summary>Impor mutasi</summary><a href="/finance/bank#import-btr">Bintaro</a> · <a href="/finance/journal/pekanbaru">Pekanbaru</a></details>
 <a href={tab==='PKU'?'/finance/journal/pekanbaru':'/finance/journal?view=rekonsiliasi-bank'}>Rekonsiliasi</a></div>
  <nav>{Object.entries(names).map(([k,v])=><button type="button" key={k} aria-pressed={tab===k} onClick={()=>{reset();choose(k);const url=new URL(location.href);url.searchParams.set('rekening',k);window.history.replaceState(null,'',url)}}>{v}</button>)}</nav>
 <DraftFPAR/>
 <nav aria-label="Filter mutasi">
 <select aria-label="Tahun" value={year} onChange={e=>calendar(e.target.value,e.target.value?month:'')}><option value="">Semua tahun</option>{years.map(y=><option key={y}>{y}</option>)}</select>
 <select aria-label="Bulan" value={month} onChange={e=>calendar(year||years[0],e.target.value)}><option value="">Semua bulan</option>{Array.from({length:12},(_,i)=><option key={i} value={String(i+1).padStart(2,'0')}>{new Date(2026,i,1).toLocaleDateString('id-ID',{month:'long'})}</option>)}</select>
  <input type="search" aria-label="Cari mutasi" placeholder="Cari nominal, uraian, referensi atau jurnal" value={query} onChange={e=>search(e.target.value)}/>
 <button type="button" onClick={reset}>Atur ulang</button>
 <button type="button" onClick={csv} disabled={!canExport}>Ekspor CSV ({canExport?exportRows.length:0} baris)</button></nav>
 {exportConflict&&<p role="alert">Ekspor dihentikan. Periksa ID ganda atau pasangan transfer yang belum lengkap.</p>}
 {canExport&&exportRows.length!==rows.length&&<p>Transfer internal tampil sekali. CSV mencantumkan kedua rekening, masing-masing satu baris.</p>}
 <details open={proof?true:undefined}><summary>Filter lanjutan, bukti dan rekonsiliasi</summary>
  <p>Selisih saldo terakhir terhadap buku besar · {accounts.map(a=>names[a]+' '+(checks[a]==null?'belum terverifikasi':money(checks[a] as number))).join(' · ')}</p>
 <p aria-live="polite">Bukti transaksi · {checked} dari {scope.length} diperiksa · {passed} lengkap · {countState('waiting')} menunggu rekening koran · {countState('admin')} selisih administratif · {countState('pending')} perlu diperiksa · {queued} mengantre</p>
 <div className="yg-audit-counts">
 <span>Cocok otomatis <b>{scope.filter(r=>r.review?.confirmed).length}</b></span>
 <span>Jurnal cocok <b>{scope.filter(r=>r.status==='Cocok dengan jurnal').length}</b></span>
 <span>Rekening koran cocok <b>{scope.filter(r=>r.review?.statement).length}</b></span>
 <span>Bukti bank diperiksa manual <b>{scope.filter(r=>r.review?.reviewed).length}</b></span>
 <span>Struk cocok <b>{scope.filter(r=>r.review?.receipt).length}</b></span>
 <span>Periksa ulang terjadwal <b>{scope.filter(r=>r.review?.recheck).length}</b></span>
 </div>
 <small>Setiap mutasi dihitung sekali. Kategori bukti bisa tumpang tindih. Telaah bukti transaksi tidak menyetujui PJUM, rincian gaji atau pengakuan pendapatan.</small>
 <nav className="yg-proof-actions"  aria-label="Bukti mutasi">
 {Object.entries({'':'Semua mutasi',manual:'Telaah dokumen ('+scope.filter(r=>r.review?.support).length+')',new:'Pemeriksaan otomatis',uncovered:'Belum cocok dengan bukti bank ('+scope.filter(uncovered).length+')',priority:'Prioritas ('+scope.filter(priority).length+')',...Object.fromEntries(Object.entries(states).map(([k,v])=>[k,v+' ('+countState(k)+')']))}).map(([key,label])=><button type="button" key={key} aria-pressed={proof===key} onClick={()=>setProof(key)}>{label}</button>)}
 <button type="button" onClick={()=>{reset()}}>Atur ulang filter</button>
 </nav>
 {canInspect&&<details><summary>Gmail Direktur · akses baca</summary><p>Google akan meminta akses baca Gmail. Finance mencari lampiran dengan referensi mutasi dan membaca gambar bukti melalui Cloudflare AI. Pencarian tidak mengirim email atau membuat jurnal.</p><a href="https://staff.yayasangambut.org/bank-gmail-connect">Hubungkan Gmail untuk Cari Bukti</a></details>}
 <details><summary>Cara pemeriksaan bukti</summary><p>Setiap mutasi baru dari kedua rekening masuk antrean otomatis. Hasil disimpan per mutasi. Cari bukti hanya menampilkan pratinjau. Struk masuk diperiksa berdasarkan penerima, empat digit terakhir rekening, nominal, tanggal, jam dan referensi. Toleransi waktu maksimal 120 detik pada tanggal yang sama jika identitas transaksi cocok. Kuitansi donasi diperiksa terhadap arsip resmi. PDF dan foto yang belum terbaca perlu diperiksa. Persetujuan dokumen tetap terpisah.</p></details>
 <nav><label>Dari <input type="date" value={start} onChange={e=>{setMonth("");setYear("");from(e.target.value)}}/></label><label>Sampai <input type="date" value={end} onChange={e=>{setMonth("");setYear("");to(e.target.value)}}/></label>
  <select aria-label="Proyek" value={project} onChange={e=>pick(e.target.value)}><option value="">Semua proyek</option>{Array.from(new Set(base.flatMap(r=>r.projects))).sort().map(p=><option key={p}>{p}</option>)}</select>
 {tab!=='TR'&&<select aria-label="Arus" value={kind} onChange={e=>type(e.target.value)}><option value="">Semua arus</option><option value="in">Masuk</option><option value="out">Keluar</option></select>}
 <select aria-label="Jurnal" value={status} onChange={e=>check(e.target.value)}><option value="">Semua status</option><option value="ok">Cocok</option><option value="review">Periksa</option></select></nav>
  <nav><button type="button" onClick={()=>reload(v=>v+1)}>Perbarui</button>
 <a href="/finance/bank#import-btr">Impor Bintaro</a><a href="/finance/journal/pekanbaru">Impor Pekanbaru & pasangkan transfer</a><a href="/finance/journal?view=buku-besar">Buku besar</a><a href="/finance/closing-2026#rincian-project">Kas proyek</a></nav>
 </details>
  {invalid?<p>Periksa rentang tanggal.</p>:<>
 <div className="mb-head"><span aria-live="polite">{rows.length} dari {visible.length} transaksi</span><span>{tab==='TR'?'Dampak bersih Rp0':'Saldo akhir '+amount(opening+inSum-outSum)}</span></div>
 {accounts.some(a=>checks[a]!==0)&&<p role="alert">Periksa selisih buku besar di rincian rekonsiliasi.</p>}
  {!rows.length&&<p role="status">Tidak ada mutasi untuk pilihan ini.</p>}
  <style>{`
.yg-mutations .bank-list td{font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.yg-mutations .bank-list td strong{display:block}
.yg-mutations .bank-list td[data-flow=in]{color:#086748;font-weight:700}
.yg-mutations .bank-list td[data-flow=out]{color:#a23727;font-weight:700}
.yg-mutations .bank-list tr:nth-child(even) td{background:white}
@media(max-width:800px){
.yg-mutations article.bank-list{max-height:none!important;overflow:visible!important}
.yg-mutations .bank-list :is(table,tbody,tr){display:block;width:100%;min-width:0;box-sizing:border-box}
.yg-mutations .bank-list thead{position:absolute;clip-path:inset(100%);width:1px;height:1px;overflow:hidden}
.yg-mutations .bank-list tr{border:1px solid #cbded7;border-radius:14px;overflow:hidden;margin:0 0 14px}
.yg-mutations article.bank-list tr td:nth-child(n){display:block;position:static;min-width:0;width:auto;padding:9px 12px;text-align:left;white-space:normal}
.yg-mutations .bank-list td:before{content:attr(data-label);display:block;font-size:11px;color:#456059;font-weight:600;margin-bottom:3px}
.yg-mutations article.bank-list td[data-empty=true]:nth-child(n){display:none}
}`}</style>

 <style>{`
 .yg-mutations .mb-head{display:flex;flex-wrap:wrap;align-items:center;gap:12px;margin:14px 0}
 .yg-mutations .mb-head>:first-child{margin:0 auto 0 0}
 .yg-mutations summary,.yg-mutations tr.mb-row{cursor:pointer}
 .yg-mutations article.bank-list{border:1px solid #dce4e6;border-radius:14px}
 .yg-mutations article.bank-list table{width:100%;border-collapse:collapse;table-layout:auto}
 .yg-mutations .bank-list .mb-row button{display:block;width:100%;background:none;border:0;padding:0;color:inherit;font:inherit;text-align:left;font-weight:650;white-space:normal;cursor:pointer}
 .yg-mutations .bank-list .mb-row:hover td,.yg-mutations .bank-list .mb-row:focus-within td{background:#eef7f4}
 @media(min-width:801px){
 .yg-mutations .bank-list :is(td,th){padding:18px 12px;color:#203038;vertical-align:middle}
 .yg-mutations .bank-list th{position:sticky;top:0;background:#f6f8fa;z-index:1}
 .yg-mutations .bank-list .mb-row td:first-child{white-space:nowrap}
 .yg-mutations .bank-list td[data-label=Referensi]{max-width:12em;color:#64706e}
 .yg-mutations .bank-list :is(.mb-row td,th):nth-last-child(-n+3){text-align:right;white-space:nowrap}
 }
 `}</style>
 <article key={JSON.stringify([tab,start,end,query,kind,status,proof,project])} className="bank-list" style={{overflow:'auto',maxHeight:'68vh'}}><table><thead><tr>{columns.map(x=><th key={x}>{x}</th>)}</tr></thead>
 {/* Reverse only the display. Running balances and CSV keep their own order. */}
 <tbody>{rows.slice().reverse().map(r=>{
 const peer=both?other(r):undefined;
 const toggle=()=>expand(detail===r.id?'':r.id);
 return <Fragment key={r.id}><tr className="mb-row" data-bank-id={r.id} onClick={toggle}>
 <td data-label="Tanggal">{fmt.format(new Date(r.date+'T00:00:00Z'))}</td>
 {both&&<td data-label="Rekening">{names[r.account]}{peer&&' → '+names[peer.account]}</td>}
 <td data-label="Uraian"><button type="button" aria-expanded={detail===r.id}>{r.pair?'Transfer internal · ':''}{r.description||r.projects.join(', ')||r.id}</button>
 {proof&&category(r)!=='complete'&&<small>{states[category(r)]}</small>}</td>
 <td data-label="Referensi">{r.reference||'—'}</td>
 <td data-label="Debit" data-flow="out" data-empty={!!peer||!r.outgoing}>{!peer&&r.outgoing?amount(r.outgoing):'—'}</td>
 <td data-label="Kredit" data-flow="in" data-empty={!!peer||!r.incoming}>{!peer&&r.incoming?amount(r.incoming):'—'}</td>
 <td data-label={both?'Saldo gabungan':'Saldo'}>{amount(running.get(r.id)!)}</td></tr>
 {detail===r.id&&<tr><td colSpan={columns.length} data-label="Jurnal dan bukti">
 {r.source?.startsWith('JV-DON-')&&<p><a href="/finance/donations">Donasi dan kuitansi</a> · <a href={'/finance/donations/'+encodeURIComponent(r.source.slice(7))+'/receipt'}>Unduh kuitansi</a></p>}
 <b>{names[r.account]} · {r.time} · {r.id}</b>
 <p>{r.allocations?.map(([p,v])=>p+' '+money(v)).join(' · ')||r.projects.join(', ')} · Saldo rekening {money(r.balance)}</p>
 {peer&&<p>Transfer {money(r.outgoing)} · {peer.reference} · Saldo penerima {money(peer.balance)}</p>}
 <strong>{states[category(r)]}</strong>
 {r.review?.issue&&<p>{r.review.issue}</p>}
 {category(r)==='waiting'&&<p>{r.review?.reviewed&&r.review?.support?'Bukti manual lengkap.':'Struk ditemukan.'} Cocokkan dengan rekening koran saat tersedia.</p>}
 {r.review?.checked&&<small>Hasil otomatis tersimpan</small>}<Evidence item={r.review}/>{peer?.review&&<><small>Rekening penerima</small><Evidence item={peer.review}/></>}<a href={r.account==='BTR'?'/finance/journal?view=rekonsiliasi-bank&mutasi=semua#mutasi-'+r.id:'/finance/journal/pekanbaru#'+(r.source||'')}>{r.status}{r.evidence!=null?' · '+r.evidence+' bukti':''}</a>{r.source&&<div>{r.source}</div>}{peer&&<a href={peer.account==='PKU'?'/finance/journal/pekanbaru#'+peer.source:'/finance/journal?view=rekonsiliasi-bank&mutasi=semua#mutasi-'+peer.id}>Sisi penerima</a>}{canInspect&&<Inspect id={r.id}/>}
 <p><a href="/finance/journal?view=buku-besar">Buku besar</a> · <a href="/finance/#kas-proyek">Kas proyek</a></p>
 </td></tr>}</Fragment>})}</tbody></table></article></>}
 </section>;
}

function DraftFPAR(){
 type CompletedPD={id:string,number:string,amount:number,completed:string};
 const [history,setHistory]=useState<CompletedPD[]>([]);
 const serial=useRef(0);
 const completed=new Set(history.map(pd=>pd.id));
 const [ids,list]=useState<{id:string,number?:string,canSend?:boolean,sent?:string}[]>([]),[busy,wait]=useState(false),[message,note]=useState(''),[amount,change]=useState('');
 const url='/finance/bank/api?view=fpar';
 async function sendPD(id:string,number:string){
  if(busy||!window.confirm('Kirim '+number+' ke dashboard Bu Riena untuk ditandatangani tanpa pembukuan?'))return;
  wait(true);
  try{
   const r=await fetch('/finance/bank/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'fpar-signature',id,number})});
   const d=await r.json();
   if(!r.ok||!d.sent)throw Error(d.error||'Periksa kembali status permintaan.');
   await loadDrafts();
  }catch(e){note(e instanceof Error?e.message:'Periksa kembali daftar.');}
  finally{wait(false);}
 }
 async function loadDrafts(){
  const current=++serial.current;
  try{
   const [r,h]=await Promise.all([url,'/finance/bank/api?view=disbursement'].map(path=>fetch(path,{cache:'no-store'})));
   if(!r.ok||!h.ok)throw Error();
   const [drafts,report]=await Promise.all([r.json(),h.json()]);
   if(current!==serial.current)return;
   const rows:CompletedPD[]=report.pdHistory??[];
   const unique=new Map(rows.map(pd=>[pd.id,pd] as const));
   setHistory([...unique.values()].sort((a,b)=>b.completed.localeCompare(a.completed)));
   list(drafts);
   note('');
  }catch{if(current===serial.current)note('Daftar Form PD belum tersedia. Buka kembali untuk memuat ulang.');}
 }
 async function save(){
  if(busy)return;
  wait(true);
  try{
   const r=await fetch('/finance/bank/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'fpar-draft',amount:Number(amount)})});
   const d=await r.json();
   if(!r.ok||!d.id)throw Error(d.error||'Periksa draf.');
   list(old=>[d,...old.filter(x=>x.id!==d.id)]);
   note('Draf tersedia. Belum ada transfer atau pembukuan.');
  }catch(e){note(e instanceof Error?e.message:'Periksa daftar draf.');}
  finally{wait(false);}
 }
 return <details id="fpar" onToggle={e=>{if(e.currentTarget.open)void loadDrafts()}}>
  <summary>Form PD · Pemindahbukuan</summary>
  {history.length>0&&<section aria-label="Riwayat pemindahbukuan">
   <strong>Riwayat pemindahbukuan ({history.length})</strong>
   {history.map(pd=><p key={pd.id}>
    <a href={url+'&id='+encodeURIComponent(pd.id)} target="_blank" rel="noopener noreferrer">{pd.number}</a>
    {' · '}{pd.completed}{' · '}<strong>Rp{pd.amount.toLocaleString('id-ID')}</strong>{' · '}Selesai
   </p>)}
  </section>}
  <p>Mandiri Bintaro •8440 → Mandiri Pekanbaru •9894</p>
  <label>Nominal (Rp) <input inputMode="numeric" value={amount} onChange={e=>change(e.target.value.replace(/[^0-9]/g,''))}/></label>{' '}
  <button type="button" disabled={busy||!Number(amount)} onClick={()=>void save()}>Simpan draf tanpa pembukuan</button>
  <p role="status">{message}</p>
  {ids.filter(pd=>!completed.has(pd.id)).map(({id,number,canSend,sent})=><p key={id}><a target="_blank" rel="noopener" href={url+'&id='+encodeURIComponent(id)}>{number||id} · Buka dan cetak</a> {sent?<span>Terkirim ke dashboard Bu Riena · {new Date(sent).toLocaleString("id-ID",{timeZone:"Asia/Jakarta"})} WIB</span>:canSend&&number?<button type="button" disabled={busy} onClick={()=>void sendPD(id,number)}>Kirim ke Bu Riena untuk tanda tangan</button>:null}</p>)}
 </details>
}
