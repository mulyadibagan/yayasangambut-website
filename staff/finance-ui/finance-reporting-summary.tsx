'use client';
import {useEffect,useState,useRef} from 'react';
import {periodYears,financeYear,umGroups,normalizeUmSnapshot,pairedFinanceView} from './paired-finance';
const money=(v:number)=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(v/100);
export default function FinanceReportingSummary(){
 const [consistency,setConsistency]=useState<any>(null),[consistencyError,setConsistencyError]=useState(false);
 const [data,setData]=useState<any>(null),[error,setError]=useState(''),[year,setYear]=useState(financeYear);
 useEffect(()=>{
  const sync=()=>setYear(document.querySelector<HTMLElement>('[data-yg-period]')?.dataset.ygPeriod||financeYear());
  sync();
  window.addEventListener('yg-period',sync);
  return ()=>window.removeEventListener('yg-period',sync);
 },[]);
 useEffect(()=>{const controller=new AbortController();let active=true,busy=false;
  const load=async()=>{if(busy)return;busy=true;try{const r=await fetch('/finance/integration/api',{cache:'no-store',signal:controller.signal});if(!r.ok)throw Error('Status UM–PJUM belum dapat dimuat.');const body=normalizeUmSnapshot(await r.json());if(!body.projects?.every((p:any)=>p.requests.every((r:any)=>Array.isArray(r.reports))))throw Error('Data UM–PJUM sedang diperbarui.');if(active){setData(body);setError('');}}catch(e:any){if(active&&e.name!=='AbortError')setError(e.message);}finally{busy=false;}};
  async function loadConsistency(){
   try{
    const res=await fetch('/finance/bank/api?view=finance-consistency',{cache:'no-store',signal:controller.signal});
    if(!res.ok)throw Error('Rekonsiliasi belum tersedia.');
    const report=await res.json();
    if(active){setConsistency(report);setConsistencyError(false);}
   }catch{if(active&&!controller.signal.aborted)setConsistencyError(true);}
  }
  loadConsistency();
  load();const focus=()=>{if(!document.hidden){load();loadConsistency();}};window.addEventListener('focus',focus);const timer=setInterval(focus,60000);return()=>{active=false;controller.abort();clearInterval(timer);window.removeEventListener('focus',focus);};
 },[]);
 const view=pairedFinanceView(data),states=umGroups;
 const years=periodYears([...view.years,'2025','2026']).slice().sort();
 const selected=years.includes(year)?year:'';
 return <section className="yg-reporting-summary" aria-label="Status UM dan PJUM"><header><h2>Status UM &amp; PJUM</h2><label>Tahun <select aria-label="Tahun status UM dan PJUM" value={selected} onChange={e=>setYear(e.target.value)}><option value="">Seluruh tahun</option>{years.map((y:string)=><option key={y}>{y}</option>)}</select></label></header><p><a href={"/finance/um-pjum?year="+selected}>UM dan PJUM {selected}</a> · <a href={"/finance/bank?year="+selected}>Mutasi {selected}</a> · <a href="/finance/journal">Jurnal umum</a></p>{error&&<p role="alert">{error}{data&&' Menampilkan data terakhir.'}</p>}{!data&&!error&&<p role="status">Memuat status UM–PJUM…</p>}{data&&selected&&!view.years.includes(selected)&&<p role="status">Belum ada UM cair pada tahun {selected}. Pilih Seluruh tahun untuk melihat arsip.</p>}{data&&<div className="yg-reporting-cards">{states.map(([status,label])=>{const group=pairedFinanceView(data,{year:selected,status}),url='/finance/um-pjum?'+new URLSearchParams({year:selected,status});return <a href={url} key={status}><span>{label}</span><strong>{group.rows.length}<small> UM</small></strong><span>{money(group.totals.amount)}</span></a>;})}</div>}{consistency&&<details className="yg-summary-details">
  <summary>Rekonsiliasi kas dan dokumen · {consistency.asOf}</summary>
  {consistencyError&&<p role="alert">Pembaruan tertunda. Menampilkan pemeriksaan terakhir.</p>}
  <p>Mandiri {money(consistency.registerBalance)} · Buku Besar {consistency.bookBalance===null?'belum tersedia':money(consistency.bookBalance)} · Selisih {consistency.difference===null?'belum dapat dihitung':money(consistency.difference)}</p>
  <p>{consistency.openBankRows} mutasi perlu verifikasi jurnal · {consistency.unlinkedJournalCount} jurnal kas tanpa mutasi terhubung</p>
  <p>{consistency.projectIssues.length?('Kas proyek perlu ditelusuri: '+consistency.projectIssues.join(', ')):'Mutasi kas proyek cocok dengan Lembar Kas.'}</p>
  <p>{consistency.unmatchedPaidClaims} KPB dibayar perlu pencocokan mutasi · {consistency.advanceIssues} catatan UM/PJUM perlu diperiksa</p>
  {!!consistency.advanceDetails?.length&&<ul>{consistency.advanceDetails.map((issue:any,index:number)=><li key={index}>{issue.url?<a href={issue.url}>{issue.number}</a>:issue.number}{issue.title?' · '+issue.title:''} · {issue.reason}</li>)}</ul>}
  {!!consistency.historicalIssues?.length&&<details><summary>{consistency.historicalIssues.length} catatan saldo historis</summary><ul>{consistency.historicalIssues.map((issue:any,index:number)=><li key={index}>{issue.id} · {issue.reason}</li>)}</ul></details>}
  <p><a href="/finance/journal?view=rekonsiliasi-bank">Rekonsiliasi Mandiri</a> · <a href="/finance/bank">Lembar Kas</a> · <a href="/finance/advances/claims">Register KPB</a></p>
 </details>}{consistencyError&&!consistency&&<p role="alert">Rekonsiliasi kas dan dokumen belum dapat dimuat.</p>}<p><a href={'/finance/um-pjum?'+new URLSearchParams({year:selected})}>Lihat pasangan UM–PJUM →</a></p><style>{`.yg-reporting-summary{margin:20px 0;padding:20px;border:1px solid #dce5de;border-radius:12px;background:#fff}.yg-reporting-summary header{display:flex;justify-content:space-between;align-items:center;gap:16px}.yg-reporting-summary h2{margin:0;font-size:1.1rem}.yg-reporting-summary label,.yg-reporting-summary p{font-size:.8rem}.yg-reporting-summary select{padding:6px;border:1px solid #dce5de;border-radius:6px;background:#fff}.yg-reporting-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(180px,100%),1fr));gap:20px;margin-top:18px}.yg-reporting-cards a{display:grid;gap:7px;color:#294e3d;text-decoration:none;border-left:2px solid #c7d9ce;padding-left:14px}.yg-reporting-cards span{font-size:.8rem}.yg-reporting-cards strong{font-size:1.6rem}.yg-reporting-cards small{font-size:.8rem;font-weight:400}.yg-summary-details{margin:16px 0;border-top:1px solid #dce5de;padding-top:12px}.yg-summary-details>summary{cursor:pointer;font-size:.9rem;font-weight:600}@media(max-width:600px){.yg-reporting-cards{gap:10px}.yg-reporting-cards a{padding-left:8px}.yg-reporting-cards span{font-size:.72rem}}`}</style></section>;
}


export function CurrentFinancePeriod(){
 const current=financeYear();
 const [period,setPeriod]=useState(current);
 const ref=useRef<HTMLDivElement>(null);
 function choose(year:string){
  const el=ref.current;
  if(!el)return;
  // The legacy dashboard mounts the live panel in its 2026 branch.
  const legacy=Array.from(el.parentElement?.querySelectorAll<HTMLButtonElement>(':scope > button')??[]);
  const panel=legacy.find(b=>b.textContent?.trim()===(year===current?'2026':year));
  if(panel&&!panel.classList.contains('active'))panel.click();
  el.dataset.ygPeriod=year;
  setPeriod(year);
  window.dispatchEvent(new Event('yg-period'));
 }
 return <div ref={ref} data-yg-period={period} role="group" aria-label="Tahun ringkasan" style={{display:'flex',gap:4}}>
  <style>{'.year-switch:has(> [data-yg-period]) > button{display:none!important}'}</style>
  {Array.from(new Set(['2025','2026',current])).map(year=><button type="button" key={year} aria-pressed={period===year} className={period===year?'active':''} style={{minHeight:36,padding:'6px 10px',borderRadius:7,border:0,cursor:'pointer',background:period===year?'#104b40':'#edf6f3',color:period===year?'white':'#104b40'}} onClick={()=>choose(year)}>{year}</button>)}
 </div>;
}
