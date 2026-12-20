'use client';
import {useEffect,useLayoutEffect,useRef,useState,type ReactNode} from 'react';

type Entry={id:string;date:string;description:string;amount:number;kind:string;links:{url:string;label:string}[]};
type Project={key:string;opening:number;incoming:number;outgoing:number;internal:number;closeout:number;balance:number;matched:boolean;rows:Entry[];fundingPosition?:{outstanding:number;net:number};managementBudget?:{budget:number;allocated:number;remaining:number}};
type Report={asOf:string;projects:Project[]};
const format=new Intl.NumberFormat('id-ID',{minimumFractionDigits:2,maximumFractionDigits:2});
const money=(n:number)=>(n<0?'−':'')+'Rp'+format.format(Math.abs(n)/100);
const date=(s:string)=>new Date(s+'T12:00:00Z').toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const aliases:Record<string,string>={AK_CORE_2025:'CORE25',__APRIL:'APRIL'};

export function useProjectCash(selection:ReactNode,april:boolean){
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
 },[selection,april]);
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
 const project=report?.asOf.startsWith(selected.year)&&selected.year?report.projects.find(p=>p.key===selected.key):undefined;
 return {root,project,asOf:report?.asOf||'',error,...selected};
}
type State=ReturnType<typeof useProjectCash>;

function Lines({rows}:{rows:Entry[]}){
 return <div className="cash-lines">{rows.map(r=><div key={r.id}>
  <span>{date(r.date)} · {r.kind}<br/>{r.description}
   {r.links.map(link=><a key={link.url} href={link.url} target="_blank" rel="noreferrer"> {link.label} ↗</a>)}</span>
  <b>{money(r.amount)}</b>
 </div>)}</div>;
}

export function ProjectCash({state}:{state:State}){
 const {project:p,asOf,name,error}=state;
 const [archive,setArchive]=useState(false);
 if(state.key==='ARC3')return null;
 if(!p)return error?<p role="alert">Lembar Kas belum dapat dimuat. Periksa tanggal arsip. Informasi di bawah berasal dari arsip.</p>:!asOf?<p className="yg-cash-loading" role="status">Memuat saldo dari Lembar Kas…</p>:<p role="status">Arsip proyek · Saldo terkini tidak tersedia untuk periode ini.</p>;
 const difference=p.opening+p.incoming-p.outgoing+(p.internal||0)-(p.closeout||0)-p.balance;
 const incoming=p.rows.filter(r=>r.amount>0);
 const metrics:[string,number][]=[['Saldo awal',p.opening],['Dana masuk',p.incoming],['Dana keluar',-p.outgoing]];
 if(p.internal)metrics.push(['Alokasi internal bersih',p.internal]);
 if(p.closeout)metrics.push(['Dipindahkan ke saving umum',-p.closeout]);
 return <section data-source="register" className={'cash-register '+(archive||p.key==='APRIL'?'':'cash-current')} aria-label={'Lembar Kas '+name} data-live-spm-management={p.managementBudget&&!archive?'true':undefined}>
  <div className="cash-title yg-balance"><div><h3>{name}{p.closeout>0&&p.balance===0&&<em>Ditutup</em>}</h3>Per {date(asOf)}</div><div><small>{p.fundingPosition?'Kas tersedia':'Saldo proyek'}</small><strong>{money(p.balance)}</strong></div></div>
  {p.fundingPosition&&<div className="cash-metrics" aria-label="Posisi bersih pendanaan SPM-CLS">
   <div>Talangan Saving Umum belum kembali<b>{money(p.fundingPosition.outstanding)}</b></div>
   <div>Posisi bersih setelah talangan<b>{money(p.fundingPosition.net)}</b></div>
  </div>}
  {p.managementBudget&&<section aria-label="Pagu manajemen SPM-CLS terkini">
   <h4>Pagu manajemen SPM-CLS</h4>
   <div className="cash-metrics">
    <div>Pagu manajemen<b>{money(p.managementBudget.budget)}</b></div>
    <div>Total alokasi manajemen<b>{money(p.managementBudget.allocated)}</b></div>
    <div>Sisa pagu manajemen<b>{money(p.managementBudget.remaining)}</b></div>
   </div>
  </section>}
  {error&&<p role="alert">Pembaruan tertunda. Angka terakhir yang berhasil dimuat masih ditampilkan.</p>}
  <div className="cash-metrics yg-totals">{metrics.map(([label,n])=><div key={label}>{label}<b>{money(n)}</b></div>)}</div>
  {difference!==0&&<p role="alert">Selisih antara perhitungan mutasi dan saldo register {money(difference)}. Periksa Lembar Kas.</p>}
  {!p.matched&&<p role="alert">Total alokasi transaksi berbeda dari register. Periksa pembagian mutasi di Lembar Kas.</p>}
  <details><summary>Rincian dana masuk · {incoming.length} transaksi</summary>
  {!incoming.length&&<p>Belum ada dana masuk pada periode ini.</p>}
  {['Penerimaan proyek','Pengembalian UM','Kredit lain'].map(kind=>{
   const group=incoming.filter(r=>r.kind===kind);
   return group.length?<details key={kind}>
    <summary>{kind} · {group.length} transaksi · {money(group.reduce((n,r)=>n+r.amount,0))}</summary>
    <Lines rows={group}/>
   </details>:null;
  })}
  </details>
  {!state.mutations&&<details><summary>Seluruh mutasi · {p.rows.length} transaksi</summary><Lines rows={p.rows}/></details>}
  <div className="cash-links"><a href="/finance/bank">Lembar Kas ↗</a>
   {p.key!=='APRIL'&&<button type="button" aria-expanded={archive} onClick={()=>setArchive(!archive)}>{archive?'Tutup arsip':'Arsip, rencana kerja dan proyeksi'}</button>}
  </div>
  {archive&&<p>{p.managementBudget?'Arsip dan rencana kerja · Untuk total alokasi dan sisa pagu manajemen terkini, gunakan angka pada Lembar Kas di atas.':'Arsip dan proyeksi · Angka berikut mengikuti tanggal masing-masing laporan.'}</p>}
 </section>;
}

export function CurrentMovements({state}:{state:State}){
 const p=state.project;
 if(!p||!state.mutations)return null;
 return <section className="cash-register"><h3>Mutasi Lembar Kas · {p.rows.length} transaksi</h3>
  <Lines rows={p.rows}/><p>Saldo per {date(state.asOf)} <b>{money(p.balance)}</b></p>
  <h4>Arsip dan bukti sebelumnya</h4></section>;
}

export function CashStyles(){
 return <style>{`
  .project-dossier>[data-live-spm-management='true']~.spm-cls-activity-review,
  .project-dossier>[data-live-spm-management='true']~.spm-workplan{display:none!important}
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
