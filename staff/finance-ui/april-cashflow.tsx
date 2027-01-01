'use client';
import {retireSpmCards} from './cash-control.js';
import {titles,aprilRoute,projectKey,projectRank,isProjectClosed,jakartaDay} from './project-order.js';
import {useProjectCash,ProjectCash,CashStyles} from './project-cash';
import AramcoLive from './aramco-live';
import {Children,cloneElement,isValidElement,useLayoutEffect,useEffect,useRef,useState,Fragment} from 'react';
import type {ReactNode,ReactElement,FormEvent} from 'react';
import baselineHistory from './finance-history.json';
import {useLiveBankHistory,FinanceControl} from './live-bank';
import {aprilCash,aprilFunding,aprilServiceReceipt,aprilCreditKind} from './april-cash-policy';
const money=(n:number)=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(n);
type ActivityBudget={
 code:string;name:string;management:boolean;advanceEligible?:boolean;annualBudget:number;periodBudget:number;
 legacyUm:number;disbursed:number;reported:number;reportDraft:number;pending:number;remaining:number|null;
};
type TimelineActivity={
 code:string;title:string;months:string;state:string;group?:string;budgetCode:string|null;
};
const percent=(amount:number,pagu:number)=>pagu>0?new Intl.NumberFormat('id-ID',{style:'percent',maximumFractionDigits:1}).format(amount/pagu):'—';
const date=(s:string)=>s?new Date(s+'T12:00:00').toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric'}):'—';
export function AprilProjectShell({children}:{children:ReactNode}){
 const [jpik,setJpik]=useState(false);
 const [active,setActive]=useState(()=>typeof window!=='undefined'&&window.location.hash===aprilRoute);
 useEffect(()=>{
  const selectApril=()=>{
   if(window.location.hash!==aprilRoute)return;
   chosen.current=true;
   setJpik(false);setActive(true);
   // The dashboard shortcut is a one-time selection, not a persistent filter.
   try{window.history.replaceState(window.history.state,'','#kas-proyek');}
   catch{/* Fall back to native fragment navigation below. */}
   if(window.location.hash===aprilRoute)window.location.replace('#kas-proyek');
  };
  selectApril();
  window.addEventListener('hashchange',selectApril);
  return ()=>window.removeEventListener('hashchange',selectApril);
 },[]);
 const cashView=useProjectCash(children,active,jpik);
 const [pane,setPane]=useState(0);
 const unified=!active&&!!cashView.project;
 useLayoutEffect(()=>setPane(0),[cashView.key,cashView.year]);
 useLayoutEffect(()=>{
  const root=cashView.root.current;
  if(!root||active||cashView.key!=='SPMCLS'||cashView.year!=='2026')return;
  const sync=()=>retireSpmCards(root);
  sync();
  const observer=new MutationObserver(sync);
  observer.observe(root,{childList:true,subtree:true,characterData:true});
  return ()=>{observer.disconnect();retireSpmCards(root,true);};
 },[active,cashView.key,cashView.year,cashView.root]);
 const current=cashView.year && cashView.asOf.startsWith(cashView.year);
 const chosen=useRef(false);
 const today=jakartaDay();
 function orderedProjects(nodes:ReactNode){
  const seen=new Set<string>();
  const options=Children.toArray(nodes).filter(node=>{
   if(!isValidElement<{value?:string}>(node)||!node.props.value)return true;
   const code=projectKey(node.props.value);
   if(code==='APRIL'&&node.props.value!=='__APRIL')return false;
   if(seen.has(code))return false;
   seen.add(code);
   return true;
  });
  const row=(node:ReactNode)=>{
   const key=isValidElement<{value?:string}>(node)?projectKey(node.props.value):'';
   return (current && cashView.portfolio.find(item=>item.key===key)) || {key};
  };
  // Use register order for equal ranks, including the closed group.
  const index=new Map(cashView.portfolio.map((item,i)=>[item.key,i] as const));
  const rank=(node:ReactNode)=>index.get(row(node).key)??Number.MAX_SAFE_INTEGER;
  return options.sort((a,b)=>projectRank(row(a),today).localeCompare(projectRank(row(b),today))||(current?rank(a)-rank(b):0))
   .map(node=>{
    if(!isValidElement<{children?:ReactNode}>(node))return node;
    const item=row(node);
    return cloneElement(node,{},titles[item.key]??node.props.children,isProjectClosed(item)?' · Ditutup':null);
   });
 }
 // Only choose a default for an initially closed project. Preserve explicit selections.
 useEffect(()=>{
  if(chosen.current||!current||!cashView.project)return;
  chosen.current=true;
  if(!isProjectClosed(cashView.project)||location.search||!['','#kas-proyek'].includes(location.hash))return;
  const select=cashView.root.current?.querySelector<HTMLSelectElement>('.dossier-selector select');
  const first=Array.from(select?.options??[]).find(opt=>!opt.disabled&&cashView.portfolio.some(item=>item.key===projectKey(opt.value)&&!isProjectClosed(item)));
  if(select&&first&&first.value!==select.value){
   select.value=first.value;
   select.dispatchEvent(new Event('change',{bubbles:true}));
  }
 },[current,cashView.project,cashView.portfolio,cashView.root]);
 function controls(node:ReactNode):ReactNode{return Children.map(node,child=>{
  if(!isValidElement(child))return child;const el=child as ReactElement<any>,p=el.props;
  if(el.type==='select'){
   const pending=!cashView.asOf&&!cashView.error;
   return <>{pending&&<span role="status">Memuat daftar proyek…</span>}{cloneElement(el,{hidden:pending||p.hidden,style:pending?{...p.style,display:'none'}:p.style,value:jpik?'JPIK-GCI-2027':active?'__APRIL':p.value,onChange:(e:any)=>{chosen.current=true;
    const selected=e.target.value==='JPIK-GCI-2027';
    setJpik(selected);
    if(selected){setActive(false);return;}
    if(e.target.value==='__APRIL')setActive(true);else{setActive(false);
    p.onChange?.(e);}}},orderedProjects([p.children,<option key="APRIL" value="__APRIL">APRIL Dayun</option>,cashView.year>='2026'&&<option key="JPIK-GCI-2027" value="JPIK-GCI-2027">JPIK GCI · Riau</option>]))}</>;
  }
  return p.children?cloneElement(el,{},controls(p.children)):el;
 });}
 return <section ref={cashView.root} className="project-dossier yg-cash-view" data-project={cashView.key} data-period={cashView.year}><CashStyles/><style>{`.project-dossier.yg-cash-view{--ink:#153e36;--edge:#dbe7e3;--teal:#086551;font-variant-numeric:tabular-nums;min-width:0}
.project-dossier.yg-cash-view>:is(.arc-register,.cash-register){padding:0 18px 12px;border-radius:16px;border:1px solid var(--edge);margin:0 0 16px;background:#fff;overflow-wrap:anywhere;font-size:14px}
.yg-cash-view :is(.arc-register,.cash-register)>.yg-balance{margin:0 -18px 12px;padding:21px 22px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;border-radius:15px 15px 0 0;background:linear-gradient(115deg,#103d36,#126551);color:#e0f3ed;font-size:13px}
.yg-cash-view .yg-balance h3{font-size:21px!important;color:white!important;margin:0 0 5px!important;line-height:1.25}
.yg-cash-view .yg-balance strong{display:block;color:#fff;font-size:clamp(21px,2vw,29px);line-height:1.3;letter-spacing:-.025em}
.yg-cash-view .yg-balance>div:last-child{text-align:right}
.yg-cash-view .yg-balance em{display:inline-block;margin-left:8px;vertical-align:middle;font:600 11px system-ui;letter-spacing:.04em;padding:4px 9px;border-radius:14px;background:#cff0d9;color:#134a35}
.yg-cash-view .yg-balance small{font-size:12px;color:#d7f2e9}
.yg-cash-view :is(.arc-register,.cash-register)>.yg-totals{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:12px 0}
.yg-cash-view .yg-totals>div{background:#f2f7f5;border-radius:9px;padding:12px;color:#47635b;font-size:13px}
.yg-cash-view .yg-totals b{color:var(--ink);display:block;font-size:clamp(14px,1.25vw,18px);margin-top:5px}
.yg-cash-view :is(.arc-register,.cash-register)>details,.yg-cash-view>details.yg-fold{margin:0;border-top:1px solid var(--edge)}
.yg-cash-view :is(.arc-register,.cash-register)>details>summary,.yg-cash-view>details.yg-fold>summary{font-size:14px;color:var(--ink);font-weight:650;cursor:pointer;padding:13px 2px;margin:0;line-height:1.4}
.yg-cash-view summary::marker{color:var(--teal)}
.yg-cash-view summary:hover,.yg-cash-view summary:focus-visible{color:var(--teal);background:#f5faf8}
.yg-cash-view .yg-meta{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:12px;color:#526b64;margin:8px 0 0}
.yg-cash-view>nav[aria-label]{display:flex!important;gap:7px!important;flex-wrap:wrap!important;min-height:0!important;margin:10px 0!important;padding:6px!important;background:#eef5f2;border-radius:10px}
.yg-cash-view>nav[aria-label]>:is(a,button){flex:1 1 auto!important;min-height:38px!important;padding:9px 12px!important;font-size:13px!important;line-height:1.35!important;text-align:center;border-radius:7px!important}
.yg-cash-view>nav button[aria-pressed=true]{background:#14594b!important;color:white!important}
.yg-cash-view>.yg-fold,.yg-cash-view>.april-budget-detail,.yg-cash-view>.dossier-rollforward{box-sizing:border-box;background:white;border:1px solid var(--edge);border-radius:12px;padding:14px;margin:12px 0;min-width:0}
.yg-cash-view>details.yg-fold{padding:0 14px;margin:9px 0}
.yg-cash-view>details.yg-fold[open]{padding-bottom:12px}
.yg-cash-view .yg-fold>.april-budget-detail{margin:0;padding:0;border:none}
.yg-cash-view .yg-fold>.april-budget-detail>h3:first-child{font-size:15px;margin:6px 0 10px}
.yg-cash-view>.yg-funds dl{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:8px!important}
.yg-cash-view>.yg-funds dl>div:nth-child(3n+1){background:#e5f5ec;border-left:3px solid #1b856a}
.yg-cash-view .yg-funds .april-metric-value{text-decoration-style:dotted;text-underline-offset:4px}
.yg-cash-view .aramco-cash-timeline-heading small,.yg-cash-view .aramco-cash-timeline-heading p,.yg-cash-view .aramco-plan-heading>div>small{display:none}
.yg-cash-view[data-project="SPMCLS"][data-period="2026"] [data-legacy-spm]{display:none!important}
.yg-cash-view .aramco-review-summary article,.yg-cash-view .aramco-review-flags span{min-width:0;overflow-wrap:anywhere}
.yg-cash-view .aramco-review-summary article:not(.primary) strong,.yg-cash-view .aramco-review-flags b{font-size:clamp(13px,1.1vw,16px)}
@media(max-width:760px){
 .project-dossier.yg-cash-view>.dossier-project-rail{display:none!important}
 .yg-cash-view>.dossier-topbar .dossier-selector,.yg-cash-view>.dossier-topbar select{display:block!important;width:100%!important;max-width:100%}
 .yg-cash-view>.dossier-topbar{display:grid!important;grid-template-columns:1fr!important;gap:8px!important}
 .yg-cash-view :is(.arc-register,.cash-register)>.yg-balance{display:block;padding:16px}
 .yg-cash-view .yg-balance>div:last-child{text-align:left;margin-top:12px}
 .yg-cash-view :is(.arc-register,.cash-register)>.yg-totals,.yg-cash-view .arc-register .arc-metrics,.yg-cash-view>.yg-funds dl{grid-template-columns:1fr!important;gap:4px!important}
 .yg-cash-view .yg-totals>div,.yg-cash-view .arc-register .arc-metrics>div,.yg-cash-view>.yg-funds dl>div{display:flex!important;justify-content:space-between;align-items:center;flex-wrap:wrap;padding:9px!important;gap:4px}
 .yg-cash-view .yg-totals b,.yg-cash-view .arc-register .arc-metrics b,.yg-cash-view>.yg-funds dd{font-size:14px!important;margin:0!important}
 .yg-cash-view>nav[aria-label]>*{max-width:100%;white-space:normal!important}
 .yg-cash-view .aramco-review-summary,.yg-cash-view .aramco-review-flags{grid-template-columns:repeat(auto-fit,minmax(min(155px,100%),1fr))!important}
 .yg-cash-view .cash-lines>div{align-items:flex-start;gap:6px}
 .yg-cash-view .cash-lines b{margin-left:0}
 .yg-cash-view .april-budget-detail,.yg-cash-view .yg-fold{max-width:100%;overflow-wrap:anywhere}
}
.project-dossier.yg-cash-view>.yg-cash-loading~:is(header,.dossier-rollforward,.linked-project-status,.funding-history),
.project-dossier.yg-cash-view>.cash-current~:is(header,.funding-history,.penabulu-linked,.spm-workplan,.ppcf-overall,.ip-ledger,.core25-settlement),
.project-dossier.yg-cash-view>.cash-current~section:not([class]):has(~nav[aria-label="Rincian proyek"]){display:none!important}
.project-dossier[data-project="ARC3"][data-period="2026"]:not(:has(>.arc-register))>:is(header,.dossier-rollforward,.linked-project-status,.funding-history,.aramco-review-summary,.aramco-review-flags,.aramco-activity-review,.aramco-cash-timeline){display:none!important}
.yg-cash-view>.cash-register[data-source] .cash-links{border-top:1px solid var(--edge);padding:10px 0 0;margin-top:6px;font-size:13px}
.yg-cash-view>.cash-register[data-source] details details{padding-left:12px;border-left:2px solid #bad8cb}
.yg-cash-view .cash-lines>div{font-size:13px;line-height:1.5;padding:11px 4px}
.yg-cash-view .cash-lines>div:hover{background:#f2f8f5}
.yg-cash-view .cash-lines b{white-space:nowrap}
.yg-cash-view>.cash-register[data-source] .yg-totals{grid-template-columns:repeat(auto-fit,minmax(min(180px,100%),1fr))}
.yg-cash-view .yg-totals>div{min-width:0;overflow-wrap:anywhere}
.yg-cash-view>.dossier-year-filter,.yg-cash-view>.dossier-um-summary{border-radius:10px;background:#f4f8f7;color:#173d34;gap:8px;flex-wrap:wrap}
.yg-cash-view>.dossier-period-result{font-size:13px;line-height:1.5;margin:8px 0 14px}
.yg-cash-view :is(.activity-cashflow-heading,.spm-workplan-heading) h3{font-size:17px;line-height:1.4}
.yg-cash-view>.dossier-transaction-list summary,.yg-cash-view>details>summary{cursor:pointer;font-size:14px;line-height:1.45;font-weight:650;color:#145547}
.yg-cash-view>details:not(.yg-fold,.april-budget-detail){border-top:1px solid var(--edge);padding:12px 0}
.yg-cash-view .cash-register [role=alert]{border-left:3px solid #bb6900;padding:10px;background:#fff6e3;color:#764608}
@media(max-width:760px){.yg-cash-view>.cash-register[data-source] .yg-totals{grid-template-columns:1fr!important}.yg-cash-view>.cash-register .cash-lines b{white-space:normal}.yg-cash-view>.dossier-um-summary{display:grid!important;grid-template-columns:repeat(auto-fit,minmax(min(145px,100%),1fr))!important}}
`}</style>{Children.map(children,child=>{
  if(!isValidElement(child))return active||jpik?null:child;const el=child as ReactElement<any>;
  if(el.props.className==='dossier-topbar')return controls(el);
  if(el.props.className==='dossier-project-rail'){
   if(jpik)return <JpikRegister/>;
   const register=<ProjectCash key={cashView.key} state={cashView} pane={unified?pane:0}/>;
   if(active)return <AprilCashflow view={cashView}>{register}</AprilCashflow>;
   return <Fragment>{unified&&<nav aria-label="Rincian kas proyek">
    {['Ringkasan','Anggaran & realisasi','Arus kas','UM, PJUM & dokumen'].map((label,i)=><button key={label} type="button" aria-pressed={pane===i} onClick={()=>setPane(i)}>{label}</button>)}
   </nav>}{register}{(!unified||pane===3)&&<AramcoLive selection={children} shared={cashView.project?.key==='ARC3'}/>}</Fragment>;
  }
  if(el.type==='style')return el;
  return jpik||active||unified&&pane!==3?null:el;
 })}{!jpik&&!active&&(!unified||pane===3)&&<FinanceControl/>}<style>{'.dossier-rollforward .april-metric-value{font:inherit;color:inherit;background:transparent;border:0;padding:0;text-decoration:underline;text-underline-offset:3px;cursor:pointer}.april-budget-detail{margin:16px 0;border-top:1px solid #dbe3de;padding-top:16px}.april-budget-detail summary{cursor:pointer;font-weight:700}.april-budget-detail table{width:100%;border-collapse:collapse;font-size:.9rem;margin-top:12px}.april-budget-detail th,.april-budget-detail td{padding:10px 12px;border-bottom:1px solid #e3e9e5;text-align:left}.april-budget-detail .amount{text-align:right;white-space:nowrap}.april-budget-detail .scroll{overflow:auto}@media(max-width:640px){.april-budget-detail th,.april-budget-detail td{padding:8px}}'}</style></section>;
}
type JpikData={name:string;cash:null|{incoming:number;outgoing:number;balance:number};
 activities:{code:string;name:string;budget:number;remaining:number;draft:number;pending:number;disbursed:number;reported:number;
 detailLines:{description:string;quantity:number;times:number;days:number;rate:number}[]}[]};
function JpikRegister(){
 const [data,setData]=useState<JpikData|null>(null);
 const [error,setError]=useState(false);
 const [tab,setTab]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();
  fetch('/finance/advances/jpik?view=summary',{signal:controller.signal,cache:'no-store'})
   .then(r=>{if(!r.ok)throw Error();return r.json()})
   .then(d=>{if(!Array.isArray(d.activities))throw Error();setData(d)})
   .catch(()=>{if(!controller.signal.aborted)setError(true)});
  return ()=>controller.abort();
 },[]);
 if(error)return <p role="alert">Kas JPIK belum dapat dimuat. Muat ulang halaman.</p>;
 if(!data)return <p role="status">Memuat kas JPIK GCI…</p>;
 const {cash,activities}=data;
 const total=activities.reduce((s,a)=>s+a.budget,0);
 return <>
  <nav aria-label="Rincian kas proyek">{['Ringkasan','Anggaran & realisasi','Arus kas','UM, PJUM & dokumen'].map((label,i)=><button type="button" key={label} aria-pressed={tab===i} onClick={()=>setTab(i)}>{label}</button>)}</nav>
  <section className="cash-register cash-current" data-source="jpik" aria-label="Lembar Kas JPIK GCI">
   <div className="yg-balance"><div><h3>{data.name}</h3>JPIK-GCI-2027 · PIC Zamharir</div><div>Saldo proyek<strong>{cash?money(cash.balance):'Belum tersedia'}</strong></div></div>
   <div className="yg-totals"><div>Dana masuk<b>{cash?money(cash.incoming):'Belum tersedia'}</b></div><div>Dana keluar<b>{cash?money(cash.outgoing):'Belum tersedia'}</b></div><div>Pagu kontrak<b>{money(total)}</b></div></div>
   {tab===0&&<p>PT Diamond Raya Timber · 14 Desember 2026 – 15 Maret 2027</p>}
   {tab===2&&<p>Saldo hanya mencakup mutasi yang tertaut ke proyek. Pagu dan rencana termin tidak menambah kas.</p>}
   {tab!==2&&activities.map(a=><div className="cash-lines" key={a.code}>
    <h4>{a.code} · {a.name} · {money(a.budget)}</h4>
    {tab===1&&a.detailLines.map(l=><div key={l.description}><span>{l.description}</span><b>{money(l.quantity*l.times*l.days*l.rate)}</b></div>)}
    {tab===3?<p>Draf {money(a.draft)} · Dalam proses {money(a.pending)} · Dicairkan {money(a.disbursed)}</p>:<p>PJUM {money(a.reported)} · Sisa pagu UM {money(a.remaining)}</p>}
   </div>)}
   {tab===3&&<a href="/finance/advances?project=JPIK-GCI-2027">Lihat UM dan PJUM</a>}
   <p><a href="/finance/advances/jpik">Rincian RAB Annex II</a></p>
  </section>
 </>;
}
function AprilMobileTableStyles(){
 return <style>{`
  .april-mobile-field{display:none}
  @media(max-width:640px){
   .april-budget-detail .april-mobile-fit{min-width:0}
   .april-budget-detail .april-mobile-fit table{min-width:0;table-layout:fixed}
   .april-budget-detail .april-mobile-fit th,.april-budget-detail .april-mobile-fit td{
    overflow-wrap:anywhere;white-space:normal;
   }
   .april-mobile-fit:not(.april-mobile-stack) .amount{width:42%}
   .april-mobile-stack table,.april-mobile-stack tbody{display:block}
   .april-mobile-stack thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
   .april-mobile-stack tbody tr{
    display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.55rem .75rem;
    padding:.7rem;margin-bottom:.55rem;border:1px solid #d9e6dd;border-radius:.4rem;
   }
   .april-budget-detail .april-mobile-stack tbody :is(th,td){display:block;min-width:0;padding:0;border:0;text-align:left}
   .april-mobile-stack tbody [data-mobile-wide]{grid-column:1 / -1}
   .april-mobile-field{display:block;font-size:.8rem;color:#476457;font-weight:600}
   #klaim-kegiatan form :is(input,select){max-width:100%;box-sizing:border-box}
   #klaim-kegiatan .april-mobile-stack input{width:100%;min-width:0}
  }
 `}</style>;
}
type ProjectAdvance={id:string;number:string;activity:string;total:number;status:string;paidDate:string|null;paymentReference:string|null};
const advanceStatus:Record<string,string>={draft:'Draf UM',returned:'UM dikembalikan',submitted:'Pemeriksaan Keuangan',checked:'Persetujuan Direktur',approved:'Siap dicairkan',disbursed:'Menunggu PJUM',pjum_draft:'Draf PJUM',pjum_returned:'PJUM dikembalikan',pjum_submitted:'Pemeriksaan PJUM',pjum_checked:'Menunggu Persetujuan',settlement:'Penyelesaian selisih',closed:'Selesai',cancelled:'Dibatalkan'};
function useAprilData<T>(url:string,message:string){
 const [value,setValue]=useState<T|null>(null),[error,setError]=useState('');
 useEffect(()=>{
  const controller=new AbortController();
  let busy=false;
  async function refresh(){
   if(busy||document.hidden||document.querySelector('#klaim-kegiatan form:focus-within'))return;
   busy=true;
   try{
    const response=await fetch(url,{cache:'no-store',signal:controller.signal});
    if(!response.ok)throw Error(message);
    const next=await response.json();
    if(!controller.signal.aborted){setValue(next);setError('');}
   }catch{if(!controller.signal.aborted)setError(message);}
   finally{busy=false;}
  }
  refresh();
  const timer=window.setInterval(refresh,60000);
  window.addEventListener('focus',refresh);
  document.addEventListener('visibilitychange',refresh);
  return ()=>{controller.abort();clearInterval(timer);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};
 },[url,message]);
 return [value,setValue,error] as const;
}
function AprilAdvances(){
 const [records,,error]=useAprilData<ProjectAdvance[]>('/finance/advances/api/project-advances?id=APRIL','Daftar UM belum dapat dimuat.');
 return <section className="april-budget-detail"><h3>Uang muka kegiatan</h3>
  {error?<p role="alert">{error}</p>:records===null?<p role="status">Memuat pengajuan UM…</p>:records.length===0?<p>Belum ada pengajuan UM yang dapat ditampilkan.</p>:
   <div className="april-mobile-fit april-mobile-stack"><table role="table"><thead role="rowgroup"><tr role="row"><th>Nomor UM</th><th>Kegiatan</th><th>Status</th><th>Tanggal pencairan</th><th>Referensi pencairan</th><th className="amount">Nilai UM</th></tr></thead>
   <tbody role="rowgroup">{records.map(row=><tr key={row.id} role="row">
    <th scope="row" role="rowheader" data-mobile-wide><span className="april-mobile-field" aria-hidden="true">Nomor UM</span><a href={'/finance/advances?project=APRIL&view=um&id='+encodeURIComponent(row.id)}>{row.number}</a></th>
    <td role="cell" data-mobile-wide>{row.activity}</td>
    <td role="cell"><span className="april-mobile-field" aria-hidden="true">Status</span>{advanceStatus[row.status]||row.status}</td>
    <td role="cell"><span className="april-mobile-field" aria-hidden="true">Tanggal pencairan</span>{row.paidDate?date(row.paidDate):'—'}</td>
    <td role="cell"><span className="april-mobile-field" aria-hidden="true">Referensi pencairan</span>{row.paymentReference||'—'}</td>
    <td role="cell" className="amount"><span className="april-mobile-field" aria-hidden="true">Nilai UM</span>{money(row.total)}</td>
   </tr>)}</tbody></table></div>}
 </section>;
}
type MonthlyBankRow = {date?:string|null; description:string; credit:number; debit:number; funding?:'services'|'activities'};
const fundingLabels={services:'Dana jasa',activities:'Dana kegiatan',pending:'Belum diklasifikasikan'};
type AprilFunding = keyof typeof fundingLabels;

type AprilBankRow = MonthlyBankRow & {
 id:string; rawDate?:string|null; reference?:string; dateIssue?:string|boolean|null;
 evidence?:Array<{label?:string;url:string}>;
};

// Bank history uses allocation IDs. The project register uses the parent bank ID.
function withAprilDocuments(row:AprilBankRow,project?:ReturnType<typeof useProjectCash>['project']){
 if(project?.key!=='APRIL'||row.dateIssue||!row.date||!row.id)return row;
 const id=row.id.split(':').slice(0,2).join(':');
 const matches=project.rows.filter(entry=>entry.id===id&&entry.date===row.date&&entry.amount===row.credit-row.debit);
 if(matches.length!==1||!matches[0].links?.length)return row;
 const evidence=[...(row.evidence??[])];
 const identity=(url:string)=>url.match(/^https:\/\/(?:drive|docs)\.google\.com\/(?:file|spreadsheets|document)\/d\/([\w-]+)/)?.[1]??url;
 const seen=new Set(evidence.map(item=>identity(item.url)));
 for(const link of matches[0].links){
  if(!link.url||seen.has(identity(link.url)))continue;
  seen.add(identity(link.url));
  evidence.push({url:link.url,label:link.url.endsWith('/finance/advances/claims/3#rincian')?'KPB 2 · Bagian APRIL Dayun':link.label});
 }
 return {...row,evidence};
}

function aprilEvidence(row:AprilBankRow){
 const links=new Map((row.evidence??[]).map(item=>[item.url,item.label?.trim()||'Buka bukti']));
 if(row.credit>0&&aprilFunding(row)==='services'&&!Array.from(links.values()).some(label=>label.includes('10/YG-RAPP/26'))){
  links.set('https://drive.google.com/file/d/1ySUuEAzGDYW9dWf_e2YxL36z9oWglRhI/view','Invoice 10/YG-RAPP/26');
 }
 return [...links];
}

function AprilTransactionTable({rows}:{rows:AprilBankRow[]}){
 if(!rows.length)return <p role="status">Tidak ada transaksi yang sesuai.</p>;
 return <div className="scroll"><table>
  <thead><tr><th scope="col">Tanggal</th><th scope="col">Mutasi dan bukti</th><th scope="col">Dana</th><th scope="col" className="amount">Masuk</th><th scope="col" className="amount">Keluar</th></tr></thead>
  <tbody>{rows.map(row=>{
   const evidence=aprilEvidence(row);
   return <tr key={row.id}>
    <td>{row.date&&!row.dateIssue?date(row.date):row.rawDate||'Tanggal perlu verifikasi'}</td>
    <th scope="row">{row.description}
     {row.reference&&row.reference!=='-'&&<div>Ref. {row.reference}</div>}
     <div>{evidence.length?evidence.map(([url,label])=><div key={url}><a href={url} target="_blank" rel="noopener">{label} ↗</a></div>):'Bukti belum tertaut'}</div>
    </th>
    <td>{fundingLabels[aprilFunding(row)]}</td>
    <td className="amount">{row.credit?money(row.credit/100):'—'}</td>
    <td className="amount">{row.debit?money(row.debit/100):'—'}</td>
   </tr>;
  })}</tbody>
 </table></div>;
}

type AprilMutationSelection = {month?:string; funding?:AprilFunding; direction:'in'|'out'};

function AprilMutations({rows,selection,onBack}:{rows:AprilBankRow[];selection?:AprilMutationSelection;onBack?:()=>void}){
 const details=useRef<HTMLDetailsElement>(null);
 const summary=useRef<HTMLElement>(null);
 useEffect(()=>{
  if(!selection||!details.current)return;
  details.current.open=true;
  summary.current?.focus({preventScroll:true});
  details.current.scrollIntoView({block:'start'});
 },[selection]);
 const [query,setQuery]=useState('');
 const [month,setMonth]=useState<string>(selection?.month??'');
 const [funding,setFunding]=useState<string>(selection?.funding??'');
 const [direction,setDirection]=useState<string>(selection?.direction??'');
 const [evidenceStatus,setEvidenceStatus]=useState('');
 const monthOf=(row:AprilBankRow)=>row.date&&!row.dateIssue?row.date.slice(0,7):'';
 const monthLabel=new Intl.DateTimeFormat('id-ID',{month:'long',year:'numeric',timeZone:'UTC'});
 const months=[...new Set(rows.map(monthOf).filter(Boolean))].sort().reverse();
 const search=query.trim().toLocaleLowerCase('id-ID');
 const filtered=rows.filter(row=>{
  const links=aprilEvidence(row);
  const hasEvidence=links.length>0;
  return (!month||(month==='unknown'?!monthOf(row):monthOf(row)===month))
   &&(!funding||aprilFunding(row)===funding)
   &&(!direction||(direction==='in'?row.credit>0:row.debit>0))
   &&(!evidenceStatus||hasEvidence===(evidenceStatus==='linked'))
   &&(!search||[row.description,row.reference,...links.map(([,label])=>label)].some(value=>value?.toLocaleLowerCase('id-ID').includes(search)));
 }).sort((a,b)=>(b.date??'').localeCompare(a.date??''));
 return <details className="april-budget-detail april-mutations" ref={details} open>
  <summary ref={summary}>Mutasi &amp; Bukti APRIL Dayun</summary>
  {onBack&&<button type="button" className="april-back-to-cashflow" onClick={onBack}>Kembali ke Cashflow</button>}
  <div className="april-mutation-filters">
   <label>Cari mutasi atau bukti<input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
   <label>Periode<select value={month} onChange={e=>setMonth(e.target.value)}><option value="">Semua bulan</option>
    {months.map(value=><option key={value} value={value}>{monthLabel.format(new Date(value+'-01T00:00:00Z'))}</option>)}
    {rows.some(row=>!monthOf(row))&&<option value="unknown">Tanggal perlu verifikasi</option>}
   </select></label>
   <label>Kelompok dana<select value={funding} onChange={e=>setFunding(e.target.value)}><option value="">Semua dana</option>
    {Object.entries(fundingLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}
   </select></label>
   <label>Arah kas<select value={direction} onChange={e=>setDirection(e.target.value)}><option value="">Semua transaksi</option><option value="in">Kas masuk</option><option value="out">Kas keluar</option></select></label>
   <label>Bukti<select value={evidenceStatus} onChange={e=>setEvidenceStatus(e.target.value)}><option value="">Semua status</option><option value="linked">Bukti tertaut</option><option value="missing">Bukti belum tertaut</option></select></label>
  </div>
  {filtered.length>0&&<p role="status">{filtered.length} dari {rows.length} transaksi</p>}
  <AprilTransactionTable rows={filtered}/>
  <style>{`
   .april-mutations{scroll-margin-top:1.5rem}
   .april-back-to-cashflow{margin:.65rem 0 0;padding:.35rem .65rem;border:1px solid #9bb5a4;border-radius:5px;color:#1c6048;background:#fff;font:inherit;cursor:pointer}
   .april-back-to-cashflow:hover,.april-back-to-cashflow:focus-visible{background:#e3efe7}
   .april-back-to-cashflow:focus-visible{outline:2px solid #22664f;outline-offset:2px}
   .april-mutations>summary:focus-visible{outline:2px solid #22664f;outline-offset:4px}
   .april-mutation-filters{display:flex;flex-wrap:wrap;gap:.65rem;margin:.75rem 0;padding:.75rem;background:#f0f6f2;border:1px solid #dbe7df;border-radius:8px}
   .april-mutation-filters label{display:grid;gap:.3rem;min-width:0;font-size:.875rem;font-weight:600}
   .april-mutation-filters input,.april-mutation-filters select{font:inherit;font-weight:400;max-width:100%;padding:.3rem .45rem;background:#fff;border:1px solid #adc3b5;border-radius:4px}
  `}</style>
 </details>;
}

function AprilMonthlyCashflow({start,end,services,transactions,onViewMutations}:{
 start:string; end:string; services:ActivityBudget[]; transactions:AprilBankRow[];
 onViewMutations:(selection:AprilMutationSelection,origin:HTMLButtonElement)=>void;
}){
 const first = start.slice(0,7);
 const last = end.slice(0,7);
 const period = /^(\d{4})-(0[1-9]|1[0-2])$/;
 const from = first.match(period), to = last.match(period);
 if(!from||!to||first>last||!services.length)return null;

 const startIndex = Number(from[1])*12 + Number(from[2])-1;
 const endIndex = Number(to[1])*12 + Number(to[2])-1;
 const monthCount = Math.max(12,endIndex-startIndex+1);
 const label = new Intl.DateTimeFormat('id-ID',{month:'long',year:'numeric',timeZone:'UTC'});
 const cashGroups:AprilFunding[]=['services','activities'];
 if(transactions.some(row=>aprilFunding(row)==='pending'))cashGroups.push('pending');
 const bankByMonth = new Map<string,{credit:number;debit:number}>();
 for(const transaction of transactions){
  const month=transaction.date?.slice(0,7);
  if(transaction.dateIssue||!month||!period.test(month))continue;
  const key=month+'-'+aprilFunding(transaction);
  const total=bankByMonth.get(key)??{credit:0,debit:0};
  total.credit+=transaction.credit;
  total.debit+=transaction.debit;
  bankByMonth.set(key,total);
 }
 const monthlyAllocations = services.map(row=>{
  const gross=row.annualBudget/12;
  return {code:row.code,name:row.name.split(' – ').at(-1),gross:Math.round(gross),net:Math.round(gross*98/100)};
 });
 const grossTotal=monthlyAllocations.reduce((sum,row)=>sum+row.gross,0);
 const netTotal=monthlyAllocations.reduce((sum,row)=>sum+row.net,0);

 return <details className="april-budget-detail april-monthly">
  <summary>Cashflow bulanan APRIL Dayun</summary>
  <p className="april-monthly-note">Pilih nominal kas untuk melihat mutasi dan bukti.</p>
  <table className="april-monthly-summary">
   <thead><tr>
    <th scope="col">Bulan</th>
    <th scope="col">Alokasi kontrak</th>
    {cashGroups.map(group=><th key={group} scope="col" className="april-monthly-fund">{fundingLabels[group]}</th>)}
   </tr></thead>
   <tbody>{Array.from({length:monthCount},(_,offset)=>{
    const monthDate=new Date(Date.UTC(Number(from[1]),Number(from[2])-1+offset,1));
    const month=monthDate.toISOString().slice(0,7);
    return <tr key={month}>
     <th scope="row">{label.format(monthDate)}</th>
     <td>{offset<12?<><span>Bruto {money(grossTotal)}</span><span>Neto {money(netTotal)}</span></>:'—'}</td>
     {cashGroups.map(group=>{
      const actual=bankByMonth.get(month+'-'+group);
      return <td key={group}>{actual?<div className="april-monthly-links">
       {([['in','Masuk',actual.credit],['out','Keluar',actual.debit]] as const).map(([direction,caption,amount])=>amount>0&&
        <button key={direction} type="button" className="april-monthly-link"
         aria-label={caption+' '+money(amount/100)+' · '+fundingLabels[group]+' · '+label.format(monthDate)}
         onClick={event=>onViewMutations({month,funding:group,direction},event.currentTarget)}
        ><span>{caption}</span><strong>{money(amount/100)}</strong></button>)}
      </div>:'—'}</td>;
     })}
    </tr>;
   })}</tbody>
  </table>
  <details className="april-monthly-team">
   <summary>Lihat alokasi bulanan per orang</summary>
   <table>
    <thead><tr><th scope="col">Nama</th><th scope="col">Bruto</th><th scope="col">Neto setelah 2%</th></tr></thead>
    <tbody>{monthlyAllocations.map(row=><tr key={row.code}>
     <th scope="row">{row.name}</th><td>{money(row.gross)}</td><td>{money(row.net)}</td>
    </tr>)}</tbody>
    <tfoot><tr><th scope="row">Total</th><td>{money(grossTotal)}</td><td>{money(netTotal)}</td></tr></tfoot>
   </table>
  </details>
  <p className="april-monthly-note">Alokasi kontrak berlaku untuk 12 bulan. Neto memperhitungkan potongan termin 2%. Payroll dicatat terpisah.</p>
  <style>{`
   .april-budget-detail.april-monthly table{width:100%;min-width:0;table-layout:fixed}
   .april-budget-detail.april-monthly th,.april-budget-detail.april-monthly td{padding:3px 8px;line-height:1.3;vertical-align:top;white-space:normal;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
   .april-monthly td span{display:inline-block;margin-right:.65em}
   .april-monthly-summary thead{background:#eef5f0}
   .april-monthly-summary thead .april-monthly-fund{background:#e3efe7}
   .april-monthly-summary tbody tr:nth-child(even){background:#f8faf9}
   .april-monthly-links{display:flex;flex-wrap:wrap;gap:3px 8px}
   .april-monthly-link{display:inline-flex;flex-wrap:wrap;align-items:baseline;gap:0 .25em;padding:1px 4px;border:0;border-radius:4px;background:transparent;color:#1c6048;font:inherit;text-align:left;cursor:pointer;overflow-wrap:anywhere}
   .april-monthly-link span{margin:0}
   .april-monthly-link strong{text-decoration:underline;text-underline-offset:2px}
   .april-monthly-link:hover,.april-monthly-link:focus-visible{background:#e3efe7}
   .april-monthly-link:focus-visible{outline:2px solid #22664f;outline-offset:1px}
   .april-monthly-team,.april-monthly-note{margin-top:8px}
   .april-monthly-note{font-size:.875rem}
   @media(max-width:600px){.april-budget-detail.april-monthly th,.april-budget-detail.april-monthly td{padding:3px;font-size:.75rem}.april-monthly td span{display:block;margin:0}}
  `}</style>
 </details>;
}


const claimStatuses={reviewed:'Rekap diperiksa',submitted:'Diajukan',accepted:'Disetujui APRIL'};
type ActivityClaim={version:number;period:string;status:keyof typeof claimStatuses;document:string;items:{code:string;amount:number}[]};

function AprilActivityClaim({claim, budget, budgetVersion, activities, onSave}:{
 claim:ActivityClaim|null;budget:{periodTotal:number;periodStart:string;periodEnd:string};
 budgetVersion?:number;activities:ActivityBudget[];onSave:(claim:ActivityClaim)=>void;
}){
 const [notice,setNotice]=useState(''),[saving,setSaving]=useState(false);
 const amounts=new Map(claim?.items.map(item=>[item.code,item.amount] as const));
 const total=claim?.items.reduce((sum,item)=>sum+item.amount,0)??0;
 const coveredBudget=activities.filter(row=>amounts.has(row.code)).reduce((sum,row)=>sum+row.periodBudget,0);
 const names=new Map(activities.map(row=>[row.code,row.name] as const));

 async function save(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(saving)return;
  const fields=new FormData(event.currentTarget);
  const items=activities.map(row=>({code:row.code,amount:Number(fields.get('amount:'+row.code))})).filter(row=>row.amount!==0);
  setSaving(true);
  setNotice('');
  try {
   const response=await fetch('/finance/advances/api/april-activity-claim',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({budgetVersion,version:claim?.version??0,period:fields.get('period'),
     status:fields.get('status'),document:fields.get('document'),items})
   });
   const saved=await response.json();
   if(!response.ok)throw Error(saved.error||'Klaim belum tersimpan.');
   onSave(saved);
   setNotice('Klaim tersimpan. Serapan termin sudah diperbarui.');
  } catch(error) {
   setNotice(error instanceof Error?error.message:'Klaim belum tersimpan.');
  } finally {
   setSaving(false);
  }
 }
 return <section className="april-budget-detail" id="klaim-kegiatan" aria-labelledby="april-claim-title">
  <h3 id="april-claim-title">Klaim dana kegiatan</h3>
  {claim?<><p>{claim.period} · Pengajuan ke APRIL · <strong>{claimStatuses[claim.status]}</strong></p>
  <div className="april-mobile-fit"><table><thead><tr><th scope="col">Ringkasan</th><th scope="col" className="amount">Nilai</th></tr></thead>
   <tbody>
    <tr><th scope="row">Pagu seluruh kegiatan termin · {date(budget.periodStart)} – {date(budget.periodEnd)}</th><td className="amount">{money(budget.periodTotal)}</td></tr>
    <tr><th scope="row">Pagu kegiatan yang tercantum dalam klaim</th><td className="amount">{money(coveredBudget)}</td></tr>
    <tr><th scope="row">Total klaim kegiatan</th><td className="amount"><strong>{money(total)}</strong></td></tr>
    <tr><th scope="row">Klaim terhadap seluruh pagu termin</th><td className="amount">{percent(total,budget.periodTotal)}</td></tr>
    <tr><th scope="row">Klaim terhadap pagu kegiatan yang diklaim</th><td className="amount">{percent(total,coveredBudget)}</td></tr>
    <tr><th scope="row">Selisih pagu termin terhadap klaim</th><td className="amount">{money(budget.periodTotal-total)}</td></tr>
   </tbody></table></div>
  <details><summary>Rincian klaim per kegiatan</summary><div className="april-mobile-fit">
   <table><thead><tr><th scope="col">Kegiatan</th><th scope="col" className="amount">Nilai klaim</th></tr></thead>
    <tbody>{claim.items.map(item=><tr key={item.code}><th scope="row">{item.code} · {names.get(item.code)??'Kode di luar anggaran terkini'}</th><td className="amount">{money(item.amount)}</td></tr>)}</tbody>
   </table></div></details>
  <p><a href={claim.document} target="_blank" rel="noopener noreferrer">Buka dokumen pendukung ↗</a></p>
  </>:<p>Belum ada klaim kegiatan yang tercatat untuk termin ini.</p>}
  {budgetVersion!=null&&<details><summary>{claim?'Perbarui data klaim':'Catat klaim kegiatan'}</summary>
   <form key={claim?.version??0} onSubmit={save}>
    <p>Isi total kumulatif per kegiatan untuk termin ini. Gunakan tautan rekap apabila ada beberapa berkas klaim.</p>
    <p><label>Periode klaim <input name="period" defaultValue={claim?.period} maxLength={100} required /></label></p>
    <p><label>Status <select name="status" defaultValue={claim?.status??'reviewed'}>
     {Object.entries(claimStatuses).map(([key,label])=><option key={key} value={key}>{label}</option>)}
    </select></label></p>
    <p><label>Tautan dokumen Google Drive <input name="document" type="url" maxLength={1000} defaultValue={claim?.document} required /></label></p>
    <div className="april-mobile-fit april-mobile-stack"><table role="table"><thead role="rowgroup"><tr role="row"><th>Kegiatan</th><th className="amount">Pagu termin</th><th>Nominal klaim (Rp)</th></tr></thead>
     <tbody role="rowgroup">{activities.map(row=><tr key={row.code} role="row"><th scope="row" role="rowheader" data-mobile-wide>{row.code} · {row.name}</th>
      <td role="cell" className="amount"><span className="april-mobile-field" aria-hidden="true">Pagu termin</span>{money(row.periodBudget)}</td>
      <td role="cell"><span className="april-mobile-field" aria-hidden="true">Nominal klaim (Rp)</span><input type="number" min={0} max={10000000000} step={1} name={'amount:'+row.code}
       aria-label={'Nominal klaim '+row.code+' '+row.name} defaultValue={amounts.get(row.code)??''} /></td></tr>)}</tbody>
    </table></div>
    <button type="submit" disabled={saving}>{saving?'Menyimpan…':'Simpan klaim'}</button>
   </form>
   <p role="status">{notice}</p>
  </details>}
 </section>;
}

function AprilTimelineBudget({timeline,budgets,claim}:{
 timeline:TimelineActivity[]|null;budgets:ActivityBudget[];claim:Map<string,number>|null;
}){
 const [expanded,setExpanded]=useState<string|null>(null);
 const [view,setView]=useState('budget');
 const byCode=new Map(budgets.map(row=>[row.code,row]));
 const grouped=new Map<string,TimelineActivity[]>();
 let group='';
 for(const item of timeline||[]){
  if(item.group)group=item.group;
  const key=item.budgetCode&&byCode.has(item.budgetCode)?item.budgetCode:'unmapped';
  if(!grouped.has(key))grouped.set(key,[]);
  grouped.get(key)!.push({...item,group});
 }
 for(const row of budgets)if(!row.management&&!grouped.has(row.code))grouped.set(row.code,[]);
 const months=['Okt','Nov','Des','Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep'];
 const headings=['Proposal','Termin','UM cair','Draf PJUM','PJUM lapor','Klaim','Serapan','Sisa pagu'];
 const labels=['Pagu proposal','Pagu termin','UM cair','Draf PJUM','PJUM dilaporkan','Nilai klaim','Serapan termin','Sisa pagu'];
 const currency=(n:number)=>money(n).replace(/^Rp\s*/,'');
 const schedule=view==='schedule';
 const cols=schedule?months:headings;
 return <section className="april-budget-detail">
  <h3>Jadwal dan serapan APRIL Dayun</h3>
  <div className="dyTrack" data-view={view}>
   <div className="dyTools">
    <div>{[['budget','Serapan'],['flow','UM & PJUM'],['schedule','Jadwal']].map(([v,label])=>
     <button key={v} type="button" className={'dyMode dy'+v} aria-pressed={view===v} onClick={()=>{setView(v);setExpanded(null)}}>{label}</button>)}</div>
    <span>{schedule?'Okt 2026 – Sep 2027':'Dalam rupiah · Pilih pos untuk rincian'}</span>
   </div>
   {!timeline&&<p role="status">Timeline WebGIS sementara belum dapat dimuat. Rincian pos RAB tetap tersedia.</p>}
   {schedule&&<div className="dyKey">● Terlaksana　◐ Berjalan　○ Rencana　◆ Gabungan　• Terjadwal</div>}
   <div className="dyBoard" role="table" aria-label="Pemantauan APRIL Dayun">
    <div className="dyLine dyHead" role="row"><span role="columnheader">Pos RAB</span>{cols.map((h,i)=><span key={h} role="columnheader" title={schedule?h:labels[i]}>{h}</span>)}</div>
    {Array.from(grouped,([code,items])=>{
     const row=byCode.get(code),amount=claim?.get(code)??0;
     const values=row?[currency(row.annualBudget),currency(row.periodBudget),currency(row.legacyUm+row.disbursed),currency(row.reportDraft??0),currency(row.reported),claim?currency(amount):'—',claim?percent(amount,row.periodBudget):'—',row.remaining===null?'—':currency(row.remaining)]:labels.map(()=>'—');
     const name=row?.name||'Belum dipetakan',open=expanded===code;
     const dates=items.flatMap(item=>item.months.split(', '));
     const cells=schedule?months.map((m,i)=>{
      const date=m+' '+(i<3?2026:2027);
      const states=new Set(dates.filter(d=>d.startsWith(date)).map(d=>d.split(' · ')[1]||'Terjadwal'));
      return states.size>1?'◆':states.has('Terlaksana')?'●':states.has('Berjalan')?'◐':states.has('Rencana')?'○':states.size?'•':'';
     }):values;
     return <Fragment key={code}>
      <div role="row" className="dyLine dyRow" id={'april-budget-'+code} data-open={open} onClick={()=>setExpanded(open?null:code)}>
       <div role="rowheader"><button type="button" title={name} aria-expanded={open} aria-label={(row?code+' ':'')+name}><b>{open?'−':'+'} {row?code:'Lain'}</b><span>{name}</span></button></div>
       {cells.map((v,i)=><span role="cell" key={i} title={schedule?months[i]:labels[i]+' '+v} className={v==='●'?'dyDone':''}>{v}</span>)}
      </div>
      {open&&<div className="dyDetail" role="row"><div role="cell">
       <strong>{name}</strong>{row&&<> · {row.management?'Dana jasa':'Dana kegiatan'}
        <div className="dyValues">{labels.map((label,i)=><div key={label}>{label}<b>{values[i]}</b></div>)}</div></>}
       {items.map((item,i)=><div key={item.code}>
        {item.group!==items[i-1]?.group&&<b>{item.group}</b>}
        <div className="dyActivity"><strong>{item.code} · {item.title}</strong><span>{item.months}</span><span>{item.state==='Pos dengan pagu Termin 1'?'Termin 1':item.state}</span></div>
       </div>)}
      </div></div>}
     </Fragment>
    })}
   </div>
   <small>Serapan berdasarkan klaim terhadap pagu termin. Sisa pagu memperhitungkan komitmen UM.</small>
   <p><a href="https://webgisyg.id/dayun.html#perjalanan-program">Timeline WebGIS Dayun</a> · <a href="/finance/advances/dayun">Jadwal dan pemetaan anggaran</a></p>
  </div>
  <style>{`
   .dyTrack{container-type:inline-size;min-width:0;color:#163f35;font-variant-numeric:tabular-nums}
   .dyTools,.dyTools>div{display:flex;align-items:center;flex-wrap:wrap;gap:4px}
   .dyTools{justify-content:space-between;margin:6px 0 9px;font-size:12px}
   .dyTrack button.dyMode{background:#eef5f2;color:#285447;border:0;border-radius:7px;padding:7px 12px;font:bold 13px system-ui;min-height:34px;cursor:pointer}
   .dyTrack button.dyMode[aria-pressed=true]{background:#07584a;color:white}
   .dyTrack .dyflow{display:none}
   .dyBoard{--cols:minmax(0,2fr) repeat(6,minmax(0,1fr)) minmax(0,.73fr) minmax(0,1fr);border:1px solid #d4e2db;border-radius:8px;margin-bottom:6px}
   .dyLine{display:grid;grid-template-columns:var(--cols);align-items:center;text-align:right;line-height:1.2;font:clamp(11px,1.18cqw,14px)/1.25 system-ui;font-variant-numeric:tabular-nums;min-height:34px}
   .dyLine>*{min-width:0;padding:3px 4px;overflow-wrap:anywhere}
   .dyLine>:first-child{text-align:left}
   .dyHead{position:sticky;top:0;z-index:1;color:white;background:#164e43;border-radius:7px 7px 0 0;font-weight:650}
   .dyRow{cursor:pointer;border-top:1px solid #dfebe5;scroll-margin-top:45px}
   .dyRow:nth-child(odd){background:#f5f9f7}
   .dyRow:hover,.dyRow[data-open=true]{background:#def2e8}
   .dyTrack .dyRow button{display:flex;align-items:center;gap:6px;width:100%;min-width:0;min-height:28px;text-align:left;font:inherit;color:inherit;padding:0;border:0;background:none;cursor:pointer;box-shadow:none}
   .dyRow button b{white-space:nowrap;color:#066251}
   .dyRow button span{white-space:nowrap;text-overflow:ellipsis;overflow:hidden;min-width:0}
   .dyTrack[data-view]:not([data-view=schedule]) .dyRow>:nth-child(8),.dyDone{font-weight:750;color:#006c50;background:#e3f5ec}
   .dyDetail{background:#f3f8f5;padding:14px;overflow-wrap:anywhere;font-size:13px}
   .dyValues{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(115px,100%),1fr));gap:8px;margin:10px 0}
   .dyValues b{display:block}
   .dyActivity{display:grid;grid-template-columns:1.4fr 1fr .7fr;gap:8px;padding:8px 0;border-top:1px solid #cdded5}
   .dyTrack[data-view=schedule] .dyBoard{--cols:minmax(0,4fr) repeat(12,minmax(0,1fr))}
   .dyTrack[data-view=schedule] .dyLine>:not(:first-child){text-align:center;padding-inline:0}
   .dyKey,.dyTrack small{font-size:12px;line-height:1.4}
   @container(max-width:880px){
    .dyTrack .dyflow{display:inline-block}
    .dyBoard{--cols:minmax(0,1.5fr) repeat(4,minmax(0,1fr))}
    .dyTrack[data-view=budget] .dyLine>:is(:nth-child(2),:nth-child(4),:nth-child(5),:nth-child(6)),.dyTrack[data-view=flow] .dyLine>:nth-child(n+6){display:none}
    .dyLine{font-size:clamp(11px,1.8cqw,14px)}
    .dyActivity{grid-template-columns:1fr}
   }
   @container(max-width:590px){
    .dyRow button span{display:none}
    .dyTrack[data-view=schedule] .dyBoard{--cols:48px repeat(12,minmax(0,1fr))}
    .dyTrack[data-view=schedule] .dyHead{font-size:9px}
    .dyTrack[data-view=schedule] .dyLine>:first-child{padding-inline:1px}
    .dyBoard{--cols:52px repeat(4,minmax(0,1fr))}
    .dyLine>*{padding-inline:2px}
   }
   @container(max-width:460px){
    .dyBoard{--cols:47px repeat(3,minmax(0,1fr))}
    .dyTrack[data-view=budget] .dyLine>:nth-child(9),.dyTrack[data-view=flow] .dyLine>:nth-child(2){display:none}
    .dyLine{font-size:clamp(10px,3cqw,12px)}
    .dyTrack button.dyMode{font-size:12px;padding:6px}
   }
  `}</style>
 </section>;
}
function firstTerm(receipts:AprilBankRow[],activities:ActivityBudget[],claim:ActivityClaim|null){
 const ids=['20261118CENAIDJA010O0267316311','20261119CENAIDJA010O0270734209','20261119CENAIDJA010O0270904473'];
 const credits=ids.map(id=>receipts.filter(r=>r.credit>0&&!r.dateIssue&&[r.description,r.reference].some(s=>s?.includes(id))));
 const rows=credits.flat();
 const verified=credits.every(group=>group.length===1)&&new Set(rows.map(r=>r.id)).size===rows.length;
 const received=rows.reduce((sum,r)=>sum+r.credit,0)/100;
 const items=claim?.items??[];
 const claimed=items.reduce((sum,x)=>sum+x.amount,0);
 const codes=new Set(items.filter(x=>x.amount>0).map(x=>x.code));
 const activity=activities.filter(a=>!a.management&&a.code!=='APRIL-JASA-UM');
 const advances=activity.reduce((n,a)=>n+a.legacyUm+a.disbursed,0);
 const reported=activity.reduce((n,a)=>n+a.reported,0);
 const draft=activity.reduce((n,a)=>n+(a.reportDraft??0),0);
 const overlap=activity.filter(a=>codes.has(a.code)&&(a.reported||a.reportDraft)).map(a=>a.code);
 const missing=items.some(x=>!activity.some(a=>a.code===x.code));
 const used=reported+draft+claimed;
 const remaining=verified&&activity.length&&!missing&&!overlap.length&&Number.isFinite(used)?received-used:null;
 return {verified,received,advances,reported,draft,claimed,overlap,missing,used,remaining};
}
function FirstTermAllocation({receipts,activities,claim,start,end}:{receipts:AprilBankRow[];activities:ActivityBudget[];claim:ActivityClaim|null;start:string;end:string}){
 const v=firstTerm(receipts,activities,claim);
 const periodOk=start<='2026-11-18'&&end>='2026-11-19';
 return <section className="april-budget-detail" aria-label="Pencairan kegiatan pertama">
 <h3>Pencairan kegiatan pertama · November 2026</h3>
 {!v.verified?<p role="alert">Periksa referensi penerimaan termin pertama di Lembar Kas.</p>:<>
 <div className="yg-totals">
 <div>Dana kegiatan diterima<b>{money(v.received)}</b></div>
 {periodOk&&<><div>Rekap klaim ke APRIL<b>{money(v.claimed)}</b>{claim?claimStatuses[claim.status]:'Belum ada klaim'}</div>
 <div>Sisa anggaran setelah laporan dan klaim (di luar UM terbuka)<b>{v.remaining===null?'Perlu verifikasi':money(v.remaining)}</b></div></>}
 </div>
 {!periodOk?<p role="status">Anggaran aktif di luar periode pencairan pertama. Periksa alokasi termin sebelum menggabungkan laporan.</p>:<>
 <p>UM cair {money(v.advances)} · PJUM dilaporkan {money(v.reported)} · Draf PJUM {money(v.draft)}</p>
 {v.overlap.length>0&&<p role="alert">Cocokkan bukti klaim dan PJUM untuk kode {v.overlap.join(', ')} agar biaya tidak dihitung dua kali.</p>}
 {v.missing&&<p role="alert">Ada kode klaim yang belum terhubung ke anggaran kegiatan.</p>}
 {v.remaining!==null&&<p>Serapan sementara berdasarkan laporan dan klaim, terpisah dari saldo bank <strong>{money(v.used)} · {percent(v.used,v.received)}</strong></p>}
 <small>Sisa anggaran belum dikurangi UM terbuka. Gunakan saldo dana kegiatan untuk melihat kas yang tersedia.</small>
 </>}
 </>}
 </section>;
}
type DayunLine={receipts?:{code:string;no:number|string;description:string;amount:number;date?:string;page?:number;end?:number}[];key:string;code?:string;number:string;activity:string;service:boolean;status:string;date:string|null;ref:string|null;cash:number;realized:number|null;due:number;kind:'UM'|'KPB'};
function DayunExpenses({lines}:{lines:DayunLine[]}){
 const [filter,setFilter]=useState('Semua'),[fund,setFund]=useState('Semua dana'),[query,setQuery]=useState('');
 const categories=['Semua','Belum dilaporkan','Sudah dilaporkan','KPB dibayar','KPB menunggu'];
 const category=(r:DayunLine)=>r.kind==='KPB'?(r.due?4:3):['disbursed','pjum_draft','pjum_returned'].includes(r.status)?1:2;
 const base=lines.filter(r=>(fund==='Semua dana'||r.service===(fund==='Jasa'))&&
  [r.code,r.activity,r.number,r.ref,r.date,r.kind,advanceStatus[r.status]].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
 const visible=base.filter(r=>filter==='Semua'||categories[category(r)]===filter).sort((a,b)=>category(a)-category(b)||(b.date||'').localeCompare(a.date||''));
 const sum=(key:'cash'|'realized'|'due')=>visible.reduce((n,r)=>n+(r[key]??0),0);
 const cell=(label:string,value:ReactNode)=><td data-label={label}>{value}</td>;
 return <section className="dy-exp" aria-label="Pengeluaran per kegiatan">
 <style>{`
 .dy-exp{min-width:0;background:#fff;color:#18384b;border:1px solid #d6e2e7;border-radius:14px;padding:16px;margin:12px 0;font-size:14px}
 .dy-exp .dy-tools,.dy-exp .dy-tabs{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:12px}
 .dy-exp h3{margin:0 auto 0 0;font-size:18px}
 .dy-exp .dy-tools :is(select,input),.dy-exp .dy-tabs button{width:auto;max-width:100%;min-width:0;min-height:40px;padding:8px 12px;font:inherit;border:1px solid #cedde5;color:#25445b;background:white;border-radius:8px}
 .dy-exp .dy-tabs button[aria-pressed=true]{color:white;background:#173f59;border-color:#173f59}
 .dy-exp .dy-tabs button{cursor:pointer;font-size:13px}
 .dy-exp .dy-table{width:100%;min-width:0;border-collapse:collapse;font-size:13px;table-layout:fixed}
 .dy-exp .dy-table :is(th,td){white-space:normal;overflow-wrap:anywhere;padding:12px 8px;text-align:left;border-bottom:1px solid #e2e9ed;vertical-align:top}
 .dy-exp .dy-table :is(th,td):nth-last-child(-n+2){text-align:right;font-variant-numeric:tabular-nums}
 .dy-exp .dy-table thead th:first-child{width:27%}
 .dy-exp .dy-table :is(thead,tfoot){background:#f1f6f9;font-weight:700}
 .dy-exp small{display:block;margin-top:5px;color:#526a7a;font-size:12px}
 .dy-exp .dy-tag{display:inline-block;background:#e1f4eb;color:#145942;padding:4px 7px;border-radius:6px;font-weight:600}
 .dy-exp .dy-tag[data-pending=true]{color:#854609;background:#fff1d6}
 .dy-exp a{color:#125887;text-decoration:underline}
 .dy-exp{container-type:inline-size}
 @container(max-width:790px){
 .dy-exp .dy-table,.dy-exp .dy-table :is(tbody,tfoot){display:block;width:100%}
 .dy-exp .dy-table thead{position:absolute;clip-path:inset(100%);height:1px;overflow:hidden}
 .dy-exp .dy-table tr{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));border-top:2px solid #d7e4eb}
 .dy-exp .dy-table tr th{grid-column:1/-1;text-align:left!important}
 .dy-exp .dy-table tr td{text-align:left!important;padding:8px 4px}
 .dy-exp .dy-table td:before{content:attr(data-label);display:block;font-size:12px;color:#526a7a;margin-bottom:4px}
 .dy-exp .dy-tools input{flex:1 1 180px}
 }`}</style>
 <div className="dy-tools"><h3>Pengeluaran per kegiatan</h3>
 <input type="search" placeholder="Cari kegiatan, UM, cek…" aria-label="Cari pengeluaran" value={query} onChange={e=>setQuery(e.target.value)}/>
 <select aria-label="Jenis dana" value={fund} onChange={e=>setFund(e.target.value)}>{['Semua dana','Kegiatan','Jasa'].map(x=><option key={x}>{x}</option>)}</select></div>
 <div className="dy-tabs">{categories.map((name,i)=><button key={name} type="button" aria-pressed={filter===name} onClick={()=>setFilter(name)}>{name} · {base.filter(r=>!i||category(r)===i).length}</button>)}</div>
 {!visible.length?<p role="status">Tidak ada transaksi yang sesuai.</p>:<table className="dy-table"><thead><tr>{['Kegiatan','Dokumen','Status','Kas keluar','Realisasi'].map(h=><th key={h} scope="col">{h}</th>)}</tr></thead>
 <tbody>{visible.map(r=><tr key={r.key+':'+(r.code||'')}>
 <th scope="row">{r.code&&!r.activity.startsWith(r.code)?r.code+' · ':''}{r.activity}<small>{r.service?'Dana jasa':'Dana kegiatan'} · {r.date?date(r.date):'Tanggal belum tersedia'}</small></th>
 {cell('Dokumen',<><a href={r.kind==='UM'?'/finance/advances?project=APRIL&view=um&id='+encodeURIComponent(r.key.slice(3)):reportUrl(r)}>{r.kind==='UM'?'UM ':''}{r.number}</a>{category(r)===2&&<small><a href={'/finance/advances?id='+encodeURIComponent(r.key.slice(3))+'&view=review'}>Lihat PJUM</a></small>}{r.ref&&<small>Ref. {r.ref}</small>}</>)}
 {cell('Status',<><span className="dy-tag" data-pending={[1,4].includes(category(r))}>{categories[category(r)]}</span><small>{r.kind==='UM'?advanceStatus[r.status]:r.due?'Tagihan '+money(r.due):'Tanpa PJUM'}</small></>)}
 {cell('Kas keluar',r.due?'—':money(r.cash))}
 {cell('Realisasi',<>{r.realized==null?'—':money(r.realized)}{category(r)===2&&r.realized!=null&&r.cash>r.realized&&<small>Selisih UM {money(r.cash-r.realized)}</small>}</>)}
 </tr>)}</tbody>
 <tfoot><tr><th colSpan={3}>Total {new Set(visible.map(r=>r.key)).size} dokumen</th>{cell('Kas keluar',money(sum('cash')))}{cell('Realisasi',money(sum('realized')))}</tr></tfoot></table>}
 <small aria-live="polite">Kas keluar sebelum pengembalian UM · Realisasi = PJUM dilaporkan + KPB dibayar</small>
 </section>
}

type ActivityFunds={donor:number;refund:number;other:number;out:number;balance:number};
function advancePosition(g:ActivityFunds,reported:number,paid:number,open:number){
 if(![g.donor,g.refund,g.other,g.out,g.balance,reported,paid,open].every(Number.isFinite)||g.donor<=0||Math.min(reported,paid,open,g.out,g.refund)<0)return null;
 const used=reported+paid,net=g.out-g.refund,remaining=g.donor-used;
 return {used,net,remaining,gap:net-used-open,available:Math.max(0,g.balance),support:Math.max(0,-g.balance)};
}
type DayunService={distribution?:{name:string;fee:number;first:number;second:number}[];funds:ActivityFunds;draft:number;reported:number;saving:null|{lines:{date:string;amount:number}[];total:number}};
function DayunServices({service,annual,asOf}:{service:DayunService;annual?:number;asOf:string}){
 const {funds:g,draft,reported,saving}=service;
 const net=g.out-g.refund;

 return <section className="dyn-control dyn-services" aria-label="Kontrol dana jasa APRIL Dayun">
 <div className="dyn-line"><span className="dyn-title">Dana jasa</span><span>Per {date(asOf)}</span></div>
 <div className="dyn-grid">
 <div>Jasa diterima<b>{money(g.donor)}</b></div>
 <div>Pencairan bersih<b>{money(net)}</b></div>
 <div>Sisa kas jasa<b>{money(g.balance)}</b></div>
 </div>
 <div className="dyn-line"><b>Pencairan · {percent(net,g.donor)}</b><span>Jasa dilaporkan / jasa diterima · {percent(reported,g.donor)}</span></div>
 <div className="dyn-track" aria-hidden="true"><span style={{width:g.donor>0?Math.min(100,Math.max(0,net/g.donor*100))+'%':'0%',background:'#325f88'}}/></div>
 <div className="dyn-grid"><div>PJUM dilaporkan<b>{money(reported)}</b></div><div>Draf PJUM<b>{money(draft)}</b></div></div>
 {annual!=null&&annual>0&&<div><div className="dyn-line"><strong>Jasa dilaporkan / pagu tahunan</strong><b>{percent(reported,annual)}</b></div><progress aria-label="Jasa dilaporkan terhadap pagu tahunan" style={{width:'100%',accentColor:'#325f88'}} max={annual} value={Math.max(0,reported)}/></div>}
 <div className="dyn-line dyn-rule"><span>Pagu jasa 12 bulan <b>{annual!=null?money(annual):'—'}</b></span><span>Pengembalian UM {money(g.refund)}</span></div>
 {g.other!==0&&<p>Penerimaan lain {money(g.other)}</p>}
 <div className="dyn-line dyn-rule"><strong>Saving gaji YG · donasi APRIL tahun berjalan</strong><b>{saving?money(saving.total):'—'}</b></div>
 <p>Donasi dicatat terpisah dari kas proyek. Nilai donasi tidak digunakan untuk menentukan sisa UM.</p>
 {saving?<><details><summary>Telusuri {saving.lines.length} donasi gaji APRIL</summary>
 {saving.lines.map((r,i)=><div className="dyn-line" key={i}><span>{date(r.date)}</span><b>{money(r.amount)}</b></div>)}
 <a href="/finance/donations">Bukti dan alokasi donasi</a></details>
 {service.distribution?.length?<section aria-label="Distribusi jasa PJUM 03">
 <h3>Distribusi jasa · September–Desember 2026</h3>
 <p>PJUM 03 · DON/2026/00002 (Sep–Nov) dan DON/2026/00003 (Des). Sisa dihitung dari jasa dikurangi saving. Pembayaran langsung perlu bukti tersendiri.</p>
 <div style={{overflowX:'auto'}}><table style={{width:'100%',fontVariantNumeric:'tabular-nums',whiteSpace:'nowrap',textAlign:'right'}}>
 <thead><tr>{['Penerima','Jasa','Saving Sep–Nov','Saving Des','Total saving','Sisa setelah saving'].map(h=><th key={h} style={{padding:8}}>{h}</th>)}</tr></thead>
 <tbody>{[...service.distribution,service.distribution.reduce((a,r)=>({name:'Total',fee:a.fee+r.fee,first:a.first+r.first,second:a.second+r.second}),{name:'Total',fee:0,first:0,second:0})].map(r=>
 <tr key={r.name} style={{fontWeight:r.name==='Total'?700:400}}><th scope="row" style={{textAlign:'left'}}>{r.name}</th>
 {[r.fee,r.first,r.second,r.first+r.second,r.fee-r.first-r.second].map((n,i)=><td style={{padding:8}} key={i}>{money(n)}</td>)}</tr>)}</tbody>
 </table></div></section>:<small>Distribusi belum dapat dicocokkan. Periksa penerima dan periode PJUM 03 serta alokasi kedua donasi.</small>}</>:<p role="status">Alokasi donasi belum dapat diverifikasi.</p>}
 </section>;
}
function DayunControl({funds,returns,due,reported,paid,open,period,annual,asOf,warnings}:{returns?:{waiting:number;draft:number};due:number;funds:ActivityFunds;reported:number;paid:number;open:number;period?:number;annual?:number;asOf:string;warnings:string[]}){
 const v=advancePosition(funds,reported,paid,open);
 if(!v)return <p role="status">Periksa pencairan dan rincian dana kegiatan sebelum menghitung serapan.</p>;
 const {used,net,remaining,available,support}=v;
 const waiting=returns?.waiting??0;
 const gap=v.gap-waiting;
 const forecast=funds.balance+waiting-due;
 const check=!!(gap||warnings.length||funds.other||funds.donor-net!==funds.balance);
 const bar=(value:number,color:string)=>({width:Math.min(100,value*100/funds.donor)+'%',background:color});
 return <section className="dyn-control" aria-label="Kontrol advance kegiatan APRIL Dayun">
 <style>{`
 .yg-cash-view .dyn-pair{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,415px),1fr));gap:14px;margin:12px 0;min-width:0}
 .yg-cash-view .dyn-pair .dyn-control{min-width:0;margin:0;container-type:inline-size;padding:16px;border-top:4px solid #087260}
 .yg-cash-view .dyn-pair .dyn-services{border-top-color:#325f88}
 .dyn-pair .dyn-services .dyn-grid>div:not(.dyn-warn){background:#edf3fa}
 .dyn-pair .dyn-control .dyn-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
 .dyn-pair .dyn-control .dyn-grid>div:first-child:nth-last-child(3){grid-column:1/-1}
 .dyn-pair .dyn-control .dyn-grid b{font-size:clamp(13px,4cqi,18px)}
 @container (max-width:320px){.dyn-pair .dyn-control .dyn-grid{grid-template-columns:1fr}}
 .yg-cash-view .dyn-control{margin:12px 0 16px;padding:clamp(14px,2vw,24px);border:1px solid #c8ded6;background:white;border-radius:16px;color:#143e35;font-size:14px;line-height:1.5;overflow-wrap:anywhere}
 .dyn-control .dyn-line{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:4px 14px}
 .dyn-control .dyn-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,170px),1fr));gap:10px;margin:12px 0}
 .dyn-control .dyn-grid>div{padding:10px 12px;background:#f1f7f4;border-radius:10px;font-size:13px}
 .dyn-control .dyn-grid b{display:block;font-size:18px;font-weight:700}
 .dyn-control .dyn-grid .dyn-warn{background:#fff1dd;color:#883f0b}
 .dyn-control .dyn-track{display:flex;height:12px;background:#e2eae7;border-radius:6px;overflow:hidden;margin:8px 0}
 .dyn-track span{flex-shrink:0}
 .dyn-control .dyn-title{font-size:19px;font-weight:700}
 .dyn-control .dyn-key{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:5px}
 .dyn-control summary{cursor:pointer;font-weight:600;padding-top:10px}
 .dyn-control .dyn-rule{border-top:1px solid #d6e4df;padding-top:10px;margin-top:10px}
 `}</style>
 <div className="dyn-line"><span className="dyn-title">Dana kegiatan</span><span>Per {date(asOf)}</span></div>
 <div className="dyn-grid">
 <div>Advance donor diterima<b>{money(funds.donor)}</b></div>
 <div>Realisasi dilaporkan<b>{money(used)}</b></div>
 <div className={remaining<0?'dyn-warn':''}>{remaining<0?'Realisasi di atas advance':'Selisih sebelum UM terbuka'}<b>{money(Math.abs(remaining))}</b></div>
 </div>
 <div className="dyn-line"><b>Realisasi dilaporkan / dana kegiatan diterima · {percent(used,funds.donor)}</b><span>Kas terpakai bersih {money(net)} · {percent(net,funds.donor)}</span></div>
 <div className="dyn-track" aria-hidden="true"><span style={bar(used,'#087260')}/><span style={bar(open,'#d58b25')}/></div>
 <div className="dyn-grid"><div>PJUM dilaporkan<b>{money(reported)}</b></div><div>KPB dibayar<b>{money(paid)}</b></div><div className={open?'dyn-warn':''}>UM belum dilaporkan<b>{money(open)}</b></div></div>
 <div className="dyn-grid"><div>Kas kegiatan tersedia<b>{money(available)}</b></div><div className={support?'dyn-warn':''}>Talangan Saving Umum<b>{money(support)}</b></div></div>
 {!!(waiting||returns?.draft||due)&&<div className="dyn-grid">
 {waiting>0&&<div>Pengembalian UM menunggu pembukuan<b>{money(waiting)}</b><small>Talangan setelah pengembalian {money(Math.max(0,support-waiting))}</small></div>}
 {!!returns?.draft&&<div>Potensi pengembalian dari draf PJUM<b>{money(returns.draft)}</b><small>Di luar saldo dan proyeksi</small></div>}
 {due>0&&<div>KPB proyek belum dibayar<b>{money(due)}</b></div>}
 {!check&&<div>{forecast<0?'Proyeksi talangan kegiatan':'Proyeksi kas kegiatan'}<b>{money(Math.abs(forecast))}</b><small>Setelah pengembalian teridentifikasi dan KPB aktif</small></div>}
 </div>}
 {check&&<div role="alert">Periksa rekonsiliasi dana kegiatan sebelum pencairan. {gap!==0&&<>Selisih kas keluar bersih terhadap realisasi dan UM terbuka {money(gap)}. </>}{warnings.join(' ')}</div>}
 <div className="dyn-line dyn-rule"><span>Pagu kegiatan termin berjalan <b>{period!=null?money(period):'—'}</b></span><span>Pagu kegiatan 12 bulan <b>{annual!=null?money(annual):'—'}</b></span></div>
 <details><summary>Perhitungan saldo dan penyerapan</summary>
 <p>Advance {money(funds.donor)} + pengembalian UM {money(funds.refund)} + penerimaan lain {money(funds.other)} − pengeluaran {money(funds.out)} = saldo kegiatan {money(funds.balance)}.</p>
 <p>Realisasi mencakup PJUM yang sudah dilaporkan, termasuk yang sedang diperiksa, dan KPB dibayar. UM tanpa laporan sudah mengurangi kas. Sisa advance yang belum direalisasikan belum tentu tersedia di rekening.</p></details>
 </section>;
}
export default function AprilCashflow({view,children}:{view?:ReturnType<typeof useProjectCash>;children?:ReactNode}={}){
 const [summary,,summaryError]=useAprilData<{postedRows?:AprilBankRow[];expenses?:DayunLine[];service?:DayunService;activityFunds?:ActivityFunds;returns?:{waiting:number;draft:number};settled:boolean;openActivities:number;reported:number;due:number;paid:number;estimate:boolean;projected:number|null;warnings:string[];refunds:[string,number][]}>('/finance/projects/april/cash?view=summary','Ringkasan kas belum tersinkron. Muat ulang sebelum menggunakan proyeksi.');
 const refundIds=new Map(summary?.refunds??[]);
 const [budget,setBudget,error]=useAprilData<any>('/finance/advances/api/project?id=APRIL&timeline=1','Pembaruan anggaran dan klaim belum berhasil. Periksa data sebelum menggunakan proyeksi.');
 const history=useLiveBankHistory(baselineHistory);
 const seen=new Set(history.rows.map((r:any)=>r.id));
 const extra=(summary?.postedRows??[]).filter(row=>!seen.has(row.id));
 const bank=aprilCash([...history.rows,...extra]);
 const cash={...bank,rows:bank.rows.map((row:AprilBankRow)=>withAprilDocuments(row,view?.error?undefined:view?.project))};
 const s=budget?.budgetSummary,rows:ActivityBudget[]=budget?.activities||[];
 const relatedReturns=(history.rows as AprilBankRow[]).filter(row=>
  row.credit>0 && /april\s*dayun/i.test(row.description) &&
  row.evidence?.some(item=>item.label?.startsWith('Kuitansi DON/')) &&
  !cash.rows.some((entry:AprilBankRow)=>entry.id===row.id));
 const fundingGroups=(Object.keys(fundingLabels) as AprilFunding[]).map(key=>{
  const transactions=cash.rows.filter(row=>aprilFunding(row)===key);
  return {
   key, label:fundingLabels[key], transactions,
   incoming:transactions.reduce((sum,row)=>sum+row.credit,0),
   outgoing:transactions.reduce((sum,row)=>sum+row.debit,0)
  };
 }).filter(group=>group.key!=='pending'||group.transactions.length>0);
 const activities=rows.filter(row=>!row.management);
 const claim:ActivityClaim|null=budget?.activityClaim??null;
 const claimByActivity=new Map(claim?.items.map(item=>[item.code,item.amount] as const));
 const contractServices=rows.filter(row=>row.management&&!row.advanceEligible);
 const [tab,setTab]=useState(0);
 const [selected,setSelected]=useState<string|null>(null);
 const [mutationRequest,setMutationRequest]=useState<{selection:AprilMutationSelection;revision:number}>();
 const cashflowOrigin=useRef<HTMLButtonElement>(null);
 const viewMutations=(selection:AprilMutationSelection,origin?:HTMLButtonElement)=>{
  setTab(3);
  cashflowOrigin.current=origin??null;
  setMutationRequest(previous=>({selection,revision:(previous?.revision??0)+1}));
 };
 const returnToCashflow=()=>{
  const origin=cashflowOrigin.current;
  if(!origin?.isConnected)return;
  origin.focus({preventScroll:true});
  origin.scrollIntoView({block:'center',inline:'nearest'});
 };
 const metrics=fundingGroups.flatMap(group=>[
  {label:'Saldo '+group.label.toLowerCase(),amount:group.incoming-group.outgoing,transactions:group.transactions},
  ...(['donor','refund','other'] as const).flatMap(kind=>{
   const transactions=group.transactions.filter(row=>aprilCreditKind(row,refundIds)===kind);
   const names={donor:'Pencairan donor',refund:'Pengembalian UM',other:'Masuk lainnya · cek sumber'};
   return transactions.length?[{label:names[kind]+' · '+group.label,amount:transactions.reduce((n,r)=>n+r.credit,0),transactions}]:[];
  }),
  {label:group.label+' keluar',amount:group.outgoing,transactions:group.transactions.filter(row=>row.debit>0)}
 ]);
 const detail=metrics.find(metric=>metric.label===selected);
 const funds=summary?.activityFunds;
 const register=view?.project?.key==='APRIL'?view.project.funds:null;
 return <>
 <AprilMobileTableStyles />
 <p className="yg-meta">{s?'Periode kontrak '+date(s.contractStart)+' – '+date(s.contractEnd):'APRIL Dayun'}</p>
 <nav aria-label="Rincian APRIL Dayun" style={{display:'flex',flexWrap:'wrap',gap:6,marginBottom:12}}>
  {["Ringkasan","Kontrak & termin","Anggaran & realisasi","Arus kas","UM, PJUM & KPB","Jadwal kegiatan","Dokumen & klaim"].map((label,i)=><button type="button" key={label} aria-pressed={tab===i} onClick={()=>setTab(i)} style={{padding:'9px 12px',borderRadius:8,border:'1px solid #b7d4ca',background:tab===i?'#145547':'#fff',color:tab===i?'#fff':'#145547',cursor:'pointer'}}>{label}</button>)}
 </nav>
 {error&&<p role="alert">{error}</p>}{!budget&&!error&&<p role="status">Memuat anggaran proyek…</p>}
 {!summary&&!summaryError&&<p role="status">Memuat transaksi APRIL Dayun…</p>}
 {summaryError&&tab!==0&&<p role="alert">{summaryError}</p>}
 {tab===0&&children}
 {tab===0&&<>
 {view&&(!summaryError&&summary&&funds&&register&&!register.review&&!view.error&&Math.round(funds.balance*100)===register.activities?
 <div className="dyn-pair">
 <DayunControl funds={funds} returns={summary.returns} due={summary.due} reported={summary.reported} paid={summary.paid} open={summary.openActivities} period={error?undefined:s?.periodTotal} annual={error?undefined:s?.annualActivitiesTotal} asOf={view.asOf} warnings={summary.warnings}/>
 {summary.service&&Math.round(summary.service.funds.balance*100)===register.services?<DayunServices service={summary.service} annual={error?undefined:s?.servicesTotal} asOf={view.asOf}/>:<p role="status">Periksa sinkronisasi saldo jasa.</p>}
 </div>:
 <p role="status">{summaryError||(!view.error&&!summary?'Memeriksa advance kegiatan…':'Periksa sinkronisasi dana kegiatan dengan register sebelum menggunakan angka penyerapan.')}</p>)}
 </>}
 {tab===0&&<>
 {s&&<><details className="april-budget-detail"><summary>Rincian jasa pendampingan</summary><div className="scroll"><table><thead><tr><th>Komponen</th><th scope="col">Periode pembayaran</th><th scope="col" className="amount">Alokasi kontrak per bulan</th><th className="amount">Anggaran 12 bulan</th></tr></thead><tbody>{contractServices.map(row=><tr key={row.code}><th scope="row">{row.code} · {row.name}</th><td>Belum ditetapkan</td><td className="amount">{money(row.annualBudget/12)}</td><td className="amount">{money(row.annualBudget)}</td></tr>)}</tbody></table></div><p>Alokasi per bulan dihitung dari anggaran kontrak 12 bulan dibagi 12.</p></details></>}
 {relatedReturns.length>0&&<section className="april-budget-detail"><h3>Bukti pengembalian dana ke kantor</h3>
  {relatedReturns.map(row=><div key={row.id}><p>{date(row.date||'')} · {money(row.credit/100)} · {row.description}</p>
   <ul>{aprilEvidence(row).map(([url,label])=><li key={url}><a href={url} target="_blank" rel="noopener">{label}</a></li>)}</ul></div>)}
 </section>}
 </>}
 {tab===1&&<>
 {s&&<section className="dossier-rollforward">
  <div className="dossier-rollforward-head"><h3>Anggaran</h3><small>Pagu proyek APRIL Dayun</small></div>
  <dl>
   <div><dt>Total proposal 12 bulan</dt><dd>{money(s.servicesTotal+s.annualActivitiesTotal)}</dd></div>
   <div><dt>Jasa · 12 bulan</dt><dd>{money(s.servicesTotal)}</dd></div>
   <div><dt>Kegiatan · 12 bulan</dt><dd>{money(s.annualActivitiesTotal)}</dd></div>
   <div><dt>Kegiatan · termin berjalan</dt><dd>{money(s.periodTotal)}</dd><small>{date(s.periodStart)} – {date(s.periodEnd)}</small></div>
  </dl>
 </section>}
 {s&&!error&&<FirstTermAllocation start={s.periodStart} end={s.periodEnd} receipts={fundingGroups.find(g=>g.key==='activities')?.transactions??[]} activities={activities} claim={claim}/>}
 {view&&summary&&!summaryError&&<section className="april-budget-detail" aria-label="Pencairan donor APRIL">
 <h3>Pencairan donor</h3>
 <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(210px,100%),1fr))',gap:10}}>
 {fundingGroups.map(g=>{
 const credits=(g.transactions as AprilBankRow[]).filter(r=>r.credit>0&&aprilCreditKind(r,refundIds)==='donor');
 if(!credits.length)return null;
 return <div key={g.key} style={{padding:14,background:'#edf6f3',borderRadius:14,minWidth:0}}>
 <strong>{g.label} · {money(credits.reduce((n,r)=>n+r.credit,0)/100)}</strong>
 {credits.map(r=><details key={r.id}><summary>{r.date&&!r.dateIssue?date(r.date):'Periksa tanggal'} · {money(r.credit/100)}</summary>
 <small style={{overflowWrap:'anywhere'}}>{r.reference||r.description}</small>
 {aprilEvidence(r).map(([url,label])=><div key={url}><a href={url} target="_blank" rel="noreferrer">{label} ↗</a></div>)}</details>)}</div>
 })}</div></section>}
 </>}
 {tab===2&&<>
 {summary&&s&&!error&&!summaryError&&<>
 {view&&(!s||s.periodStart<='2026-11-18'&&s.periodEnd>='2026-11-19')&&<DayunRab settled={summary?.settled===true} lines={s&&!error&&!summaryError?summary?.expenses??null:null} registerTotal={error?undefined:s?.periodTotal}/>}
 {view&&s&&!error&&summary?.expenses&&!summaryError&&s.periodStart<='2026-11-18'&&s.periodEnd>='2026-11-19'&&<details><summary>Rincian menurut register aplikasi</summary><TermOne rows={activities} lines={summary.expenses} claims={claimByActivity} timeline={budget.timeline}/></details>}
 </>}
 </>}
 {tab===3&&<>
 <details className="yg-fold"><summary>Rincian per dana dan pertanggungjawaban</summary><section className="dossier-rollforward yg-funds">
 <p>Penerimaan donor {money(cash.rows.reduce((n:number,r:AprilBankRow)=>n+(aprilCreditKind(r,refundIds)==='donor'?r.credit:0),0)/100)} · Pengembalian UM {money(cash.rows.reduce((n:number,r:AprilBankRow)=>n+(aprilCreditKind(r,refundIds)==='refund'?r.credit:0),0)/100)}.</p>
 <div className="dossier-rollforward-head"><h3>Rincian mutasi per dana</h3><small>Register mutasi bank</small></div>{!cash.rows.length&&<p className="dossier-funding-note">Belum ada mutasi bank yang dialokasikan ke APRIL Dayun.</p>}<dl>{metrics.map(metric=>
 <div key={metric.label}><dt>{metric.label}</dt><dd><button className="april-metric-value" type="button" aria-label={`Rincian ${metric.label}`} aria-expanded={selected===metric.label} onClick={()=>setSelected(selected===metric.label?null:metric.label)}>
 {money(metric.amount/100)}</button></dd></div>
 )}</dl>
 {summaryError?<p role="alert">{summaryError}</p>:summary&&<section className="april-budget-detail">
 <h3>Kas kegiatan setelah penggantian biaya</h3>
 {summary.settled&&<p><strong>KPB 2 · Sudah dicairkan</strong> · 21 Desember 2026 · Cek 699042 · <a href="/finance/advances/claims/3#rincian">Bukti KPB 2</a> · <a href="/finance/journal?view=rekonsiliasi-bank&amp;mutasi=semua#mutasi-2026%3A159">JV-699042-APRIL</a></p>}
 <p>UM kegiatan belum dilaporkan {money(summary.openActivities)} · Sudah mengurangi kas saat pencairan.</p>
 <p>PJUM dilaporkan {money(summary.reported)} · KPB belum dibayar {money(summary.due)} · KPB dibayar {money(summary.paid)}</p>
 {summary.settled&&<p>Pembayaran KPB 2 sudah masuk dana kegiatan keluar. PJUM dan KPB yang sudah dibayar tidak mengurangi kas lagi.</p>}
 {(summary.due>0||summary.estimate)&&<p>{summary.estimate?'Simulasi bila rekap diajukan sebagai KPB':'Proyeksi setelah KPB aktif'} <strong>{summary.projected===null?'Perlu verifikasi':summary.projected<0?'Kurang '+money(-summary.projected):money(summary.projected)}</strong></p>}
 {summary.warnings.map(w=><p role="alert" key={w}>{w}</p>)}
 </section>}
 {detail&&<section className="april-budget-detail"><h4>Rincian {detail.label.toLowerCase()}</h4>
 <AprilTransactionTable rows={detail.transactions}/></section>}
 <details className="dossier-note"><summary>Catatan perhitungan</summary><p>Anggaran merupakan rencana pembiayaan. Kas mengikuti alokasi mutasi bank. Pelaporan PJUM tidak dihitung sebagai transaksi kas kedua.</p></details></section></details>
 {s&&<AprilMonthlyCashflow start={s.contractStart} end={s.contractEnd} services={contractServices} transactions={cash.rows} onViewMutations={viewMutations}/>}
 {cash.rows.length>0&&<AprilMutations key={mutationRequest?.revision??0} rows={cash.rows} selection={mutationRequest?.selection} onBack={cashflowOrigin.current?returnToCashflow:undefined}/>}
 </>}
 {tab===4&&<>
 {view&&!summaryError&&summary?.expenses&&<DayunExpenses lines={summary.expenses}/>}
 <details className="yg-fold"><summary>Uang muka kegiatan</summary><AprilAdvances /></details>
 <a href="/finance/advances?project=APRIL">Buka UM dan PJUM APRIL</a>
 </>}
 {tab===5&&<>
 {s&&<><details className="yg-fold"><summary>Rencana kerja dan anggaran per kegiatan</summary><AprilTimelineBudget timeline={budget.timeline} budgets={rows} claim={claim?claimByActivity:null}/></details></>}
 </>}
 <div hidden={tab!==6}>
 <nav aria-label="Layanan APRIL Dayun"><a href="/finance/advances?project=APRIL">UM &amp; PJUM</a><a href="/finance/advances/budget">Anggaran dan dokumen proyek</a>{cash.rows.length>0&&<button type="button" className="april-metric-value" onClick={()=>viewMutations({direction:'in'})}>Lihat kas masuk</button>}</nav>
 {s&&<AprilActivityClaim claim={claim} budget={s} budgetVersion={budget.claimBudgetVersion} activities={activities}
  onSave={activityClaim=>setBudget((previous:any)=>({...previous,activityClaim}))} />}
 </div>
 </>;
}


// RAB pengajuan 29 Oktober 2026, kolom K–M. Nilai dalam rupiah.
const dayunRab2026=[
 {
  "code": "1.1",
  "name": "Verifikasi baseline Gold dan rencana kerja awal program",
  "items": [
   {
    "code": "1.1.1",
    "name": "Sewa mobil tim Pekanbaru–Dayun PP termasuk pengemudi dan BBM",
    "months": [
     3000000,
     0,
     0
    ]
   },
   {
    "code": "1.1.2",
    "name": "Uang makan tim YG untuk verifikasi baseline Gold dan rencana kerja",
    "months": [
     1800000,
     0,
     0
    ]
   },
   {
    "code": "1.1.3",
    "name": "Penginapan tim YG",
    "months": [
     2000000,
     0,
     0
    ]
   },
   {
    "code": "1.1.4",
    "name": "Konsumsi asesmen baseline/final dan validasi KPI",
    "months": [
     3750000,
     0,
     0
    ]
   },
   {
    "code": "1.1.5",
    "name": "Transport lokal peserta asesmen",
    "months": [
     1800000,
     0,
     0
    ]
   },
   {
    "code": "1.1.6",
    "name": "Honor Hamidi — dokumentasi multimedia",
    "months": [
     750000,
     0,
     0
    ]
   }
  ]
 },
 {
  "code": "1.2",
  "name": "Targeted Coaching 1 & 2 — 2 sesi pada periode November–Desember 2026",
  "items": [
   {
    "code": "1.2.1",
    "name": "Honor narasumber/pelatih",
    "months": [
     0,
     13500000,
     13500000
    ]
   },
   {
    "code": "1.2.2",
    "name": "Transport narasumber Pekanbaru–Dayun PP",
    "months": [
     0,
     3000000,
     3000000
    ]
   },
   {
    "code": "1.2.3",
    "name": "Akomodasi narasumber",
    "months": [
     0,
     3000000,
     3000000
    ]
   },
   {
    "code": "1.2.4",
    "name": "Sewa mobil tim termasuk pengemudi dan BBM",
    "months": [
     0,
     3000000,
     3000000
    ]
   },
   {
    "code": "1.2.5",
    "name": "Uang makan tim YG",
    "months": [
     0,
     1800000,
     1800000
    ]
   },
   {
    "code": "1.2.6",
    "name": "Akomodasi tim YG",
    "months": [
     0,
     2000000,
     2000000
    ]
   },
   {
    "code": "1.2.7",
    "name": "Transport peserta lokal",
    "months": [
     0,
     4000000,
     4000000
    ]
   },
   {
    "code": "1.2.8",
    "name": "Konsumsi peserta, tim, narasumber, dan pendukung",
    "months": [
     0,
     13800000,
     13800000
    ]
   },
   {
    "code": "1.2.9",
    "name": "Sewa tempat",
    "months": [
     0,
     1500000,
     1500000
    ]
   },
   {
    "code": "1.2.10",
    "name": "Honor Hamidi — dokumentasi multimedia",
    "months": [
     0,
     750000,
     750000
    ]
   }
  ]
 },
 {
  "code": "1.3",
  "name": "Pendampingan KUPS dan pengembangan local champions",
  "items": [
   {
    "code": "1.3.1",
    "name": "Paket rental motor bulanan Fasdes",
    "months": [
     0,
     1000000,
     1000000
    ]
   },
   {
    "code": "1.3.2",
    "name": "Kontrak rumah Fasdes",
    "months": [
     0,
     1200000,
     1200000
    ]
   },
   {
    "code": "1.3.3",
    "name": "Konsumsi gotong royong KUPS mingguan",
    "months": [
     0,
     4000000,
     4000000
    ]
   },
   {
    "code": "1.3.4",
    "name": "Transport tim YG",
    "months": [
     0,
     4000000,
     4000000
    ]
   },
   {
    "code": "1.3.5",
    "name": "Uang makan tim YG",
    "months": [
     0,
     2400000,
     2400000
    ]
   },
   {
    "code": "1.3.6",
    "name": "Honor Hamidi — dokumentasi multimedia",
    "months": [
     0,
     1000000,
     1000000
    ]
   }
  ]
 },
 {
  "code": "2.1",
  "name": "Pemetaan kebun, register, panduan/SOP, dan pencatatan teknis",
  "items": [
   {
    "code": "2.1.1",
    "name": "Sewa mobil tim untuk pemetaan dan validasi kebun termasuk pengemudi dan BBM",
    "months": [
     3000000,
     3000000,
     0
    ]
   },
   {
    "code": "2.1.2",
    "name": "Uang makan tim YG untuk pemetaan dan validasi kebun",
    "months": [
     1800000,
     1800000,
     0
    ]
   },
   {
    "code": "2.1.3",
    "name": "Penginapan tim YG untuk pemetaan dan validasi kebun",
    "months": [
     2000000,
     2000000,
     0
    ]
   },
   {
    "code": "2.1.4",
    "name": "Honor Hamidi — dokumentasi multimedia",
    "months": [
     750000,
     750000,
     0
    ]
   }
  ]
 },
 {
  "code": "2.2",
  "name": "Supervisi teknis dan monitoring kondisi/produksi kebun nanas",
  "items": [
   {
    "code": "2.2.1",
    "name": "Sewa mobil tim untuk supervisi dan monitoring kebun nanas termasuk pengemudi dan BBM",
    "months": [
     0,
     0,
     3000000
    ]
   },
   {
    "code": "2.2.2",
    "name": "Uang makan tim YG untuk supervisi dan monitoring kebun nanas",
    "months": [
     0,
     0,
     1800000
    ]
   },
   {
    "code": "2.2.3",
    "name": "Penginapan tim YG untuk supervisi dan monitoring kebun nanas",
    "months": [
     0,
     0,
     2000000
    ]
   },
   {
    "code": "2.2.4",
    "name": "Honor Hamidi — dokumentasi multimedia",
    "months": [
     0,
     0,
     750000
    ]
   }
  ]
 },
 {
  "code": "3.1",
  "name": "Market mapping, seleksi, dan pengembangan 1 produk turunan nanas prioritas",
  "items": [
   {
    "code": "3.1.1",
    "name": "Sewa mobil tim untuk market mapping, pengembangan prototipe, dan uji pasar",
    "months": [
     0,
     3000000,
     0
    ]
   },
   {
    "code": "3.1.2",
    "name": "Uang makan tim YG untuk market mapping, pengembangan prototipe, dan uji pasar",
    "months": [
     0,
     1800000,
     0
    ]
   },
   {
    "code": "3.1.3",
    "name": "Penginapan tim YG untuk market mapping, pengembangan prototipe, dan uji pasar",
    "months": [
     0,
     2000000,
     0
    ]
   },
   {
    "code": "3.1.4",
    "name": "Bahan baku dan bahan pendukung untuk pengembangan dan uji prototipe 1 produk turunan nanas prioritas",
    "months": [
     0,
     0,
     4275000
    ]
   },
   {
    "code": "3.1.5",
    "name": "Honor Hamidi — dokumentasi multimedia",
    "months": [
     0,
     750000,
     0
    ]
   }
  ]
 },
 {
  "code": "3.4",
  "name": "Penyusunan, validasi awal, review, dan finalisasi Business Plan KUPS — 2 kali",
  "items": [
   {
    "code": "3.4.1",
    "name": "Uang makan tim YG untuk penyusunan, validasi, review, dan finalisasi Business Plan",
    "months": [
     0,
     1800000,
     0
    ]
   },
   {
    "code": "3.4.2",
    "name": "Sewa kendaraan dan BBM tim YG",
    "months": [
     0,
     3000000,
     0
    ]
   },
   {
    "code": "3.4.3",
    "name": "Akomodasi tim YG",
    "months": [
     0,
     2000000,
     0
    ]
   },
   {
    "code": "3.4.4",
    "name": "Transport lokal peserta KUPS",
    "months": [
     0,
     1000000,
     0
    ]
   },
   {
    "code": "3.4.5",
    "name": "Konsumsi working session Business Plan",
    "months": [
     0,
     2000000,
     0
    ]
   },
   {
    "code": "3.4.6",
    "name": "Sewa tempat working session Business Plan",
    "months": [
     0,
     500000,
     0
    ]
   },
   {
    "code": "3.4.7",
    "name": "Honor Hamidi — dokumentasi multimedia",
    "months": [
     0,
     750000,
     0
    ]
   }
  ]
 }
];
function activitySummary(lines:DayunLine[],settled=false){
 const sum=(a:number[])=>a.reduce((x,y)=>x+y,0);
 const activities=lines.filter(l=>!l.service);
 // Register 55 kuitansi KPB 2. Pecah hanya untuk tampilan RAB, tanpa menambah transaksi.
 const split=[['1.1',9918000],['2.1',11300000],['2.2',3356000],['3.4',2760000]] as const;
 const claims=activities.filter(l=>l.kind==='KPB'&&(l.key==='kpb:3'||l.number==='KPB 2'));
 const claim=claims[0];
 const canSplit=settled&&claims.length===1&&claim.key==='kpb:3'&&claim.number==='KPB 2'&&!claim.code&&!claim.due&&claim.date==='2026-12-21'&&claim.cash===27334000&&claim.realized===claim.cash&&sum(split.map(x=>x[1]))===claim.cash;
 const mapped=canSplit?activities.filter(l=>l!==claim).concat(split.map(([code,cash])=>({...claim,code,cash,realized:cash}))):activities;
 const linked=new Set<DayunLine>();
 const groups=dayunRab2026.map(g=>{
  const months=[0,1,2].map(i=>sum(g.items.map(r=>r.months[i])));
  const budget=sum(months);
  const docs=mapped.filter(l=>l.code===g.code||g.items.some(r=>r.code===l.code));
  docs.forEach(l=>linked.add(l));
  const paid=docs.filter(l=>!l.due);
  const cash=sum(paid.map(l=>l.cash));
  const pendingUM=sum(paid.filter(l=>l.kind==='UM'&&l.realized==null).map(l=>l.cash));
  const pjum=sum(paid.filter(l=>l.kind==='UM').map(l=>l.realized??0));
  const kpb=sum(paid.filter(l=>l.kind==='KPB').map(l=>l.realized??0));
  const actual=pjum+kpb;
  const open=docs.some(l=>l.due||l.realized==null);
  return {...g,months,budget,docs,cash,actual,open,pendingUM,pjum,kpb};
 });
 return {groups,canSplit,unmapped:mapped.filter(l=>!linked.has(l)),total:sum(groups.map(g=>g.budget)),
  monthly:[0,1,2].map(i=>sum(groups.map(g=>g.months[i])))};
}
function reportUrl(l:DayunLine){
 if(l.kind==='KPB')return /^kpb:\d+$/.test(l.key)?'/finance/advances/claims/'+l.key.slice(4)+'#rincian':'/finance/advances/claims';
 return '/finance/advances?id='+encodeURIComponent(l.key.slice(3))+(l.realized!=null?'&view=review':'&view=um');
}
function ExpenseDocuments({docs}:{docs:DayunLine[]}){
 return <>{docs.map(l=>{
  const rows=(l.receipts||[]).filter(r=>r.code===l.code);
  const verified=!!rows.length&&rows.reduce((n,r)=>n+r.amount,0)===l.realized;
  return <section key={l.key} style={{paddingBlock:10}}>
   <a href={reportUrl(l)} target="_blank" rel="noreferrer"><strong>{l.kind==='UM'&&l.realized!=null?'PJUM untuk ':''}{l.number} ↗</strong></a>
   {l.due?<p>Belum dibayar</p>:l.realized==null?<p>UM cair {money(l.cash)} · Menunggu PJUM</p>:<>
    <p>{money(l.realized)}{verified?' · '+rows.length+' kuitansi':' · Buka laporan untuk memeriksa rincian.'}</p>
    {l.key==='kpb:3'&&<p><a href="/finance/advances/claims/3/files/workbook">Unduh Excel KPB 2</a> · <a href="/finance/advances/claims/3/files/receipts">Unduh PDF kuitansi</a></p>}
    {verified&&<div className="scroll"><table aria-label={'Kuitansi '+l.number+' kegiatan '+l.code}><thead><tr><th>No.</th><th>Tanggal</th><th>Pengeluaran</th><th className="amount">Jumlah</th></tr></thead>
    <tbody>{rows.map(r=><tr key={r.no}><td>{r.no}</td><td style={{whiteSpace:'nowrap'}}>{r.date?date(r.date):'—'}</td><td>{r.description}{r.page&&<small style={{display:'block'}}>PDF hlm. {r.page}{r.end!==r.page?'–'+r.end:''}</small>}</td><td className="amount">{money(r.amount)}</td></tr>)}</tbody>
    <tfoot><tr><th colSpan={3}>Total kegiatan {l.code}</th><th className="amount">{money(l.realized)}</th></tr></tfoot></table></div>}
   </>}
  </section>
 })}</>
}
function DayunRab({lines,registerTotal,settled}:{settled:boolean;lines:DayunLine[]|null;registerTotal?:number}){
 const {groups,unmapped,total,monthly,canSplit}=activitySummary(lines||[],settled);
 const actual=groups.reduce((n,g)=>n+g.actual,0);
 const pending=groups.reduce((n,g)=>n+g.pendingUM,0);
 const schedule=(m:number[])=>['Okt','Nov','Des'].map((label,i)=>label+' '+money(m[i])).join(' · ');
 return <section className="april-budget-detail dayun-rab" aria-label="RAB Termin 1 Dayun">
 <style>{`
 .dayun-rab{container-type:inline-size;color:#183e37}
 .dayun-rab .rab-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr));gap:9px;margin:14px 0}
 .dayun-rab .rab-stats>div{padding:14px;border-radius:12px;background:#eff6f4;font-size:13px}
 .dayun-rab .rab-stats b{display:block;font-size:17px;margin-top:5px}
 .dayun-rab .rab-stats>div:first-child{background:#145547;color:white}
 .dayun-rab .rab-grid{display:grid;grid-template-columns:minmax(185px,2fr) repeat(4,minmax(114px,1fr)) 78px;gap:9px;align-items:center;text-align:right;font-size:13px;font-variant-numeric:tabular-nums}
 .dayun-rab .rab-grid>*:first-child{text-align:left}
 .dayun-rab .rab-head{background:#e5f1ed;padding:12px 8px;margin-top:16px;border-radius:8px}
 .dayun-rab .rab-grid small{display:none}
 .dayun-rab .rab-grid progress{display:block;width:100%;accent-color:#167765;height:7px;margin-top:5px}
 .dayun-rab article{border-bottom:1px solid #d5e4e0;padding:14px 8px;overflow-wrap:anywhere}
 .dayun-rab details[open]{background:#f6f9f8;border-radius:10px;padding:10px}
 .dayun-rab .rab-links{display:flex;gap:12px;flex-wrap:wrap;margin:12px 0}
 @container(max-width:880px){.dayun-rab .rab-head{display:none}.dayun-rab .rab-grid:not(.rab-head){grid-template-columns:repeat(auto-fit,minmax(min(126px,100%),1fr));text-align:left}.dayun-rab .rab-grid strong{grid-column:1/-1}.dayun-rab .rab-grid small{display:block;color:#57746f}}
 `}</style>
 <h3>RAB kegiatan Termin 1 · Oktober–Desember 2026</h3>
 <p>{groups.length} kegiatan · {groups.reduce((n,g)=>n+g.items.length,0)} komponen</p>
 <div className="rab-stats"><div>Pagu termin<b>{money(total)}</b></div>
 {lines&&<><div>{unmapped.length?'Realisasi terpetakan':'Realisasi'}<b>{money(actual)} · {percent(actual,total)}</b></div>
 <div>UM tanpa PJUM<b>{money(pending)}</b></div>
 {!unmapped.length&&<div>Sisa pagu setelah UM<b>{money(total-actual-pending)}</b></div>}</>}
 </div>
 <div className="rab-links">
 <a href="https://docs.google.com/spreadsheets/d/13HLVQ0BiAPJPTypBthziy9kvMrTeIPNr/edit" target="_blank" rel="noreferrer">RAB pengajuan 29 Oktober 2026 ↗</a>
 {canSplit&&<a href="https://docs.google.com/spreadsheets/d/1Qe6VRWGxZEfoN-aOh_v9bPKdX_UW0CLk/edit" target="_blank" rel="noreferrer">KPB 2 · Rincian 55 kuitansi untuk empat kegiatan ↗</a>}
 </div>
 <details><summary>Alokasi bulanan dan perhitungan</summary>
 <p>{schedule(monthly)}</p>
 {lines&&!unmapped.length&&<p>Sisa pagu sebelum UM berjalan {money(total-actual)}</p>}
 <p>Kas keluar mencakup UM dan KPB yang dibayar. Serapan memakai PJUM yang dilaporkan dan realisasi KPB dibayar sesuai kode. Sisa pagu bukan saldo bank.</p>
 </details>
 {registerTotal!=null&&registerTotal!==total&&<p role="alert">Pagu register {money(registerTotal)} berbeda dari RAB sebesar {money(Math.abs(registerTotal-total))}.</p>}
 {!lines&&<p role="status">Data transaksi periode ini belum tersedia.</p>}
 {!!unmapped.length&&<details open><summary>Angka per kegiatan belum lengkap. Periksa kode · {unmapped.length} baris di luar perhitungan</summary>
 {unmapped.map((l,i)=><p key={i}>{l.number} · {l.code||'Tanpa kode'} · {l.activity}</p>)}</details>}
 <div className="rab-grid rab-head" aria-hidden="true">{['Kegiatan','Anggaran','Realisasi','UM berjalan','Sisa setelah UM','Serapan'].map(t=><b key={t}>{t}</b>)}</div>
 {groups.map(g=><article key={g.code}>
 <div className="rab-grid"><strong>{g.code} · {g.name}</strong>
 {['Anggaran','Realisasi','UM berjalan','Sisa setelah UM','Serapan'].map((label,i)=><div key={label} style={{color:i===3&&g.actual+g.pendingUM>g.budget?'#983b21':undefined}}>
 <small>{label}</small><b>{i&&!lines?'—':[money(g.budget),money(g.actual),money(g.pendingUM),money(g.budget-g.actual-g.pendingUM),percent(g.actual,g.budget)][i]}</b>
 {i===4&&lines&&g.budget>0&&<progress aria-label={'Serapan '+g.code} max={g.budget} value={Math.max(0,Math.min(g.actual,g.budget))}/>}</div>)}</div>

 {lines&&<div>{!g.docs.length?'Belum ada dokumen tertaut':g.open?'Masih ada laporan atau pembayaran tertunda':'Realisasi tercatat'}{g.actual>g.budget&&<strong role="alert"> · Melebihi pagu {money(g.actual-g.budget)}</strong>}</div>}
 {g.docs.length>0&&<details><summary style={{cursor:'pointer',padding:'10px 0'}}>Rincian pengeluaran dan laporan · {g.docs.length} dokumen</summary>
 <ExpenseDocuments docs={g.docs}/>
 </details>}
 <details><summary style={{cursor:'pointer',padding:'8px 0'}}>Rencana anggaran · {g.items.length} komponen</summary>
 <p>{schedule(g.months)}</p>
 {g.items.map(r=><div key={r.code} style={{paddingBlock:6}}>{r.code} · {r.name} · <b>{money(r.months.reduce((a,b)=>a+b,0))}</b><br/><small>{schedule(r.months)}</small></div>)}
 </details></article>)}
 </section>
}
function TermOne({rows,lines,claims,timeline}:{rows:ActivityBudget[];lines:DayunLine[];claims:Map<string,number>;timeline:TimelineActivity[]|null}){
 const [mode,change]=useState(3);
 const planned=rows.filter(r=>r.periodBudget>0&&r.code!=='APRIL-JASA-UM');
 const traced=new Set(lines.filter(l=>!l.service&&l.code).map(l=>l.code));
 const untouched=(r:ActivityBudget)=>!traced.has(r.code)&&![r.legacyUm,r.disbursed,r.pending,r.reported,r.reportDraft,claims.get(r.code)].some(Boolean);
 const pending=planned.filter(untouched);
 const reported=(r:ActivityBudget)=>r.reported>0;
 const groups=[pending,planned.filter(r=>!untouched(r)&&!reported(r)),planned.filter(reported),planned];
 if(!planned.length)return null;
 return <section className="april-budget-detail" aria-label="Kegiatan termin pertama">
 <h3>Termin 1 · Status keuangan kegiatan</h3>
 <div style={{display:'flex',flexWrap:'wrap',gap:8}}>{['Belum ada catatan','Tercatat · tanpa nilai PJUM','PJUM dilaporkan','Semua'].map((name,i)=>
 <button type="button" key={name} aria-pressed={mode===i} onClick={()=>change(i)} style={{padding:'10px 14px',background:mode===i?'#125c55':'#edf6f3',color:mode===i?'white':'#125c55',borderRadius:16,border:0,maxWidth:'100%',whiteSpace:'normal'}}>{name} · {groups[i].length}</button>)}</div>
 <progress aria-label="Pos dengan catatan keuangan" max={planned.length} value={planned.length-pending.length} style={{width:'100%',accentColor:'#138276'}}/>
 {mode===0&&<div className="dyn-line"><span>Pagu tanpa catatan tertaut</span><b>{money(pending.reduce((n,r)=>n+r.periodBudget,0))}</b></div>}
 {!groups[mode].length&&<small>Tidak ada kegiatan pada filter ini.</small>}
 {groups[mode].map(r=>{
 const docs=lines.filter(l=>!l.service&&l.code===r.code);
 const excess=r.reported>r.periodBudget;
 const facts:[string,number][]=[['UM diproses',r.pending],['UM cair',r.legacyUm+r.disbursed],['Draf PJUM',r.reportDraft],['Klaim ke donor',claims.get(r.code)??0]];
 return <details key={r.code} style={{padding:'12px 0',borderTop:'1px solid #dbe7e3',overflowWrap:'anywhere'}}>
 <summary style={{cursor:'pointer'}}>{r.code} · {r.name}
 <span style={{display:'flex',justifyContent:'space-between',flexWrap:'wrap',gap:6,marginTop:6}}>
 <b>Pagu {money(r.periodBudget)}</b>
 {reported(r)&&<span style={{color:excess?'#a33620':'#125c55'}}>PJUM {money(r.reported)} · {percent(r.reported,r.periodBudget)}</span>}</span>
 {reported(r)&&<progress aria-label={'Serapan PJUM '+r.code} max={r.periodBudget} value={Math.min(r.reported,r.periodBudget)} style={{width:'100%',accentColor:excess?'#a33620':'#138276'}}/>}
 </summary>
 {excess&&<strong role="alert">PJUM melebihi pagu {money(r.reported-r.periodBudget)}</strong>}
 {facts.filter(([,n])=>n>0).map(([label,n])=><div className="dyn-line" key={label}><span>{label}</span><b>{money(n)}</b></div>)}
 {timeline?.filter(t=>t.budgetCode===r.code).map((t,i)=><div key={i}>{t.title} · {t.months}</div>)}
 {docs.map(l=><div key={l.key} style={{display:'flex',flexWrap:'wrap',gap:12,paddingBlock:6}}>
 <a href={l.kind==='UM'?'/finance/advances?project=APRIL&view=um&id='+encodeURIComponent(l.key.slice(3)):reportUrl(l)}>{l.kind==='UM'?'UM ':''}{l.number}</a>
 {l.kind==='UM'&&!['disbursed','pjum_draft','pjum_returned'].includes(l.status)&&<a href={'/finance/advances?id='+encodeURIComponent(l.key.slice(3))+'&view=review'}>Lihat PJUM</a>}
 {l.date&&<span>{date(l.date)}</span>}</div>)}
 {!docs.length&&<a href="/finance/advances?project=APRIL">Telusuri UM dan PJUM ↗</a>}</details>})}
 {mode===0&&pending.length>0&&<small>Periksa pelaksanaan di lapangan jika biaya belum tercatat.</small>}
 </section>
}
