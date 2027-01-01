'use client';
import {PenabuluRevision} from './penabulu-revision';
import {activeProjectsFirst,isProjectClosed} from './project-order.js';
import {fundingBasis,fundingGap,directAudit,statement,renderReport,ledgerProjectCode,previewReport,cashControl,cashCSV,portfolioCSV,activityProblem,activityCSV} from './cash-control.js';
import {useEffect,useLayoutEffect,useRef,useState,type ReactNode} from 'react';

type Entry={id:string;date:string;description:string;amount:number;kind:string;links:{url:string;label:string}[]};
function checkAprilSupport(p:Project){
 const f=p.funds;
 if(!f||f.review||f.pending||!p.matched||!p.fundHistory)return null;
 const seen=new Set<string>();
 let activity=0,service=0;
 for(const e of p.fundHistory){
  if(!Number.isSafeInteger(e.amount)||e.amount<=0||seen.has(e.source))return false;
  seen.add(e.source);
  const delta=e.stage.startsWith('Talangan ')?e.amount:e.stage.startsWith('Pengembalian talangan ')?-e.amount:null;
  if(delta===null)return false;
  if(e.source==='JV-INT-APRIL-ACTIVITIES-'+e.date)activity+=delta;
  else if(e.source==='JV-INT-APRIL-SERVICES-'+e.date)service+=delta;
  else return false;
 }
 return activity===Math.max(0,-f.activities)&&service===Math.max(0,-f.services)&&
  activity+service===f.advance&&f.activities+f.services===p.balance;
}
type Project={key:string;
 funds?:{activities:number;services:number;advance:number;review:boolean;pending:number};
 fundHistory?:{date:string;stage:string;amount:number;source:string}[];opening:number;incoming:number;outgoing:number;internal:number;closeout:number;balance:number;matched:boolean;rows:Entry[];fundingPosition?:{outstanding:number;net:number};managementBudget?:{budget:number;allocated:number;remaining:number}};
const projectBalance=(p:Project)=>p.fundingPosition?.net??p.balance;
type Report={asOf:string;projects:Project[]};
const format=new Intl.NumberFormat('id-ID',{minimumFractionDigits:2,maximumFractionDigits:2});
const money=(n:number)=>(n<0?'−':'')+'Rp'+format.format(Math.abs(n)/100);
const date=(s:string)=>new Date(s+'T12:00:00Z').toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const aliases:Record<string,string>={AK_CORE_2025:'CORE25',__APRIL:'APRIL'};

export function useProjectCash(selection:ReactNode,april:boolean,jpik=false){
 const root=useRef<HTMLElement>(null);
 const [selected,setSelected]=useState({key:'',name:'',mutations:false,year:''});
 const [report,setReport]=useState<Report|null>(null);
 const [error,setError]=useState(false);
 useLayoutEffect(()=>{
  const select=root.current?.querySelector<HTMLSelectElement>('.dossier-selector select');
  const year=root.current?.querySelector('.dossier-topbar')?.textContent?.match(/Proyek\s+(20\d\d)/i)?.[1]||'';
  const tab=root.current?.querySelector('nav[aria-label="Rincian proyek"] [aria-pressed="true"]');
  const key=select?.value||'';
  setSelected({key:aliases[key]||key,name:select?.selectedOptions[0]?.textContent||key,mutations:tab?.textContent?.trim()==='Mutasi rekening',year});
 },[selection,april,jpik]);
 useEffect(()=>{
  const controller=new AbortController();
  let busy=false;
  async function refresh(){
   if(document.hidden||busy)return;
   busy=true;
   try{
    const response=await fetch('/finance/bank/api?view=project-cash',{signal:controller.signal,cache:'no-store'});
    if(!response.ok)throw Error();
    const result:Report=await response.json();
    if(!Array.isArray(result.projects)||!result.asOf)throw Error();
    if(!controller.signal.aborted){setReport(result);setError(false);}
   }catch{if(!controller.signal.aborted)setError(true);}
   finally{busy=false;}
  }
  refresh();
  const timer=window.setInterval(refresh,60000);
  window.addEventListener('focus',refresh);
  document.addEventListener('visibilitychange',refresh);
  return ()=>{controller.abort();clearInterval(timer);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};
 },[]);
 const project=report&&selected.year&&(report.asOf.startsWith(selected.year)||(april&&selected.key==='APRIL'&&selected.year==='2026'&&report.asOf.startsWith('2027')))?report.projects.find(p=>p.key===selected.key):undefined;
 return {root,project,portfolio:activeProjectsFirst(report?.projects??[]),asOf:report?.asOf||'',error,...selected};
}
type State=ReturnType<typeof useProjectCash>;


// The historical worksheets come from the private dashboard. Keep differing balances visible.
function useArchiveBalance({root,project,name}:State){
 useLayoutEffect(()=>{
  const host=root.current;
  if(!host||!project||!/^(SPM 2025|BPDPKS\b)/i.test(name.trim()))return;
  const normalized=(s:string)=>s.replace(/\s/g,'').replace('−','-');
  const expected=normalized('Saldo proyek'+money(projectBalance(project)));
  const marked=new Set<Element>();
  function refresh(){
   for(const el of Array.from(marked))el.removeAttribute('data-duplicate-balance');
   marked.clear();
   for(const el of Array.from(host!.querySelectorAll('div,li,article,section,tr,p,span,dl,label,dt'))){
    if(el.closest('.cash-register')||el.querySelector('a,button,input,select'))continue;
    const value=el.matches('dt')&&el.nextElementSibling?.matches('dd')?el.nextElementSibling:null;
    if(normalized((el.textContent||'')+(value?.textContent||''))!==expected)continue;
    if(value){marked.add(value);value.setAttribute('data-duplicate-balance','true');}
    marked.add(el);
    el.setAttribute('data-duplicate-balance','true');
   }
  }
  refresh();
  const observer=new MutationObserver(refresh);
  observer.observe(host,{childList:true,subtree:true,characterData:true});
  return ()=>{observer.disconnect();for(const el of Array.from(marked))el.removeAttribute('data-duplicate-balance');};
 },[root,project,name]);
}

export function ProjectCash({state,pane=0}:{state:State;pane?:number}){
 useArchiveBalance(state);
 const {project:p,asOf,name,error}=state;
 const [archive,setArchive]=useState(false);
 if(!p)return error?<p role="alert">Lembar Kas belum dapat dimuat. Periksa tanggal arsip. Informasi di bawah berasal dari arsip.</p>:!asOf?<p className="yg-cash-loading" role="status">Memuat saldo dari Lembar Kas…</p>:<p role="status">Arsip proyek · Saldo terkini tidak tersedia untuk periode ini.</p>;
 const {difference,invalid,mismatch,repeated,ready}=cashControl(p);
 const download=()=>{
  const file=new Blob([cashCSV(p,asOf)],{type:'text/csv;charset=utf-8'});
  const link=document.createElement('a');
  link.href=URL.createObjectURL(file);
  link.download='Mutasi-'+p.key+'-'+asOf+'.csv';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),10000);
 };
 const portfolio=state.portfolio;
 const issues=portfolio.filter(x=>!cashControl(x).ready);
 const exportAll=()=>{
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([portfolioCSV(portfolio,asOf)],{type:'text/csv;charset=utf-8'}));
  link.download='Kas-per-proyek-'+asOf+'.csv';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),10000);
 };
 const incoming=p.rows.filter(r=>r.amount>0);
 const receipts=incoming.filter(r=>r.kind==='Penerimaan proyek').sort((a,b)=>(b.date||'').localeCompare(a.date||''));
 const received=receipts.reduce((sum,r)=>sum+r.amount,0);
 const supportCheck=checkAprilSupport(p);
 const support=Math.max(0,-p.balance,p.funds?.advance??0);
 const outstanding=support+(p.fundingPosition?.outstanding??0);
 const code=ledgerProjectCode(p.key);
 const metrics:[string,number][]=[['Saldo awal',p.opening],['Dana masuk',p.incoming],['Dana keluar',-p.outgoing]];
 metrics.push(['Alokasi internal bersih',p.internal||0]);
 if(p.closeout)metrics.push(['Dipindahkan ke saving umum',-p.closeout]);
 return <section data-project={p.key} data-source="register" className={'cash-register '+(archive||p.key==='APRIL'?'':'cash-current')} aria-label={'Lembar Kas '+name} data-live-spm-management={p.managementBudget&&!archive?'true':undefined}>
  <style>{`
  .yg-cash-view .cash-register[data-source] :is(.yg-activity,.yg-tools,.yg-print) button,.yg-cash-view .cash-register[data-source] details>button,.yg-cash-view .cash-register nav[aria-label="Pembukuan proyek"] a{
    display:inline-flex;align-items:center;justify-content:center;min-height:40px;max-width:100%;padding:8px 13px;margin:4px 6px 4px 0;border:1px solid #abcac0;border-radius:9px;background:#f3f9f6;color:#145547;font:inherit;font-size:14px;font-weight:600;text-decoration:none;white-space:normal;cursor:pointer}
  .yg-cash-view .cash-register .yg-print{display:flex;flex-wrap:wrap;gap:4px}
  .yg-cash-view .cash-register .yg-print button:first-child{background:#145547;color:white}
  .yg-cash-view .cash-register[data-source] button:disabled{opacity:.55;cursor:not-allowed}
  .yg-cash-view .cash-register .yg-tools{border:1px solid #d5e5df;border-radius:12px;padding:12px;margin:10px 0}
  .yg-cash-view .cash-register .yg-tools>summary{font-weight:650;color:#145547;cursor:pointer}
  .yg-cash-view .cash-register .yg-tools details{margin:8px 0}
  .yg-cash-view .cash-register .yg-tools nav{gap:2px!important}
  .yg-cash-view .cash-register[data-project="APRIL"] .yg-activity{border:0;padding:0}
  @media(max-width:600px){.yg-cash-view .cash-register .yg-print button{flex:1 1 100%}}
  `}</style>
  <div className="cash-title yg-balance"><div><h3>{name.replace(/\s*·\s*Ditutup$/i,'')}{isProjectClosed(p)&&<em>Ditutup</em>}</h3>Per {date(asOf)}</div><div><small>{p.fundingPosition?'Posisi bersih setelah talangan':'Saldo proyek'}</small><strong>{money(projectBalance(p))}</strong></div></div>
  {error&&<p role="alert">Pembaruan tertunda. Angka terakhir yang berhasil dimuat masih ditampilkan.</p>}
<div className="cash-metrics yg-totals"><div>Dana masuk<b>{money(p.incoming)}</b></div><div>Dana keluar<b>{money(p.outgoing)}</b></div><div>Mutasi<b>{p.rows.length}</b></div></div>
  {pane===0&&<>
  <section aria-label="Posisi dana dan talangan" style={{borderBlock:'1px solid #ceded7',paddingBlock:12,marginBlock:12}}>
   {(p.funds||outstanding>0)&&<>
   <h4>Kas tersedia dan talangan</h4>
   <div className="cash-metrics yg-totals">
    {p.funds&&<><div>Dana jasa<b>{money(p.funds.services)}</b></div><div>Dana kegiatan tersedia<b>{money(Math.max(0,p.funds.activities))}</b></div></>}
    <div>Talangan Saving Umum YG<b>{money(outstanding)}</b></div>
    {!p.funds&&<div>Kas tersedia setelah talangan<b>{money(p.balance+support)}</b></div>}
   </div>
   </>}
   {p.funds?.review&&<p role="alert">Periksa klasifikasi mutasi APRIL sebelum memakai saldo per dana.</p>}
   {p.key==='APRIL'&&p.funds&&supportCheck!==true&&<p role="alert">Periksa kesesuaian riwayat talangan dengan register.</p>}
   {issues.length>0&&<p role="alert">{issues.length} register perlu diperiksa di kontrol proyek.</p>}
   <details className="yg-tools"><summary>Riwayat talangan, pembukuan dan ekspor</summary>
    {p.key!=='APRIL'&&metrics.filter(([,n],i)=>i!==1&&i!==2&&n!==0).map(([label,n])=><p key={label}>{label} · {money(n)}</p>)}
    {p.funds&&<p>Saldo kegiatan sebelum talangan {money(p.funds.activities)}. Talangan tidak mengubah saldo bank.</p>}
    {p.fundHistory?.map(e=><p key={e.source}>{date(e.date)} · {e.stage} · {money(e.amount)}</p>)}
       <nav aria-label="Pembukuan proyek" style={{display:'flex',flexWrap:'wrap',gap:14}}>
    <a href={'/finance/advances?project='+code}>UM dan PJUM</a>
    <a href={'/finance/journal?view=jurnal&proyek='+code}>Jurnal proyek</a>
    <a href={'/finance/journal?view=buku-besar&proyek='+code}>Buku besar</a>
    <a href="/finance/closing-2026#rincian-general">Saving umum</a>
   </nav>
    <div className="yg-print">   <button type="button" disabled={!ready||error} onClick={download}>Ekspor mutasi CSV</button>
   <button type="button" disabled={!ready||error} onClick={()=>previewReport('cash',p,asOf)}>Cetak mutasi / PDF</button></div>
      <details><summary>Kontrol seluruh proyek{issues.length>0?` · ${issues.length} register perlu diperiksa`:null}</summary>
   {portfolio.map(x=><p key={x.key}><b>{x.key}</b>{isProjectClosed(x)&&<em>Ditutup</em>} · Saldo register {money(x.balance)}{x.fundingPosition&&<> · Posisi bersih {money(projectBalance(x))}</>} · {cashControl(x).ready?'Rincian cocok':'Periksa rincian'} · <a href={'/finance/journal?view=buku-besar&proyek='+ledgerProjectCode(x.key)}>Buku besar</a></p>)}
   <button type="button" disabled={error||!!issues.length||new Set(portfolio.map(x=>x.key)).size!==portfolio.length} onClick={exportAll}>Ekspor kas seluruh proyek (CSV)</button>
   <button type="button" disabled={error||!!issues.length||new Set(portfolio.map(x=>x.key)).size!==portfolio.length} onClick={()=>previewReport('portfolio',portfolio,asOf)}>Cetak kas seluruh proyek</button>
  </details>
    <a href="/finance/bank">Buka register bank ↗</a>
   </details>
  </section>
  </>}
  {invalid&&<p role="alert">Periksa nominal, posisi bersih dan referensi register.</p>}
  {repeated.length>0&&<p role="alert">Periksa referensi berulang atau pembagian alokasi · {repeated.join(', ')}</p>}
  {mismatch&&<p role="alert">Jumlah rincian masuk atau keluar berbeda dari total register.</p>}
  {!!p.funds?.pending&&<p role="alert">Ada alokasi dana yang belum final.</p>}
  {difference!==0&&<p role="alert">Selisih antara perhitungan mutasi dan saldo register {money(difference)}. Periksa Lembar Kas.</p>}
  {!p.matched&&<p role="alert">Total alokasi transaksi berbeda dari register. Periksa pembagian mutasi di Lembar Kas.</p>}
  {pane===2&&<MovementList project={p} stale={error}/>}
  {(pane===1||p.key==='APRIL')&&<>
  <ActivityPanel project={p} asOf={asOf} stale={error} funding={fundingBasis(p.key,receipts,asOf,ready&&p.matched)}/>
  </>}
  {pane===0&&<>
  {p.key!=='APRIL'&&receipts.length>0&&<details>
   <summary>Penerimaan proyek · {receipts.length} · {money(received)}</summary>
   <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(210px,100%),1fr))',gap:10}}>
   {receipts.map((r,i)=><details key={r.id+i} style={{padding:12,borderRadius:12,background:'#edf6f3',minWidth:0}}>
    <summary>{r.date?date(r.date):'Cek tanggal'}<strong style={{display:'block'}}>{money(r.amount)}</strong>
    <progress aria-label="Porsi penerimaan" max={received} value={r.amount} style={{width:'100%',accentColor:'#107967'}}/></summary>
    {r.description}{r.links.map(l=><div key={l.url}><a href={l.url} target="_blank" rel="noreferrer">{l.label} ↗</a></div>)}
   </details>)}</div></details>}
  {p.managementBudget&&<details aria-label="Pagu manajemen SPM-CLS terkini">
   <summary>Alokasi manajemen · {pct(p.managementBudget.allocated,p.managementBudget.budget)}</summary>
   {p.managementBudget.budget>0&&<progress style={{width:'100%',accentColor:'#087965'}} aria-label="Alokasi manajemen" max={p.managementBudget.budget} value={Math.max(0,p.managementBudget.allocated)}/>} 
   <div className="cash-metrics">
    <div>Pagu manajemen<b>{money(p.managementBudget.budget)}</b></div>
    <div>Total alokasi manajemen<b>{money(p.managementBudget.allocated)}</b></div>
    <div>Sisa pagu manajemen<b>{money(p.managementBudget.remaining)}</b></div>
   </div>
  </details>}
  {p.fundingPosition&&<details><summary>Rincian saldo proyek dan talangan</summary>
   <div className="cash-metrics"><div>Saldo register<b>{money(p.balance)}</b></div>
   <div>Talangan Saving Umum belum kembali<b>{money(p.fundingPosition.outstanding)}</b></div>
   <div>Posisi bersih setelah talangan<b>{money(p.fundingPosition.net)}</b></div>
  </div></details>}
  </>}
  {pane===3&&<>
   {p.key!=='ARC3'&&<button className="yg-tools" type="button" aria-expanded={archive} onClick={()=>setArchive(!archive)}>{archive?'Tutup arsip':'Arsip dan rencana kerja'}</button>}
  </>}
  {pane===3&&archive&&<p>{p.managementBudget?'Arsip dan rencana kerja · Untuk total alokasi dan sisa pagu manajemen terkini, gunakan angka pada Lembar Kas di atas.':'Arsip historis · Gunakan proyeksi UM dan talangan pada register di atas.'}</p>}
 </section>;
}

function uniqueLinks(row:Entry){
 const seen=new Set<string>();
 return row.links.filter(link=>{
  const id=link.url?.match(/^https:\/\/(?:drive|docs)\.google\.com\/(?:file|spreadsheets|document)\/d\/([\w-]+)/)?.[1]||link.url;
  if(!id||seen.has(id))return false;
  seen.add(id);return true;
 });
}
function MovementList({project,stale}:{project:Project;stale:boolean}){
 const [query,setQuery]=useState(''),[proof,setProof]=useState(''),[flow,setFlow]=useState('');
 const all=project.rows.map(r=>({...r,links:uniqueLinks(r)}));
 const rows=all.filter(r=>(!proof||(proof==='yes')===!!r.links.length)&&(!flow||(flow==='in'?r.amount>0:r.amount<0))&&
 [r.description,r.kind,r.id,r.date,...r.links.map(l=>l.label)].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
 .sort((a,b)=>(b.date||'').localeCompare(a.date||''));
 return <section className="yg-mov" aria-label="Mutasi dan bukti">
 <style>{`
 .yg-mov{margin-top:18px;container-type:inline-size}
 .yg-mov .filters{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}
 .yg-mov .filters>*{flex:1 1 160px;min-width:0;min-height:42px;border:1px solid #c2d7d1;border-radius:9px;padding:8px;color:#184b41;background:white}
 .yg-mov article{display:grid;grid-template-columns:108px 1fr auto;gap:8px;padding:14px 0;border-top:1px solid #dce8e3;align-items:start}
 .yg-mov article a{display:inline-block;padding:6px 9px;background:#edf7f4;border-radius:7px;margin:5px 6px 0 0;overflow-wrap:anywhere;max-width:100%;color:#125b50}
 .yg-mov article b{white-space:nowrap}
 @container(max-width:650px){.yg-mov article{grid-template-columns:1fr auto}.yg-mov article div{grid-column:1/-1;grid-row:2}}
 `}</style>
 <h3>Mutasi dan bukti</h3>
 <div className="filters">
 <input type="search" aria-label="Cari mutasi proyek" placeholder="Cari transaksi atau bukti" value={query} onChange={e=>setQuery(e.target.value)}/>
 <select aria-label="Arah kas" value={flow} onChange={e=>setFlow(e.target.value)}><option value="">Semua transaksi</option><option value="in">Kas masuk</option><option value="out">Kas keluar</option></select>
 <select aria-label="Bukti" value={proof} onChange={e=>setProof(e.target.value)}><option value="">Semua status</option><option value="yes">Bukti tertaut</option><option value="no">Bukti belum tertaut</option></select>
 </div>
 <p role="status">{rows.length} dari {all.length} transaksi · {all.filter(r=>r.links.length).length} tertaut di register</p>
 {!rows.length&&<p>{all.length?'Tidak ada transaksi yang sesuai.':'Belum ada mutasi pada periode ini.'}</p>}
 {rows.map((r,i)=><article key={r.id+':'+i}>
 <time>{r.date?date(r.date):'Cek tanggal'}</time>
 <div><strong>{r.description}</strong><br/><small>{r.kind} · {r.id}</small><br/>
 {r.links.length?r.links.map(l=><a key={l.url} href={l.url} target="_blank" rel="noreferrer">{l.label||'Buka bukti'} ↗</a>):<small>{stale?'Periksa koneksi register':'Bukti belum tertaut'}</small>}</div>
 <b style={{color:r.amount<0?'#913b25':'#056652'}}>{money(r.amount)}</b></article>)}
 </section>
}

export function CashStyles(){
 return <style>{`
  .project-dossier [data-duplicate-balance="true"]{display:none!important}
  .project-dossier>[data-live-spm-management='true']~.spm-cls-activity-review,
  .project-dossier>[data-live-spm-management='true']~.spm-workplan{display:none!important}
  .project-dossier>.cash-register[data-source]~header+.dossier-rollforward,
  .project-dossier>.cash-current~header .dossier-balance,
  .project-dossier>.cash-current~header+.dossier-rollforward,
  .project-dossier>.cash-current~.linked-project-status{display:none!important}
  .project-dossier .cash-register{box-sizing:border-box;width:100%;min-width:0;overflow-wrap:anywhere;border:1px solid #cdded7;background:#fff;color:#163e34;border-radius:14px;padding:16px;margin:12px 0;font-size:14px}
  .cash-register .cash-title,.cash-links,.cash-lines>div{display:flex;align-items:center;flex-wrap:wrap;justify-content:space-between;gap:8px 14px}
  .cash-register .cash-title{background:#e7f5ee;padding:14px;border-radius:10px}
  .cash-title h3{margin:0 0 3px}.cash-title strong{font-size:clamp(17px,3vw,23px)}
  .cash-metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(168px,100%),1fr));gap:12px;margin:18px 0}
  .cash-metrics b{display:block;margin-top:4px}.cash-lines>div{border-top:1px solid #e3ede8;padding:10px 0}
  .cash-lines span{flex:1 1 230px}.cash-lines b{margin-left:auto}
  .cash-register details{margin:12px 0}.cash-register summary{cursor:pointer;font-weight:650;padding:8px 0}
  .cash-register a,.cash-links button{color:#075b45;text-decoration:underline}
  .cash-links button{background:none;border:0;padding:6px 0;cursor:pointer;font:inherit;text-align:left}
 `}</style>;
}

type ArchiveProof={name:string;url:string;links:string[];groups:{no:string;lines:{date:string;description:string;amount:number;ref?:{file:number;page:number;note:string;warning:string}}[]}[]};
type Activity={proofs?:{archive?:ArchiveProof[];label:string;url:string;amount:number;report?:string;sheet?:string;scan?:string;receipts?:{no:string;date:string;description:string;amount:number}[]}[];kpb?:number;code:string;name:string;budget:number|null;reported:number;pending:number;reserved:number;review:number};
type Analysis={refundWaiting?:number;refundDraft?:number;cashClosed?:boolean;account117?:{year:string;ledger:number;register:number;difference:number}|null;canRestorePreview?:boolean;canRecoverArchive?:boolean;pjumAsOf?:string;tieout?:{advance:number;prepaid:number;expense:number;documents:number|null;difference:number|null;audit:number|null}|null;claimed?:{id:number;number:number;source:string;amount:number}[];kpb?:number;unmappedClaims?:number;historical:boolean;unavailable:boolean;key:string;asOf:string;balance:number;rows:Activity[];budget:number|null;reported:number;pending:number;reserved:number;
 claims:number;review:number;projected:number;extra:number;debt:number;after:number;warnings:string[];source:string|null;url:string|null;
 documents:{step:'director'|'review'|'ready';id:string;number:string;amount:number}[]};
const pct=(a:number,b:number|null)=>b&&b>0?format.format(a*100/b)+'%':'—';
const stage={review:'Pemeriksaan',director:'Persetujuan Direktur',ready:'Siap cair'};
type FundingComparison={amount:number|null;term:boolean}|null;
function activityTieout(d:Analysis,audit:number,stale:boolean){
 const t=d.tieout;
 if(stale||d.key!=='SPMCLS'||!d.asOf.startsWith('2026')||!audit||!t||t.documents===null||
    t.difference!==t.documents-t.expense||t.documents!==d.reported-d.review+(d.kpb??0)||
    ![t.documents,audit,t.expense,t.prepaid,t.advance].every(Number.isSafeInteger))return null;
 const documents=t.documents+audit,ledger=t.expense+t.prepaid;
 return {documents,ledger,residual:documents-ledger};
}
function ActivityPanel({project,asOf,stale,funding}:{funding:FundingComparison;project:Project;asOf:string;stale:boolean}){
 const [result,set]=useState<Analysis|null>(null);
 const [printing,printBusy]=useState(false);
 const [notice,notify]=useState('');
 async function printProject(kind:'financial'|'donor'){
  if(printing||stale)return;
  const page=window.open('','_blank');
  if(!page){notify('Izinkan jendela baru untuk cetak.');return;}
  page.opener=null;
  page.document.body.textContent='Mencocokkan jurnal dan buku besar…';
  printBusy(true);notify('');
  try{
   const res=await fetch('/finance/bank/api?view=project-activity&project='+encodeURIComponent(project.key)+'&print=1',{cache:'no-store'});
   if(!res.ok)throw Error('Gagal memuat jurnal.');
   const fresh=await res.json();
   const view=statement(kind,project,asOf,fresh);
   if(page.closed)return;
   page.document.body.textContent='';
   renderReport(page.document,view);
  }catch(e){
   page.close();notify(e instanceof Error?e.message:'Periksa kembali sumber laporan.');
  }finally{printBusy(false);}
 }
 const [failed,fail]=useState(false);
 const {key,balance}=project;
 const net=projectBalance(project);
 useEffect(()=>{
  const ctrl=new AbortController();
  let busy=false;
  async function load(){
   if(busy||document.hidden)return;
   busy=true;
   try{
    const r=await fetch('/finance/bank/api?view=project-activity&project='+encodeURIComponent(key),{cache:'no-store',signal:ctrl.signal});
    if(!r.ok)throw Error();
    const d:Analysis=await r.json();
    if(d.key!==key||d.balance!==balance||d.asOf!==asOf||!Array.isArray(d.rows))throw Error();
    if(!ctrl.signal.aborted){set(d);fail(false);}
   }catch{if(!ctrl.signal.aborted){fail(true);set(null);}}
   finally{busy=false;}
  }
  load();
  const timer=setInterval(load,60000);
  window.addEventListener('focus',load);
  document.addEventListener('visibilitychange',load);
  return ()=>{ctrl.abort();clearInterval(timer);window.removeEventListener('focus',load);document.removeEventListener('visibilitychange',load);};
 },[key,balance,asOf]);
 const d=result;
 if(!d||d.key!==key||d.asOf!==asOf||d.balance!==balance)return <p role="status">{failed?'Penyerapan belum dapat dicocokkan dengan register. Mencoba kembali otomatis.':'Memeriksa pagu, UM dan PJUM…'}</p>;
 const reason=stale?'Tunggu pembaruan register.':activityProblem(project,asOf,d);
 const exportDraft=()=>{
  if(reason)return;
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([activityCSV(project,asOf,d)],{type:'text/csv;charset=utf-8'}));
  link.download='Draf-kegiatan-'+key+'-'+asOf+'.csv';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),10000);
 };
 const label=d.historical?'Realisasi laporan':d.unavailable?'Belum ada laporan':'PJUM dilaporkan';
 const audit=directAudit(d);
 const control=activityTieout(d,audit,stale);
 const columns=['Kode dan kegiatan','Pagu',label,...(audit?['Pembayaran langsung']:[]),...(d.kpb?['KPB','Realisasi disetujui']:[]),'Serapan termasuk pemeriksaan','Sisa pagu','UM dalam proses',...(d.reserved?['Sudah keluar · belum PJUM']:[]),'Sisa setelah UM'];
 const row=(a:Activity)=>{
  const direct=a.code==="2.1.3"||a.code==="Total"?audit:0;
  const b=a.budget,used=a.reported+(a.kpb??0)+direct;
  const values=[b===null?'—':money(b),d.unavailable?'—':money(a.reported),...(audit?[money(direct)]:[]),...(d.kpb?[money(a.kpb??0),money(used-a.review)]:[]),d.unavailable?'—':pct(used,b),d.unavailable||b===null?'—':money(b-used),money(a.pending),...(d.reserved?[money(a.reserved)]:[]),d.unavailable||b===null?'—':money(b-used-a.pending-a.reserved)];
  return <tr key={a.code}><th scope="row">{a.code==='?'?'':a.code} {a.name}</th>
   {values.map((v,i)=><td key={i} data-title={columns[i+1]} style={{color:v.startsWith('−')?'#9e341b':undefined}}>{v}</td>)}</tr>;
 }
 return <div className="yg-activity">
  <style>{`
   .yg-activity{border-top:1px solid #dbe7e3;padding-top:6px;min-width:0}
   .yg-activity table{width:100%;font-size:12px;border-collapse:collapse;table-layout:auto}
   .yg-activity :is(td,th){text-align:right;padding:8px 5px;border-bottom:1px solid #dbe7e3}
   .yg-activity th:first-child{text-align:left}
   .yg-activity td{white-space:nowrap}
   .yg-activity tfoot,.yg-activity thead{background:#eff6f2;font-weight:650}
   .yg-activity .yg-by-code{container-type:inline-size;overflow:auto}
   @container (max-width:950px){
    .yg-by-code :is(table,tbody,tfoot,tr,th){display:block;width:auto;min-width:0}
    .yg-by-code thead{display:none}
    .yg-by-code th{background:#e9f4ed}
    .yg-by-code td{display:flex;justify-content:space-between;gap:6px;flex-wrap:wrap}
    .yg-by-code td::before{content:attr(data-title);white-space:normal;text-align:left}
   }
  `}</style>
  {!stale&&!!(d.refundWaiting||d.refundDraft||d.claims)&&<section aria-label="Pengembalian dan KPB proyek" className="cash-metrics">
   {!!d.refundWaiting&&<div>Pengembalian UM menunggu pembukuan<b>{money(d.refundWaiting)}</b></div>}
   {!!d.refundDraft&&<div>Potensi sisa UM dari draf<b>{money(d.refundDraft)}</b><small>Belum masuk proyeksi</small></div>}
   {!!d.claims&&<div>KPB proyek dalam proses<b>{money(d.claims)}</b></div>}
   {!!(d.refundWaiting||d.claims)&&<div>Proyeksi saldo setelah pengembalian, UM dan KPB<b>{money(net+(d.refundWaiting??0)-d.pending-d.claims)}</b></div>}
  </section>}
  {key!=='APRIL'&&<CashVisual allocation={project.matched ? project.managementBudget : undefined} funding={funding} d={d} audit={audit} net={net} stale={stale}/>}
  {d.tieout===null&&<p role="status">Jurnal periode ini belum dapat dicocokkan.</p>}
  {d.tieout&&<details open={control?control.residual!==0||d.tieout.advance!==0:d.tieout.difference!==0}>
   <summary>Kontrol buku besar {d.pjumAsOf&&d.pjumAsOf>asOf&&<>· PJUM sampai {date(d.pjumAsOf)} </>}· {control?'Selisih kegiatan '+money(control.residual)+(d.tieout.advance?' · UM terbuka':''):d.tieout.difference===null?'Realisasi belum tersedia':'PJUM dan KPB dikurangi beban '+money(d.tieout.difference)}</summary>
   {control&&<div className="cash-metrics">
    <div>PJUM dan KPB disetujui<b>{money(d.tieout.documents!)}</b></div>
    <div>Pembayaran langsung 2.1.3<b>{money(audit)}</b></div>
    <div>Total kegiatan<b>{money(control.documents)}</b></div>
    <div>Beban dan perubahan biaya dibayar di muka<b>{money(control.ledger)}</b></div>
    <div>Selisih kegiatan<b>{money(control.residual)}</b></div>
   </div>}
   {control&&<p>PJUM dan KPB dikurangi beban {money(d.tieout.difference!)} sebelum memperhitungkan audit dan akun 1141. Alokasi internal MGT diperiksa terpisah.</p>}
   <p>Pergerakan bersih tahun berjalan · Beban {money(d.tieout.expense)} · UM (117) {money(d.tieout.advance)} · Dibayar di muka (1141) {money(d.tieout.prepaid)}</p>
   {d.tieout.audit!==null&&<p>Kode 2.1.3 · Audit dan konsultansi {money(d.tieout.audit)} sudah termasuk dalam beban akun 522. Jangan tambahkan sebagai PJUM.</p>}
   {d.tieout.documents===null&&<p>Pencairan UM tidak dihitung sebagai realisasi. Periksa laporan dan bukti penggunaan dana.</p>}
   {!control&&audit>0&&d.tieout.difference!==null&&<p>Selisih termasuk pembayaran langsung {money(d.tieout.difference+audit)} · Simulasi setelah dikurangi UM dan biaya dibayar di muka {money(d.tieout.difference+audit-d.tieout.advance-d.tieout.prepaid)}</p>}
   {(control?control.residual!==0||d.tieout.advance!==0:d.tieout.difference!==null&&d.tieout.difference+audit!==0)&&<p>Periksa jurnal PJUM, biaya dibayar di muka dan pembayaran langsung sebelum cetak donor. Selisih ini tidak mengubah kas.</p>}
   {key==='MAEARTH'&&d.rows.filter(r=>r.budget!==null&&r.reported>r.budget).map(r=><p key={r.code}>Kode {r.code} melebihi pagu {money(r.reported-(r.budget??0))}. Periksa persetujuan revisi anggaran.</p>)}
  </details>}

  <div className="yg-print">
   <button type="button" disabled={printing||stale} onClick={()=>printProject('donor')}>Cetak laporan donor</button>{' '}
   <button type="button" disabled={printing||stale} onClick={()=>printProject('financial')}>Cetak laporan keuangan</button>
   {notice&&<p role="alert">{notice}</p>}
  </div>
  <details><summary>{key==='APRIL'?'Bukti dan ekspor register':<>Penyerapan per kode kegiatan · {d.rows.length} pos</>}</summary>
   {d.claimed?.map(c=><p key={c.source}><a href={'/finance/advances/claims/'+c.id+'#rincian'}>KPB {c.number}</a> · {money(c.amount)} · {c.source}</p>)}
   <button type="button" onClick={exportDraft} disabled={!!reason}>Ekspor draf anggaran dan realisasi (CSV)</button>
   <button type="button" disabled={!!reason} onClick={()=>previewReport('activity',project,asOf,d)}>Cetak draf / PDF</button>
   <p>{reason||(d.historical?'Menggunakan laporan historis satu kali.':'PJUM dalam pemeriksaan dipisahkan. KPB terpetakan sudah termasuk dalam realisasi.')}</p>
   {d.source&&<p>{(d.url?.startsWith('https://docs.google.com/')||d.url?.startsWith('https://drive.google.com/'))?<a href={d.url} target="_blank" rel="noreferrer">{d.source} ↗</a>:d.source}</p>}
   {d.historical?<p>Realisasi dari laporan historis. Nilai UM dan mutasi tidak ditambahkan lagi.</p>:d.unavailable?null:<p>Realisasi berdasarkan PJUM dilaporkan, termasuk {money(d.review)} yang belum disetujui. Sisa setelah UM memperhitungkan pengajuan aktif dan UM cair yang belum dilaporkan.</p>}
   {key==='APRIL'?d.rows.map(a=>a.proofs?.length?<details key={a.code}><summary>{a.code} · {a.name}</summary>
     {a.proofs.map((f,i)=><p key={i}>{f.url?<a href={f.url} target="_blank" rel="noreferrer">{f.label} ↗</a>:f.label} · {money(f.amount)}</p>)}</details>:null):d.rows.length?<div className="yg-by-code"><table aria-label="Penyerapan per kode kegiatan"><thead><tr>{columns.map(c=><th key={c}>{c}</th>)}</tr></thead>
    <tbody>{d.rows.map(row)}</tbody>
    <tfoot>{row({code:'Total',name:'',budget:d.budget,reported:d.reported,pending:d.pending,reserved:d.reserved,review:d.review,kpb:d.kpb})}</tfoot></table></div>:<p>Belum ada rincian kode pada periode ini.</p>}
  </details>
  {!hasCashPlan(d)&&!!(d.pending||d.claims||d.documents.length)&&<details><summary>Rincian proyeksi UM dan KPB · {money(net+(d.refundWaiting??0)-d.pending-d.claims)}</summary>
   {d.documents.map(r=><p key={r.id}><a href={'/finance/advances?view=um&id='+encodeURIComponent(r.id)}>{r.number}</a> · {stage[r.step]} · {money(r.amount)}</p>)}
   <div className="cash-metrics"><div>Talangan sebelum pengembalian UM<b>{money(d.after)}</b></div></div>
  </details>}
  {d.canRecoverArchive&&<ReceiptRecovery/>}
  {d.canRestorePreview&&<PreviewRestore pen={d.key==='PENABULU'}/>}
  {d.warnings.map(w=><p key={w} role="alert">{w}</p>)}
 </div>;
}

function hasCashPlan(d:Analysis){
 return !d.historical&&(d.key==='SPMCLS'||d.key==='PENABULU');
}
function CashPlan({d,net,stale}:{d:Analysis;net:number;stale:boolean}){
 const due=d.pending+d.claims;
 const covered=due-d.extra;
 const valid=[net,d.balance,d.projected,d.pending,d.claims,d.debt,d.extra,d.after,d.reserved].every(Number.isSafeInteger)
  &&Math.min(d.pending,d.claims,d.debt,d.extra,d.reserved,covered)>=0
  &&net===Math.max(0,d.balance)-d.debt&&d.projected===d.balance-due&&d.after===d.debt+d.extra&&d.extra===Math.max(0,due-Math.max(0,d.balance));
 if(stale||!valid)return <div className="cvline" role="status">Proyeksi ditunda · periksa pembaruan kas dan talangan.</div>;
 if(!due&&!d.reserved&&!d.documents.length)return null;
 return <section className="cvline" aria-label="Proyeksi kas proyek">
 {due>0&&<>
 <div className="cvpair"><strong>Rencana pencairan</strong><b>{money(due)}</b></div>
 <div className="cvbar" role="img" aria-label={'Kas mencukupi '+pct(covered,due)+' dari rencana pencairan'}>
 <i style={{width:covered/due*100+'%',background:'#087965'}}/><i style={{width:d.extra/due*100+'%',background:'#b04322'}}/></div>
 <div className="cvpair"><span>Dari kas tersedia</span><b>{money(covered)}</b></div>
 {d.extra>0&&<div className="cvpair warn"><span>Tambahan talangan</span><b>{money(d.extra)}</b></div>}
 <div className="cvpair"><span>Posisi setelah pencairan, sebelum pengembalian UM</span><b className={net<due?'warn':''}>{money(net-due)}</b></div>
 {d.after>0&&<div className="cvpair"><span>Total talangan setelah pencairan</span><b>{money(d.after)}</b></div>}
 </>}
 {(d.documents.length>0||due>0)&&<details><summary>Rincian UM dan KPB</summary>
 {d.pending>0&&<div className="cvpair">UM dalam proses<b>{money(d.pending)}</b></div>}
 {d.documents.map(r=><div className="cvpair" key={r.id}><a href={'/finance/advances?view=um&id='+encodeURIComponent(r.id)}>{r.number}</a><span>{stage[r.step]}</span><b>{money(r.amount)}</b></div>)}
 {d.claims>0&&<div className="cvpair"><a href="/finance/advances/claims">KPB dalam proyeksi</a><b>{money(d.claims)}</b></div>}
 </details>}
 {d.reserved>0&&<div className="cvpair"><span>UM sudah cair · menunggu PJUM</span><b>{money(d.reserved)}</b></div>}
 </section>;
}

function SourceReview({d}:{d:Analysis}){
 const amount=(n:number)=>money(n*100);
 const source=(id:string,title:string)=><a href={'https://drive.google.com/open?id='+id} target="_blank" rel="noreferrer" style={{display:'inline-block',margin:'6px 12px 0 0',textDecoration:'underline'}}>{title} ↗</a>;
 if(!['CORE25','CORE26','SPM25','MAEARTH'].includes(d.key))return null;
 const quarter=[['I',18219230,18219230],['II',49438000,49438270],['III',14562270,14562270],['IV',17780500,17780000]] as const;
 const annual=quarter.reduce((n,r)=>n+r[1],0),pjum=quarter.reduce((n,r)=>n+r[2],0);
 const mangrove=d.rows.find(r=>r.code==='1');
 return <section style={{background:'#eff7f5',padding:16,borderRadius:12,marginBlock:12,overflowWrap:'anywhere'}} aria-label="Rekonsiliasi dokumen sumber">
 {d.key==='MAEARTH'&&<>
 <h4>Rehabilitasi mangrove · perbedaan volume dan biaya</h4>
 <p>RAB awal 2.000 bibit × Rp15.000 = Rp30.000.000. PJUM 01 mencatat 3.000 bibit × Rp14.000 = Rp42.000.000 termasuk penanaman.</p>
 <p>Kuitansi 5, 13 dan 21 masing-masing Rp14.000.000 untuk Sungai Geniot, Sepahat dan Teluk Piyai Pesisir.</p>
 {mangrove?.budget===3000000000&&mangrove.reported===4200000000&&<p role="alert">Kode 1 melebihi pagu Rp12.000.000. Periksa persetujuan realokasi sebelum mengubah RAB.</p>}
 <p>UM Rp98.424.053 · PJUM Rp98.200.000 · Sisa UM Rp224.053</p>
 {source('18vleP5O5-FKK92fpbE0JL-sCOCwnpXXn','Perjanjian One Earth')}{source('13zkuf1xDvHfxyKfBD1ipiG8cHY5VsPBk','Surat hibah')}{source('1vsFqPaDpLxgaBoDdfIXuFYF8s1Vb04T3','RAB')}{source('1lPcE7KuCqt0gRUEhPelgSocr2r8cMpNh','PJUM 01')}{source('1LgDVL2ugHsXUg3xQ7oFD_vqADy35kCa4','Pengembalian UM')}
 </>}
 {d.key==='SPM25'&&<>
 <h4>September–Desember 2025 · PJUM dan laporan donor</h4>
 <p>Empat PJUM kegiatan Rp89.250.000. Laporan donor juga memuat publikasi Rp3.000.000, audit Rp11.000.000 dan gaji Rp31.000.000.</p>
 <strong>Realisasi donor Rp134.250.000 · Sisa anggaran Rp290.000</strong>
 <p>Pagu Rp134.540.000. Audit melebihi pagu Rp1.000.000 dan gaji di bawah pagu Rp1.000.000. Selisih cakupan Rp45.000.000 sudah termasuk dalam laporan donor.</p>
 <small>Periode mengikuti surat usulan dan lembar Bdown_Expend. Judul Budget Vs Expend masih mencantumkan 2024.</small><br/>
 {source('1svAby_LGI6Dm9Zin6gMl0bWLh-lrEI_5','Surat usulan GEC')}{source('1XA4PTpWCN3IqJwikiKxHzOQSAyDM9c95','RAB')}{source('19NKgrQa4X0KO4DyeGNC1dSxFR494kqGq','Laporan donor')}
 {source('1VJ1FUBDghL7EMBmazM4Cz1nNDReM0jqQ','PJUM 01')}{source('1LD7uA1kFeFRiXmJ5Rb6IAgDECO7a59gT','PJUM 02')}{source('1DIo4V9cSaxyg352bo2meM0OBArChszyq','PJUM 03')}{source('1phlnTCPavJC9K3wfefxGMK6g6TS-PNdf','PJUM 04')}
 </>}
 {d.key==='CORE25'&&<>
 <aside style={{background:'#fff6de',padding:12,borderRadius:8}}>
 {d.cashClosed&&<p>Kas Core Fund 2025 · Ditutup · Sisa dana dialihkan ke Saving Umum YG.</p>}
 {d.account117?<>
  <strong>Akun 117 · {d.account117.difference?'Selisih '+amount(d.account117.difference):'Cocok'}</strong>
  <p>Seluruh proyek · Buku besar {d.account117.year} {amount(d.account117.ledger)} dikurangi UM terbuka {amount(d.account117.register)}.</p>
  {d.account117.difference===pjum&&<p>Selisih sama dengan nilai PJUM Core Fund 2025. Periksa jurnal penyelesaian sebelum membukukan koreksi.</p>}
 </>:<strong>Akun 117 · Data rekonsiliasi belum tersedia</strong>}<br/>
 <a href="/finance/journal?view=jurnal&proyek=AK_CORE_2025&status=all">Periksa jurnal Core Fund 2025</a> · {source('1MOxrm9HXCgLdtGgxo7kdh9rjiTrUcZTY','GL audit 2025')}
 </aside>
 <h4>PKS 013/BP/III/2025 · Rekonsiliasi empat triwulan</h4>
 <div style={{overflowX:'auto'}}><table><thead><tr><th>Triwulan</th><th>Laporan donor</th><th>PJUM 02</th><th>Donor − PJUM</th></tr></thead><tbody>
 {quarter.map(([q,a,b])=><tr key={q}><th>{q}</th><td>{amount(a)}</td><td>{amount(b)}</td><td>{amount(a-b)}</td></tr>)}
 </tbody><tfoot><tr><th>Total</th><td>{amount(annual)}</td><td>{amount(pjum)}</td><td>{amount(annual-pjum)}</td></tr></tfoot></table></div>
 <p>Kolom I hanya memuat Rp82.219.500 sampai triwulan III. Dengan triwulan IV Rp17.780.500, total sesuai pengeluaran akumulasi pada baris 26. {d.cashClosed?'Selisih Rp230 sudah dialihkan ke Saving Umum YG.':'Selisih Rp230 dengan PJUM.'}</p>
 <p>Triwulan II · Wi-Fi Rp1.062.000 di laporan donor dan Rp1.062.270 di PJUM. Triwulan IV · listrik Oktober Rp618.000 di laporan donor dan Rp617.500 di PJUM.</p>
 <h4>Wi-Fi · Tanggal pembayaran terverifikasi sesuai bukti transfer</h4>
 <ul><li><strong>15 April 2025</strong> · Rp354.090 · PJUM baris 43 semula 15 April 2026 · {source('1ouywase89s6f3S2MfRPR_CixALpgfM6P','Bukti triwulan II')}</li>
 <li><strong>16 November 2025</strong> · Rp354.090 · PJUM baris 76 semula 16 November 2026 · {source('1KoPPalZKs4zFtfAghIqaEfcUVznrGGTq','Bukti triwulan IV')}</li></ul>
 {source('1HgXDvDe5vkMfVehjBrGyhkZ-eCg-T83x','PKS')}{source('1Cd4_nKnxZ6sk9oX0_VK-PsC3azp4Sw4y','Laporan akhir')}{source('1C628AugO19n3_s7P4Jnd5bW27r5r1UTU','PJUM 02')}
 </>}
 {d.key==='CORE26'&&<>
 <h4>PKS 005/AK/IV/2026 · April–Desember 2026</h4>
 <p>Kontrak satu termin Rp100.000.000. UM 01/YG_PPR/05/26 tanggal 25 Mei 2026 menggunakan satu pos AK. Lembar PJUM dalam berkas pengajuan masih kosong.</p>
 {d.unavailable&&<p>Realisasi menunggu laporan terverifikasi. Rincian anggaran per kegiatan belum tersedia pada dokumen yang ditelaah.</p>}
 {source('1QDiBw-m8wPVGiB8ClurmMplx8XTZKVq9','PKS 2026')}{source('1k4U9ejKcS837pQTl4pg7_J_BfCET5kzB','Formulir UM')}
 </>}
 </section>
}

function PreviewRestore({pen}:{pen:boolean}){
 const [status,setStatus]=useState('');
 return <details><summary>Pulihkan pratinjau kuitansi · Direktur</summary>
 <p>{pen?'Pilih PDF revisi Kuitansi 03 Rp285.000 (3 halaman) untuk halaman 6–8. PDF lama hanya untuk arsip.':'Gunakan paket pratinjau yang sudah diperiksa.'} Tidak mengubah berkas asli atau jurnal.</p>
 <form onSubmit={async e=>{
  e.preventDefault();
  const file=new FormData(e.currentTarget).get('preview');
  const revision=pen&&file instanceof File&&file.size===789442;
  const six=pen&&file instanceof File&&file.size===9508522;
  if(!(file instanceof File)||(!revision&&!six&&file.size!==12408542)){setStatus('Ukuran paket tidak sesuai.');return}
  setStatus('Memeriksa…');
  try{
   const r=await fetch('/finance/bank/api?view=restore-preview'+(revision?'&page=revision':six?'&page=6':''),{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:file});
   if(!r.ok||!(await r.json()).ok)throw Error();
   setStatus('Pratinjau siap digunakan.');
  }catch{setStatus('Pemulihan gagal. Periksa paket dan koneksi.')}
 }}>
 <input type="file" name="preview" aria-label="Paket pratinjau kuitansi" accept={pen?'.bin,.pdf':'.bin'} required/>
 <button type="submit" disabled={status==='Memeriksa…'||status==='Pratinjau siap digunakan.'}>Pulihkan pratinjau</button>
 <p role="status">{status}</p></form></details>
}
function ReceiptRecovery(){
 const [msg,setMsg]=useState('');
 return <details><summary>Pulihkan indeks bukti · Direktur</summary>
 <p>Tempel isi indeks PJUM yang sudah diperiksa dari Drive. Sistem hanya menyimpan satu salinan privat yang cocok dengan versi terverifikasi. Saldo dan jurnal tidak berubah.</p>
 <form onSubmit={async event=>{
  event.preventDefault();
  const index=String(new FormData(event.currentTarget).get('index')||'').trim();
  setMsg('Memeriksa…');
  try{
   const res=await fetch('/finance/bank/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'recover-receipt-index',index})});
   if(!res.ok||!(await res.json()).ok)throw Error();
   setMsg('Indeks tersedia. Buka kembali tab Anggaran & realisasi.');
  }catch{setMsg('Indeks belum tersimpan. Periksa berkas sumber dan akses Direktur.');}
 }}>
 <textarea name="index" aria-label="Indeks PJUM terverifikasi" autoComplete="off" spellCheck={false} required />
 <button type="submit" disabled={msg==='Memeriksa…'||msg.startsWith('Indeks tersedia')}>Pulihkan indeks bukti</button>
 <p role="status">{msg}</p>
 </form></details>;
}
function SpmAuditEvidence(){
 return <section className="expense-doc" aria-label="Bukti pembayaran langsung audit SPM-CLS">
 <b>Pembayaran langsung · sudah termasuk dalam realisasi</b>
 <div>12 Mei 2026 · Form PD 010 · Rp7.115.000</div>
 <a href="https://drive.google.com/file/d/1fXWQJ81hzkQ5QGLAhz_S4kBq3_AleU60/view" target="_blank" rel="noreferrer">Form PD disetujui ↗</a>
 <a href="https://drive.google.com/file/d/16Ls9XPzHewTo3GyNWDytUBk76zf9W2g2/view" target="_blank" rel="noreferrer">DP audit 50% · Invoice 067 · Rp3.885.000 ↗</a>
 <a href="https://drive.google.com/file/d/1MfUlxP1sSgdMI9Q3Dh3Gi4mLYEcGaAqp/view" target="_blank" rel="noreferrer">Konsultansi akuntansi · Rp3.230.000 ↗</a>
 <div>29 Juni 2026 · CK 923985</div>
 <a href="https://drive.google.com/file/d/1GfHzEpkPaewD9ZM23NYFdPwWK-kI52dz/view" target="_blank" rel="noreferrer">Pelunasan audit · Invoice 081 · Rp3.885.000 ↗</a>
 </section>;
}
function CashVisual({d,net,audit,stale,funding,allocation}:{allocation?:Project["managementBudget"];funding:FundingComparison;d:Analysis;net:number;audit:number;stale:boolean}){
 const [filter,choose]=useState('Semua');
 const approved=d.reported-d.review+(d.kpb??0)+audit;
 const available=!d.unavailable;
 const paid=funding?.amount;
 const gap=fundingGap(d,stale,paid,approved);
 const comparable=gap!==null&&paid!=null;
 const percent=(v:number,b:number|null)=>available&&b!==null&&b>0?Math.min(100,Math.max(0,v/b*100)):0;
 const value=(n:number|null)=>n===null?'—':money(n);
 const projection=net-d.pending-d.claims;
 const coreAdvance=d.key==='CORE26'&&d.unavailable&&!stale&&d.rows.length===1&&d.tieout?.advance===10000000000&&!d.pending&&!d.reserved;
 const rows=d.rows.map(original=>{
  const a=coreAdvance?{...original,reserved:10000000000}:original;
  const used=a.reported-a.review+(a.kpb??0)+(a.code==='2.1.3'?audit:0);
  const over=available&&a.budget!==null&&used>a.budget;
  return {a,used,over};
 });
 const metrics:[string,number|null][]=[];
 if(!hasCashPlan(d)){
 if(d.pending)metrics.push(['UM dalam proses',d.pending]);
 if(d.claims)metrics.push(['KPB dalam proyeksi',d.claims]);
 if(d.pending||d.claims)metrics.push(['Setelah pencairan, sebelum pengembalian UM',projection]);
 if(d.debt)metrics.push(['Talangan berjalan',d.debt]);
 if(d.extra)metrics.push(['Tambahan talangan',d.extra]);
 if(d.reserved)metrics.push(['UM cair · menunggu PJUM',d.reserved]);
 }
 if(d.key==='SPMCLS'&&d.asOf.startsWith('2026')&&!d.historical)metrics.push(['PJUM disetujui',available?d.reported-d.review:null],['Saldo UM (117)',d.tieout?.advance??null]);
 const management=rows.filter(r=>/\b(manajemen|management|overhead)\b/i.test(r.a.name)&&r.a.code!=='?');
 const managed=management.reduce((n,r)=>n+r.used,0);
 const cap=management.every(r=>r.a.budget!==null)?management.reduce((n,r)=>n+(r.a.budget??0),0):null;
 const internal=d.key==='SPMCLS'&&!d.historical&&d.asOf.startsWith('2026')&&available&&!stale&&allocation&&allocation.budget===cap&&management.length===1&&management[0].a.code==='MGT'&&Number.isFinite(allocation.allocated)&&allocation.allocated>=0 ? allocation : null;
 if(internal){
  metrics.push(['Alokasi internal MGT',internal.allocated]);
  if(managed===0&&paid!=null){
   const usage=approved+internal.allocated;
   metrics.length=0;
   metrics.push(['Dana cair',paid],['Penggunaan termasuk alokasi internal',usage],['Dana cair dikurangi penggunaan',paid-usage],['Realisasi dokumen termasuk audit',approved],['Alokasi internal MGT',internal.allocated],['Sisa pagu setelah alokasi',d.budget==null?null:d.budget-usage]);
  }
 }
 const allocationOnly=internal&&managed===0?internal.allocated:0;
 const usage=(r:typeof rows[number])=>r.used+(r.a.code==='MGT'?allocationOnly:0);
 const exceeds=(r:typeof rows[number])=>available&&r.a.budget!==null&&usage(r)>r.a.budget;
 const committed=({a}:typeof rows[number])=>a.pending>0||(a.reserved??0)>0;
 const cols=['Semua','Lebih pagu','Diperiksa','Tanpa pagu','Tanpa realisasi atau UM','UM berjalan'];
 const groups=[rows,rows.filter(exceeds),rows.filter(r=>available&&r.a.review>0),rows.filter(r=>r.a.budget===null),rows.filter(r=>available&&(r.a.budget??0)>0&&usage(r)===0&&!r.a.review&&!committed(r)),rows.filter(committed)];
 const list=groups[cols.indexOf(filter)];
 return <section className="ygcv" aria-label="Kontrol kas dan serapan">
 <style>{`
 .ygcv{container-type:inline-size;color:#143a39;font:14px/1.45 system-ui;margin:16px 0;font-variant-numeric:tabular-nums}
 .ygcv *{box-sizing:border-box;min-width:0;overflow-wrap:anywhere}
 .ygcv .budget-scroll{overflow:auto;border:1px solid #c9dfda;border-radius:12px}
 .ygcv .budget-scroll table{width:100%;min-width:760px;border-collapse:collapse;font-size:13px;table-layout:auto}
 .ygcv .budget-scroll :is(th,td){padding:11px 9px;text-align:right;white-space:nowrap;border-bottom:1px solid #dce9e6}
 .ygcv .budget-scroll tr>:first-child{text-align:left;white-space:normal;min-width:185px;position:sticky;left:0;background:white}
 .ygcv .budget-scroll thead tr>th{background:#103b40;color:white}
 .ygcv .budget-scroll tfoot tr>*{background:#e1f2ed;font-weight:700}
 .ygcv .budget-scroll summary{cursor:pointer;color:#125d52;font-weight:600}
 .ygcv .budget-scroll progress{display:block;width:76px;margin:5px 0 0 auto;accent-color:#108677}
 @media screen {
 @container (max-width:761px){
 .ygcv .budget-scroll{overflow:visible;border:0}
 .ygcv .budget-scroll :is(table,tbody,tfoot){display:block;min-width:0;width:100%}
 .ygcv .budget-scroll thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
 .ygcv .budget-scroll :is(tbody,tfoot) tr{display:block;margin:12px 0;border:1px solid #bad8d3;border-radius:12px;background:white;overflow:hidden}
 .ygcv .budget-scroll tr.warn{border:2px solid #ab361e}
 .ygcv .budget-scroll tr>:first-child{display:block;position:static;min-width:0;padding:12px;background:#edf7f5}
 .ygcv .budget-scroll tr.warn>td:first-child{background:#fff1eb}
 .ygcv .budget-scroll tfoot tr>th:first-child{background:#103b40;color:white}
 .ygcv .budget-scroll summary{padding:11px 0;min-height:44px}
 .ygcv .budget-scroll td[data-label]{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,3fr);gap:4px 8px;white-space:normal;padding:10px 12px;font-variant-numeric:tabular-nums}
 .ygcv .budget-scroll td[data-label]::before{content:attr(data-label);text-align:left;color:#355754;font-weight:600}
 .ygcv .budget-scroll td:last-child{border-bottom:0}
 .ygcv .budget-scroll progress{grid-column:2;width:100%;margin:0}
 .ygcv .budget-scroll tr.warn progress{accent-color:#ab361e}
 .ygcv .budget-scroll .cvpair b{margin-left:auto}
 }
 }
 .ygcv .cvtop,.ygcv .cvgrid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
 .ygcv .cvtop{grid-template-columns:148px 1fr;align-items:center;background:#103b40;color:white;padding:20px;border-radius:18px}
 .ygcv .cvtop small{color:#d4ebe8;font-size:13px}
 .ygcv .expense-doc{white-space:normal;overflow-wrap:anywhere;border-top:1px solid #bddad5;margin-top:9px;padding:8px 0;font-weight:400}
 .ygcv .expense-doc a{display:inline-block;padding:6px 8px 6px 0;text-decoration:underline}
 .ygcv .expense-doc article{padding:8px 0;border-top:1px solid #dce8e6}
 .ygcv .cvpair{display:flex;flex-wrap:wrap;gap:5px 14px;justify-content:space-between;padding:5px 0}
 .ygcv .cvpair b{color:inherit}
 .ygcv .cvgrid{margin:10px 0}
 .ygcv .cvgrid>div,.ygcv .cvline{border:1px solid #d7e4e2;border-radius:12px;padding:14px;background:white}
 .ygcv .cvgrid strong{display:block;font-size:clamp(14px,2cqi,19px);color:#125d52;margin-top:6px}
 .ygcv .cvgrid .warn,.ygcv .warn{color:#ab361e}
 .ygcv .cvfilters{display:flex;gap:6px;flex-wrap:wrap;margin:18px 0 10px}
 .ygcv .cvfilters button{background:#eff5f4;color:#154c48;border:0;border-radius:18px;padding:9px 12px;font:600 13px system-ui;cursor:pointer;min-height:42px}
 .ygcv .cvfilters button[aria-pressed=true]{background:#125c55;color:white}
 .ygcv .cvline{margin:8px 0}
 .ygcv .cvline summary{display:list-item;cursor:pointer;color:#173d40;white-space:normal}
 .ygcv .cvline summary span{font-weight:700}
 .ygcv .cvbar{display:flex;border-radius:8px;height:10px;background:#e2eceb;overflow:hidden;margin:10px 0}
 .ygcv .cvbar i{display:block;background:#108677}
 .ygcv .cvbar i+i{background:#edaa3e}
 .ygcv .cvdot{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:6px}
 .ygcv .cvtop .cvpair{border-bottom:1px solid #ffffff26}
 @container(max-width:690px){.ygcv .cvgrid{grid-template-columns:repeat(2,minmax(0,1fr))}}
 @container(max-width:510px){.ygcv .cvtop,.ygcv .cvgrid{grid-template-columns:1fr}.ygcv .cvtop svg{margin:auto}.ygcv .cvgrid>div{display:flex;flex-wrap:wrap;justify-content:space-between;gap:6px}.ygcv .cvgrid strong{margin:0}}
 `}</style>
 {stale&&<strong role="alert">Data terakhir · pembaruan tertunda</strong>}
 {!!metrics.length&&<div className="cvgrid">{metrics.map(([l,n])=><div key={l}>{l}<strong className={n!==null&&(n<0||l.includes('talangan')&&n>0)?'warn':''}>{value(n)}</strong></div>)}</div>}
 {internal&&managed!==0&&<p role="alert">Cocokkan alokasi MGT dengan dokumen sebelum menggabungkan nilai.</p>}
 <h3>Anggaran dan penggunaan per kegiatan</h3>
 <SourceReview d={d}/>
 {coreAdvance&&<p>UM berjalan mengikuti akun 117 dan ditampilkan satu kali.</p>}
 {d.key==='BPDPKS'&&<p>Riwayat 2025 · GL tab BPDB baris 6 dan 9 memuat UM Rp108.000.000 dan penggantian Rp88.000.000. Cocokkan dengan PJUM dan status register 2025 sebelum memproses ulang.</p>}
 <small>Pilih kode kegiatan untuk melihat bukti. UM berjalan dan dokumen dalam pemeriksaan belum masuk penggunaan.{!!allocationOnly&&' Penggunaan mencakup alokasi MGT satu kali. Talangan tidak menambah biaya.'}</small>
 <div className="cvfilters" role="group" aria-label="Filter serapan">{cols.map((c,i)=><button type="button" key={c} aria-pressed={filter===c} onClick={()=>choose(c)}>{c} · {groups[i].length}</button>)}</div>
 {!available&&<div role="status">Realisasi belum tersedia</div>}
 {!list.length&&<div role="status">Tidak ada kegiatan pada filter ini</div>}
 {!!list.length&&<div className="budget-scroll" role="region" aria-label="Anggaran dan penggunaan" tabIndex={0}>
 <table><thead><tr><th>Kode dan kegiatan</th><th>Anggaran</th><th>{d.key==='SPM25'?'Realisasi PJUM':d.key==='CORE25'?'Realisasi donor':'Penggunaan'}</th><th>{d.key==='SPM25'?'Pagu dikurangi PJUM':'Sisa'}</th><th>Serapan</th><th>UM berjalan</th></tr></thead>
 <tbody>{list.map((r,i)=>{
 const {a,used}=r,total=usage(r),over=exceeds(r);
 const auditProof=d.key==='SPMCLS'&&d.asOf.startsWith('2026')&&!d.historical&&!stale&&available&&a.code==='2.1.3'&&audit===1100000000&&used===audit&&!a.proofs?.length;
 return <tr key={a.code+i} className={over?'warn':''}><td><details><summary>{a.code} · {a.name}{auditProof&&<small> · 3 invoice tertaut</small>}{a.proofs?.some(f=>f.archive?.length)&&<small> · Rincian PJUM</small>}{a.proofs?.some(f=>f.receipts?.length)&&<small> · {a.proofs.reduce((n,f)=>n+(f.receipts?.length||0),0)} kuitansi tertaut</small>}{a.code==='MGT'&&!!allocationOnly&&<small> · Alokasi internal</small>}</summary>
 {a.code==='MGT'&&internal&&<div className="cvpair">Alokasi internal<b>{value(internal.allocated)}</b></div>}
 <div>Realisasi dokumen {available?value(used):'—'}</div>
  {!!a.review&&<div className="cvpair">Diperiksa<b>{available?value(a.review):'—'}</b></div>}
 <div className="cvpair">Sisa setelah penggunaan<b>{available&&a.budget!==null?value(a.budget-total):'—'}</b></div>
 {!!a.pending&&<div className="cvpair">UM dalam proses<b>{value(a.pending)}</b></div>}
 {!!a.reserved&&<div className="cvpair">UM cair menunggu laporan<b>{value(a.reserved)}</b></div>}
 {a.proofs?.map((f,j)=>f.archive?.length?<div className="expense-doc" key={j}>
 <div className="cvpair"><b>Pengeluaran aktual</b><b>{value(f.amount)}</b></div>
 {f.report&&<a href={f.report} target="_blank" rel="noreferrer">Laporan PJUM di sistem ↗</a>}
 {f.url&&!f.archive.some(doc=>doc.url.split('?')[0]===f.url.split('?')[0])&&<a href={f.url} target="_blank" rel="noreferrer">{f.label} ↗</a>}
 {f.archive.map(doc=><section key={doc.url}>
 <a href={doc.url} target="_blank" rel="noreferrer">PJUM · {doc.name} ↗</a>
 {doc.links.map((url,n)=><a key={url} href={url} target="_blank" rel="noreferrer">Bukti{doc.links.length>1?' '+(n+1):''} ↗</a>)}
 {doc.links.some(url=>url.includes('/1OG5ZqO4tqxm14tuILU9nxK7LQbVjLlZg/'))&&d.key==='SPMCLS'&&a.code==='2.1.2'?<p>Invoice Serindit 01226 · 13 Januari 2026 · satu bukti untuk hosting dan domain .org Rp3.000.000 serta domain .or.id Rp270.000.</p>:doc.groups.some(g=>!g.no)&&<small>{doc.groups.filter(g=>!g.no).reduce((n,g)=>n+g.lines.filter(l=>l.ref).length,0)} dari {doc.groups.filter(g=>!g.no).reduce((n,g)=>n+g.lines.length,0)} baris tanpa nomor memiliki rujukan halaman. Periksa catatan tiap baris.</small>}
 {doc.links.some(url=>url.includes('/15OId-fkdRj9LIX5ec1Qgip0gswZ4lTj8/'))&&doc.groups.some(g=>String(g.no)==='10')&&<p>Hotel Berlian · 6–7 Agustus 2025 · halaman 10–12. Tiga kamar berbeda masing-masing Rp317.000. Kuitansi 10 kamar 304 (folio 0027759), 11 kamar 311 (0027758), 12 kamar 310 (0027757).</p>}
 <details><summary>{doc.groups.reduce((s,g)=>s+g.lines.length,0)} baris pengeluaran · {doc.groups.filter(g=>g.no).length} nomor kuitansi</summary>
 {doc.groups.map(g=><article key={g.no}>
 <strong>{g.no?'Kuitansi '+g.no:doc.links.some(url=>url.includes('/1OG5ZqO4tqxm14tuILU9nxK7LQbVjLlZg/'))?'Invoice 01226':'Rincian tanpa nomor pada kolom kuitansi'}</strong>
 {g.lines.map((line,n)=><div className="cvpair" key={n}><span>{line.date&&<small>{line.date.split(' 00:')[0]} · </small>}{line.description}{line.ref&&doc.links[line.ref.file-1]&&<><br/>{d.key==='PENABULU'&&line.ref.note==='Kuitansi 3 · Revisi sesuai PJUM'&&(line.amount===28500000||(line.amount===24000000&&line.ref.page===7))&&doc.links[line.ref.file-1].includes('1Z9_azSGfRLVoSpyz3RmsWp3ykqVOyrRC')?<><PenabuluRevision/><details><summary>Arsip sebelum revisi</summary>{[6,7].map(page=><a key={page} href={'/finance/bank/api?view=receipt-page&file=1FlvkfJFCVoHUcatlpR55-3uVRFcX2p4n&page='+page} target="_blank" rel="noreferrer">Bukti lama hlm. {page} ↗ </a>)}</details></>:<a href={'/finance/bank/api?view=receipt-page&file='+encodeURIComponent(doc.links[line.ref.file-1].split('/')[5])+'&page='+line.ref.page} target="_blank" rel="noreferrer">{line.ref.note&&line.ref.note+" · "}Bukti {line.ref.file} · hlm. {line.ref.page} ↗</a>}{line.ref.warning&&<strong style={{display:"block",color:"#963c19"}}>{line.ref.warning}</strong>}</>}</span><b>{value(line.amount)}</b></div>)}
 </article>)}</details></section>)}</div>:<div className="expense-doc" key={j}>
 <div className="cvpair">{f.url?<a href={f.url} target="_blank" rel="noreferrer">{f.label} ↗</a>:<span>{f.label} · cek arsip</span>}<b>{value(f.amount)}</b></div>
 {f.report&&<a href={f.report} target="_blank" rel="noreferrer">Laporan PJUM ↗</a>}
 {f.sheet&&<a href={f.sheet} target="_blank" rel="noreferrer">Laporan KPB ↗</a>}
 {f.scan&&<a href={f.scan} target="_blank" rel="noreferrer">Bukti kuitansi ↗</a>}
 {f.receipts?.length?<details><summary>Pengeluaran aktual · {f.receipts.length} kuitansi</summary>
 {f.receipts.map(line=><article key={line.no}>
 <small>No. {line.no}{line.date?' · '+line.date.split('-').reverse().join('/'):''}</small>
 <div className="cvpair"><span>{line.description}</span><b>{value(line.amount)}</b></div>
 </article>)}</details>:f.url.includes('view=um')?<small>Menunggu laporan PJUM.</small>:<div><small>Rincian kuitansi belum terverifikasi untuk kode ini.</small></div>}
 </div>)}
 {auditProof?<SpmAuditEvidence/>:!a.proofs?.length&&used>0&&<small>Dokumen per kode belum tertaut</small>}
 </details></td>
 <td data-label="Anggaran">{value(a.budget)}</td><td data-label="Penggunaan">{available?value(total):'—'}</td>
 <td data-label="Sisa">{available&&a.budget!==null?value(a.budget-total):'—'}</td>
 <td data-label="Serapan">{over?'Lebih pagu · ':''}{available?pct(total,a.budget):'—'}
 {available&&a.budget!==null&&a.budget>0&&<progress aria-label={a.code} max={100} value={percent(total,a.budget)}/>}</td>
 <td data-label="UM berjalan">{value(a.pending+(a.reserved??0))}</td></tr>})}</tbody>
 <tfoot>{[...(allocationOnly&&filter==='Semua'?[list.filter(r=>r.a.code!=='MGT')]:[]),list].map((part,i)=>{
 const total=part.reduce((sum,r)=>sum+usage(r),0);
 const full=filter==='Semua'&&part===list;
 const budget=full?d.budget:part.some(r=>r.a.budget===null)?null:part.reduce((sum,r)=>sum+(r.a.budget??0),0);
 return <tr key={i}><th>{full?'Total proyek':part===list?'Total filter':'Subtotal kegiatan'}</th>
 <td data-label="Anggaran">{value(budget)}</td><td data-label="Penggunaan">{available?value(total):'—'}</td><td data-label="Sisa">{available&&budget!==null?value(budget-total):'—'}</td>
 <td data-label="Serapan">{available?pct(total,budget):'—'}</td><td data-label="UM berjalan">{value(part.reduce((sum,r)=>sum+r.a.pending+(r.a.reserved??0),0))}</td></tr>})}</tfoot>
 </table></div>}
 <details className="cvline"><summary>Realisasi dokumen dan perbandingan dengan pencairan</summary>
 <div className="cvtop">
 <svg width="142" height="142" viewBox="0 0 140 140" role="img" aria-label={'Serapan '+(available?pct(approved,d.budget):'belum tersedia')}>
 {[{n:100,c:'#365b60'},{n:percent(approved+d.review,d.budget),c:'#f9bd52'},{n:percent(approved,d.budget),c:'#52dfc1'}].map(t=><circle key={t.c} cx="70" cy="70" r="58" fill="none" stroke={t.c} strokeWidth="12" transform="rotate(-90 70 70)" pathLength="100" strokeDasharray={t.n+' 100'}/>)}
 <text x="70" y="69" textAnchor="middle" fontSize="19" fill="white" fontWeight="700">{available?pct(approved,d.budget):'—'}</text>
 <text x="70" y="88" textAnchor="middle" fontSize="11" fill="#cbe8e6">DARI PAGU</text></svg>
 <div>{([['Pagu',d.budget,'#9fbdbe'],[d.historical?'Realisasi historis':'Realisasi disetujui',available?approved:null,'#52dfc1'],['Dalam pemeriksaan',available?d.review:null,'#f9bd52'],['Sisa setelah realisasi',available&&d.budget!==null?d.budget-approved:null,'#c3d7de']] as [string,number|null,string][]).map(([l,n,c])=><div className="cvpair" key={l}><small><i className="cvdot" style={{background:c}}/>{l}</small><b>{value(n)}</b></div>)}</div></div>
 {funding&&<div className="cvline" aria-label="Pembanding dana cair">
 <div className="cvpair"><strong>{funding.term?'Termin cair':'Penerimaan proyek'} · {value(funding.amount)}</strong>
 <b className={comparable&&approved>paid?'warn':''}>Serapan {comparable?pct(approved,paid):'—'}</b></div>
 {comparable?<><progress style={{width:'100%',accentColor:approved>paid?'#ab361e':'#087965'}} aria-label="Serapan terhadap dana cair" max={paid} value={Math.min(paid,Math.max(0,approved))}/>
 <div className="cvpair"><span>{approved>paid?'Realisasi melebihi penerimaan':'Penerimaan dikurangi realisasi'}</span><b>{money(Math.abs(gap))}</b></div></>:<small>{paid===0?'Belum ada penerimaan proyek':d.pjumAsOf&&d.pjumAsOf!==d.asOf?'Periode PJUM dan kas berbeda':'Pembanding belum tersedia'}</small>}
 </div>}
 {!!management.length&&<details className="cvline"><summary>{internal?'Realisasi manajemen berdasarkan dokumen':'Serapan pos manajemen'} · {available?pct(managed,cap):'—'}
 <span className="cvbar"><i style={{width:percent(managed,cap)+'%'}}/></span>
 <span className="cvpair">{available?value(managed):'—'} / {value(cap)}</span></summary>
 {management.map(r=><div className="cvpair" key={r.a.code}>{r.a.code} · {r.a.name}<b>{available?value(r.used):'—'}</b></div>)}</details>}
 {internal&&<p>Alokasi internal MGT {money(internal.allocated)} ({pct(internal.allocated,cap)}) terpisah dari realisasi dokumen. {managed!==0?'Total gabungan menunggu pencocokan agar tidak dihitung dua kali.':'Penggunaan internal mengikuti tanggal kas dan PJUM masing-masing. Alokasi tidak menambah beban donor.'}</p>}
 </details>
 {hasCashPlan(d)&&<CashPlan d={d} net={net} stale={stale}/>}

 </section>;
}
