'use client';
import {Children,cloneElement,isValidElement,useEffect,useRef,useState,Fragment} from 'react';
import type {ReactNode,ReactElement,FormEvent} from 'react';
import baselineHistory from './finance-history.json';
import {useLiveBankHistory} from './live-bank';
import {aprilCash,aprilFunding,aprilServiceReceipt} from './april-cash-policy';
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
// Contract end dates for projects with a confirmed reporting period.
const projectEnds: Record<string,string> = {
 'Aramco Phase 3':'2026-12-31',
 'Penabulu':'2027-02-28',
 'SPM-CLS':'2027-03-31',
 'APRIL Dayun':'2027-09-14',
};
function orderedProjects(nodes:ReactNode){
 const today=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Jakarta'});
 function end(node:ReactNode){
  if(!isValidElement<{children?:ReactNode}>(node))return '';
  const title=Children.toArray(node.props.children).map(child=>
    isValidElement<{children?:ReactNode}>(child)?child.props.children:child)
   .filter(child=>typeof child==='string').join(' ').trim();
  const match=Object.keys(projectEnds).find(name=>title===name||title.startsWith(name+' '));
  return match&&projectEnds[match]>=today?projectEnds[match]:'';
 }
 return Children.toArray(nodes).sort((a,b)=>(end(a)||'9999').localeCompare(end(b)||'9999'));
}
export function AprilProjectShell({children}:{children:ReactNode}){
 const [active,setActive]=useState(false);
 function controls(node:ReactNode):ReactNode{return Children.map(node,child=>{
  if(!isValidElement(child))return child;const el=child as ReactElement<any>,p=el.props;
  if(el.type==='select')return cloneElement(el,{value:active?'__APRIL':p.value,onChange:(e:any)=>{if(e.target.value==='__APRIL')setActive(true);else{setActive(false);p.onChange?.(e);}}},orderedProjects([p.children,<option key="APRIL" value="__APRIL">APRIL Dayun</option>]));
  return p.children?cloneElement(el,{},controls(p.children)):el;
 });}
 function tabs(node:ReactNode):ReactNode{return Children.map(node,child=>{if(!isValidElement(child))return child;const el=child as ReactElement<any>;return cloneElement(el,el.props.role==='tab'?{'aria-selected':active?false:el.props['aria-selected'],onClick:(e:any)=>{setActive(false);el.props.onClick?.(e);}}:{},el.props.children);});}
 return <section className="project-dossier">{Children.map(children,child=>{
  if(!isValidElement(child))return active?null:child;const el=child as ReactElement<any>;
  if(el.props.className==='dossier-topbar')return controls(el);
  if(el.props.className==='dossier-project-rail')return <Fragment>{cloneElement(el,{},orderedProjects([tabs(el.props.children),<button key="APRIL" type="button" role="tab" aria-selected={active} onClick={()=>setActive(true)}><b>APRIL Dayun</b><small>2026–2027</small></button>]))}{active&&<AprilCashflow />}</Fragment>;
  if(el.type==='style')return el;
  return active?null:el;
 })}<style>{'.dossier-rollforward .april-metric-value{font:inherit;color:inherit;background:transparent;border:0;padding:0;text-decoration:underline;text-underline-offset:3px;cursor:pointer}.april-budget-detail{margin:16px 0;border-top:1px solid #dbe3de;padding-top:16px}.april-budget-detail summary{cursor:pointer;font-weight:700}.april-budget-detail table{width:100%;border-collapse:collapse;font-size:.9rem;margin-top:12px}.april-budget-detail th,.april-budget-detail td{padding:10px 12px;border-bottom:1px solid #e3e9e5;text-align:left}.april-budget-detail .amount{text-align:right;white-space:nowrap}.april-budget-detail .scroll{overflow:auto}@media(max-width:640px){.april-budget-detail th,.april-budget-detail td{padding:8px}}'}</style></section>;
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
const advanceStatus:Record<string,string>={draft:'Draf UM',returned:'UM dikembalikan',submitted:'Pemeriksaan Keuangan',checked:'Persetujuan Direktur',approved:'Siap dicairkan',disbursed:'Menunggu PJUM',pjum_draft:'Draf PJUM',pjum_returned:'PJUM dikembalikan',pjum_submitted:'Pemeriksaan PJUM',pjum_checked:'Persetujuan PJUM',settlement:'Penyelesaian selisih',closed:'Selesai',cancelled:'Dibatalkan'};
function AprilAdvances(){
 const [records,setRecords]=useState<ProjectAdvance[]|null>(null);
 const [error,setError]=useState('');
 useEffect(()=>{
  const controller=new AbortController();
  fetch('/finance/advances/api/project-advances?id=APRIL',{cache:'no-store',signal:controller.signal})
   .then(async response=>{if(!response.ok)throw Error('Daftar UM belum dapat dimuat.');setRecords(await response.json());})
   .catch(err=>{if(err.name!=='AbortError')setError(err.message);});
  return ()=>controller.abort();
 },[]);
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
 return <details className="april-budget-detail april-mutations" ref={details}>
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


const claimStatuses={reviewed:'Diperiksa · siap diajukan',submitted:'Diajukan',accepted:'Disetujui APRIL'};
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
  {claim?<><p>{claim.period} · <strong>{claimStatuses[claim.status]}</strong></p>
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
 const byCode=new Map(budgets.map(row=>[row.code,row]));
 const shown=new Set<string>();
 const budgetRow=(row:ActivityBudget)=>{
  const claimAmount=claim?.get(row.code)??0;
  const metrics=[
   ['Pagu proposal',money(row.annualBudget)],['Pagu termin',money(row.periodBudget)],
   ['UM cair',money(row.legacyUm+row.disbursed)],['Draf PJUM',money(row.reportDraft??0)],
   ['PJUM dilaporkan',money(row.reported)],['Nilai klaim',claim?money(claimAmount):'—'],
   ['Serapan termin',claim?percent(claimAmount,row.periodBudget):'—'],
   ['Sisa pagu',row.remaining===null?'—':money(row.remaining)]
  ];
  return <details className="dayun-budget-position" key={row.code} id={'april-budget-'+row.code}>
   <summary>Rincian RAB {row.code}
    {(row.reportDraft??0)>0&&<span className="dayun-budget-draft">Draf PJUM {money(row.reportDraft)}</span>}
   </summary>
   <div className="dayun-budget-body">
    <p><strong>{row.name}</strong> · {row.management?'Dana jasa':'Dana kegiatan'}</p>
    <dl>{metrics.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    <p>Serapan termin dihitung dari nilai klaim. Sisa pagu memperhitungkan komitmen UM.</p>
   </div>
  </details>;
 };
 const scheduleRows=timeline?.map(item=>{
  const row=item.budgetCode?byCode.get(item.budgetCode):undefined;
  const first=!!row&&!shown.has(row.code);
  if(row)shown.add(row.code);
  return <Fragment key={item.code}>
   {item.group&&<h4>{item.group}</h4>}
   <div className="dayun-schedule-activity">
    <strong>{item.code} · {item.title}</strong><span>{item.months}</span>
    <span className="dayun-schedule-source">{row&&!first&&<><a href={'#april-budget-'+row.code}>RAB {row.code}</a> · </>}
     {item.state==='Pos dengan pagu Termin 1'?'Termin 1':item.state}
    </span>
   </div>
   {first&&row&&budgetRow(row)}
  </Fragment>;
 });
 const remaining=budgets.filter(row=>!row.management&&!shown.has(row.code));
 return <section className="april-budget-detail">
  <h3>Jadwal dan serapan APRIL Dayun</h3>
  <p><a href="https://webgisyg.id/dayun.html#perjalanan-program">Timeline WebGIS Dayun</a> · <a href="/finance/advances/dayun">Jadwal dan pemetaan anggaran</a></p>
  {!timeline&&<p role="status">Timeline WebGIS sementara belum dapat dimuat. Rincian pos RAB tetap tersedia.</p>}
  <div className="dayun-schedule-budget">
   {scheduleRows}
   {!!timeline&&remaining.length>0&&<h4>Pos RAB lainnya</h4>}
   {remaining.map(budgetRow)}
  </div>
  <style>{`
   .dayun-schedule-budget{min-width:0;font-size:.875rem}
   .dayun-schedule-budget h4{margin:1rem 0 .2rem;padding:.25rem .65rem;color:#234437;border-bottom:1px solid #d9e6dd}
   .dayun-schedule-activity{display:grid;grid-template-columns:minmax(0,1.45fr) minmax(0,1fr) minmax(0,.75fr);gap:.25rem .75rem;padding:.45rem .65rem;border-bottom:1px solid #e1e9e4}
   .dayun-schedule-budget :is(strong,span,dt,dd){min-width:0;overflow-wrap:anywhere}
   .dayun-schedule-source,.dayun-budget-position dt{color:#476457;font-size:.8rem}
   .dayun-budget-position{min-width:0;padding:.25rem .65rem .35rem;border-bottom:1px solid #e1e9e4;scroll-margin-top:1rem}
   .dayun-budget-position summary{color:#285943;font-size:.8rem}
   .dayun-budget-draft{margin-inline-start:.55rem;font-weight:400}
   .dayun-budget-body{padding:.2rem .65rem .45rem;margin-top:.3rem;background:#f4f8f5;border-radius:.35rem}
   .dayun-budget-body p{margin:.35rem 0}
   .dayun-budget-position dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,6.75rem),1fr));gap:.4rem .75rem;margin:.4rem 0 0}
   .dayun-budget-position dl>div{min-width:0}
   .dayun-budget-position dd{margin:0;font-weight:650;font-variant-numeric:tabular-nums}
   @media(max-width:650px){.dayun-schedule-activity{grid-template-columns:repeat(2,minmax(0,1fr))}.dayun-schedule-activity>strong{grid-column:1 / -1}}
   @media(max-width:380px){.dayun-schedule-activity{grid-template-columns:minmax(0,1fr)}}
  `}</style>
 </section>;
}
export default function AprilCashflow(){
 const [budget,setBudget]=useState<any>(null),[error,setError]=useState('');
 useEffect(()=>{const c=new AbortController();fetch('/finance/advances/api/project?id=APRIL&timeline=1',{cache:'no-store',signal:c.signal}).then(async r=>{const b=await r.json();if(!r.ok)throw Error(b.error||'Anggaran belum dapat dimuat.');setBudget(b);}).catch(e=>{if(e.name!=='AbortError')setError(e.message);});return()=>c.abort();},[]);
 const history=useLiveBankHistory(baselineHistory);
 const cash=aprilCash(history.rows),s=budget?.budgetSummary,rows:ActivityBudget[]=budget?.activities||[];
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
 const [selected,setSelected]=useState<string|null>(null);
 const [mutationRequest,setMutationRequest]=useState<{selection:AprilMutationSelection;revision:number}>();
 const cashflowOrigin=useRef<HTMLButtonElement>(null);
 const viewMutations=(selection:AprilMutationSelection,origin?:HTMLButtonElement)=>{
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
  {label:group.label+' masuk',amount:group.incoming,transactions:group.transactions.filter(row=>row.credit>0)},
  {label:group.label+' keluar',amount:group.outgoing,transactions:group.transactions.filter(row=>row.debit>0)}
 ]);
 const detail=metrics.find(metric=>metric.label===selected);
 return <>
 <header aria-label="Arus kas APRIL Dayun"><div><span className="dossier-project-status">APRIL Group</span><h2>APRIL Dayun</h2><p>{s?'Periode kontrak proyek: '+date(s.contractStart)+' – '+date(s.contractEnd):'Program agroforestri Dayun'}</p></div></header>
 <section className="dossier-rollforward"><div className="dossier-rollforward-head"><h3>Saldo dan mutasi per dana</h3><small>Register mutasi bank</small></div>{!cash.rows.length&&<p className="dossier-funding-note">Belum ada mutasi bank yang dialokasikan ke APRIL Dayun.</p>}<dl>{metrics.map(metric=>
 <div key={metric.label}><dt>{metric.label}</dt><dd><button className="april-metric-value" type="button" aria-label={`Rincian ${metric.label}`} aria-expanded={selected===metric.label} onClick={()=>setSelected(selected===metric.label?null:metric.label)}>
 {money(metric.amount/100)}</button></dd></div>
 )}</dl>
 {detail&&<section className="april-budget-detail"><h4>Rincian {detail.label.toLowerCase()}</h4>
 <AprilTransactionTable rows={detail.transactions}/></section>}
 <details className="dossier-note"><summary>Catatan perhitungan</summary><p>Anggaran merupakan rencana pembiayaan. Kas mengikuti alokasi mutasi bank. Pelaporan PJUM tidak dihitung sebagai transaksi kas kedua.</p></details></section>
 {error&&<p role="alert">{error}</p>}{!budget&&!error&&<p role="status">Memuat anggaran proyek…</p>}
 {s&&<section className="dossier-rollforward">
  <div className="dossier-rollforward-head"><h3>Anggaran</h3><small>Pagu proyek APRIL Dayun</small></div>
  <dl>
   <div><dt>Total proposal 12 bulan</dt><dd>{money(s.servicesTotal+s.annualActivitiesTotal)}</dd></div>
   <div><dt>Jasa · 12 bulan</dt><dd>{money(s.servicesTotal)}</dd></div>
   <div><dt>Kegiatan · 12 bulan</dt><dd>{money(s.annualActivitiesTotal)}</dd></div>
   <div><dt>Kegiatan · termin berjalan</dt><dd>{money(s.periodTotal)}</dd><small>{date(s.periodStart)} – {date(s.periodEnd)}</small></div>
  </dl>
 </section>}
 {s&&<AprilActivityClaim claim={claim} budget={s} budgetVersion={budget.claimBudgetVersion} activities={activities}
  onSave={activityClaim=>setBudget((previous:any)=>({...previous,activityClaim}))} />}
 <AprilAdvances />
 <AprilMobileTableStyles />
 <nav aria-label="Layanan APRIL Dayun"><a href="/finance/projects/april/cash">Ringkasan kas proyek</a><a href="/finance/advances?project=APRIL">UM &amp; PJUM</a><a href="/finance/advances/budget">Anggaran dan dokumen proyek</a>{cash.rows.length>0&&<button type="button" className="april-metric-value" onClick={()=>viewMutations({direction:'in'})}>Lihat kas masuk</button>}</nav>
 {s&&<><AprilTimelineBudget timeline={budget.timeline} budgets={rows} claim={claim?claimByActivity:null}/>

 {s&&<AprilMonthlyCashflow start={s.contractStart} end={s.contractEnd} services={contractServices} transactions={cash.rows} onViewMutations={viewMutations}/>}
 <details className="april-budget-detail"><summary>Rincian jasa pendampingan</summary><div className="scroll"><table><thead><tr><th>Komponen</th><th scope="col">Periode pembayaran</th><th scope="col" className="amount">Alokasi kontrak per bulan</th><th className="amount">Anggaran 12 bulan</th></tr></thead><tbody>{contractServices.map(row=><tr key={row.code}><th scope="row">{row.code} · {row.name}</th><td>Belum ditetapkan</td><td className="amount">{money(row.annualBudget/12)}</td><td className="amount">{money(row.annualBudget)}</td></tr>)}</tbody></table></div><p>Alokasi per bulan dihitung dari anggaran kontrak 12 bulan dibagi 12.</p></details></>}


 {relatedReturns.length>0&&<section className="april-budget-detail"><h3>Bukti pengembalian dana ke kantor</h3>
  {relatedReturns.map(row=><div key={row.id}><p>{date(row.date||'')} · {money(row.credit/100)} · {row.description}</p>
   <ul>{aprilEvidence(row).map(([url,label])=><li key={url}><a href={url} target="_blank" rel="noopener">{label}</a></li>)}</ul></div>)}
 </section>}
 {cash.rows.length>0&&<AprilMutations key={mutationRequest?.revision??0} rows={cash.rows} selection={mutationRequest?.selection} onBack={cashflowOrigin.current?returnToCashflow:undefined}/>}
 </>;
}
