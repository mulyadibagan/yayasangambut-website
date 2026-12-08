'use client';
import {Children,cloneElement,isValidElement,useEffect,useState,Fragment} from 'react';
import type {ReactNode,ReactElement} from 'react';
import history from './finance-history.json';
import {aprilCash} from './april-cash-policy';
const money=(n:number)=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(n);
type ActivityBudget={
 code:string;name:string;management:boolean;annualBudget:number;periodBudget:number;
 legacyUm:number;disbursed:number;reported:number;pending:number;remaining:number|null;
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
   <div className="scroll"><table><thead><tr><th>Nomor UM</th><th>Kegiatan</th><th>Status</th><th>Tanggal pencairan</th><th>Referensi pencairan</th><th className="amount">Nilai UM</th></tr></thead>
   <tbody>{records.map(row=><tr key={row.id}><td><a href={'/finance/advances?project=APRIL&view=um&id='+encodeURIComponent(row.id)}>{row.number}</a></td><td>{row.activity}</td><td>{advanceStatus[row.status]||row.status}</td><td>{row.paidDate?date(row.paidDate):"—"}</td><td>{row.paymentReference||"—"}</td><td className="amount">{money(row.total)}</td></tr>)}</tbody></table></div>}
 </section>;
}
type MonthlyBankRow = {date?:string|null; description:string; credit:number; debit:number};
const fundingLabels={services:'Dana jasa',activities:'Dana kegiatan',pending:'Belum diklasifikasikan'};
type AprilFunding = keyof typeof fundingLabels;

function aprilFunding(row:MonthlyBankRow):AprilFunding{
 // Use reconciled bank references rather than inferring funding from the APRIL project label.
 if(row.date==='2026-12-03'&&row.credit===19521600000&&row.description.includes('RIAU ANDALAN PULP'))return 'services';
 if(row.credit>0&&/20261118CENAIDJA010O0267316311|20261119CENAIDJA010O0270734209|20261119CENAIDJA010O0270904473/.test(row.description))return 'activities';
 if(row.debit>0&&/\b0069903[78]\b/.test(row.description))return 'activities';
 return 'pending';
}

function AprilMonthlyCashflow({start,end,services,transactions}:{
 start:string; end:string; services:ActivityBudget[]; transactions:MonthlyBankRow[];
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
  if(!month || !period.test(month))continue;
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

 return <details className="april-budget-detail">
  <summary>Cashflow bulanan APRIL Dayun</summary>
  <p>Alokasi jasa diratakan selama 12 bulan mulai bulan awal kontrak. Neto dihitung secara proporsional setelah potongan termin 2%. Payroll dicatat terpisah. Mutasi bank ditampilkan menurut kelompok dana dan tanggal transaksi. Tanda — berarti belum ada mutasi tercatat atau bulan di luar 12 alokasi.</p>
  <div className="scroll"><table>
   <colgroup span={1}/>{monthlyAllocations.map(row=><colgroup key={row.code} span={2}/>)}<colgroup span={2}/>{cashGroups.map(group=><colgroup key={group} span={2}/>)}
   <thead>
    <tr>
     <th scope="col" rowSpan={2}>Bulan</th>
     {monthlyAllocations.map(row=><th key={row.code} scope="colgroup" colSpan={2}>{row.name}</th>)}
     <th scope="colgroup" colSpan={2}>Total alokasi kontrak</th>
     {cashGroups.map(group=><th key={group} scope="colgroup" colSpan={2}>{fundingLabels[group]}</th>)}
    </tr>
    <tr>{[...monthlyAllocations,{code:'total'}].map(row=><Fragment key={row.code}>
     <th scope="col" className="amount">Bruto</th>
     <th scope="col" className="amount">Neto setelah 2%</th>
    </Fragment>)}{cashGroups.map(group=><Fragment key={group}>
     <th scope="col" className="amount">Kas masuk</th>
     <th scope="col" className="amount">Kas keluar</th>
    </Fragment>)}</tr>
   </thead>
   <tbody>{Array.from({length:monthCount},(_,offset)=>{
    const monthDate=new Date(Date.UTC(Number(from[1]),Number(from[2])-1+offset,1));
    const month=monthDate.toISOString().slice(0,7);
    const planned=offset<12;
    return <tr key={month}>
     <th scope="row">{label.format(monthDate)}</th>
     {monthlyAllocations.map(row=><Fragment key={row.code}>
      <td className="amount">{planned?money(row.gross):'—'}</td>
      <td className="amount">{planned?money(row.net):'—'}</td>
     </Fragment>)}
     <td className="amount">{planned?money(grossTotal):'—'}</td>
     <td className="amount">{planned?money(netTotal):'—'}</td>
     {cashGroups.map(group=>{
      const actual=bankByMonth.get(month+'-'+group);
      return <Fragment key={group}>
       <td className="amount">{actual?money(actual.credit/100):'—'}</td>
       <td className="amount">{actual?money(actual.debit/100):'—'}</td>
      </Fragment>;
     })}
    </tr>;
   })}</tbody>
  </table></div>
 </details>;
}

export default function AprilCashflow(){
 const [budget,setBudget]=useState<any>(null),[error,setError]=useState('');
 useEffect(()=>{const c=new AbortController();fetch('/finance/advances/api/project?id=APRIL',{cache:'no-store',signal:c.signal}).then(async r=>{const b=await r.json();if(!r.ok)throw Error(b.error||'Anggaran belum dapat dimuat.');setBudget(b);}).catch(e=>{if(e.name!=='AbortError')setError(e.message);});return()=>c.abort();},[]);
 const cash=aprilCash(history.rows),s=budget?.budgetSummary,rows:ActivityBudget[]=budget?.activities||[];
 const fundingGroups=(Object.keys(fundingLabels) as AprilFunding[]).map(key=>{
  const transactions=cash.rows.filter(row=>aprilFunding(row)===key);
  return {
   key, label:fundingLabels[key], transactions,
   incoming:transactions.reduce((sum,row)=>sum+row.credit,0),
   outgoing:transactions.reduce((sum,row)=>sum+row.debit,0)
  };
 }).filter(group=>group.key!=='pending'||group.transactions.length>0);
 const activities=rows.filter(row=>!row.management);
 const [selected,setSelected]=useState<string|null>(null);
 const metrics=fundingGroups.flatMap(group=>[
  {label:group.label+' masuk',amount:group.incoming,transactions:group.transactions.filter(row=>row.credit>0)},
  {label:group.label+' keluar',amount:group.outgoing,transactions:group.transactions.filter(row=>row.debit>0)},
  {label:'Saldo '+group.label.toLowerCase(),amount:group.incoming-group.outgoing,transactions:group.transactions}
 ]);
 const detail=metrics.find(metric=>metric.label===selected);
 return <>
 <header aria-label="Arus kas APRIL Dayun"><div><span className="dossier-project-status">APRIL Group</span><h2>APRIL Dayun</h2><p>{s?'Periode kontrak proyek: '+date(s.contractStart)+' – '+date(s.contractEnd):'Program agroforestri Dayun'}</p></div><div className="dossier-balance">{fundingGroups.map(group=><div key={group.key}><small>Saldo {group.label.toLowerCase()}</small> <strong>{money((group.incoming-group.outgoing)/100)}</strong></div>)}</div></header>
 <section className="dossier-rollforward"><div className="dossier-rollforward-head"><h3>Angka utama</h3><small>Register mutasi bank</small></div>{!cash.rows.length&&<p className="dossier-funding-note">Belum ada mutasi bank yang dialokasikan ke APRIL Dayun.</p>}<dl>{metrics.map(metric=>
 <div key={metric.label}><dt>{metric.label}</dt><dd><button className="april-metric-value" type="button" aria-label={`Rincian ${metric.label}`} aria-expanded={selected===metric.label} onClick={()=>setSelected(selected===metric.label?null:metric.label)}>
 {money(metric.amount/100)}</button></dd></div>
 )}</dl>
 {detail&&<section className="april-budget-detail"><h4>Rincian {detail.label.toLowerCase()}</h4>
 {detail.transactions.length===0?<p>Belum ada transaksi untuk kategori ini.</p>:<div className="scroll"><table><thead><tr><th>Tanggal</th><th>Uraian transaksi</th><th className="amount">Masuk</th><th className="amount">Keluar</th></tr></thead>
 <tbody>{detail.transactions.map((row:any)=><tr key={row.id}><td>{row.date||row.rawDate}</td><td>{row.description}</td><td className="amount">{money(row.credit/100)}</td><td className="amount">{money(row.debit/100)}</td></tr>)}</tbody></table></div>}
 <p><b>{detail.label} · {money(detail.amount/100)}</b></p></section>}
 <details className="dossier-note"><summary>Catatan perhitungan</summary><p>Anggaran merupakan rencana pembiayaan. Kas mengikuti alokasi mutasi bank. Pelaporan PJUM tidak dihitung sebagai transaksi kas kedua.</p></details></section>
 {error&&<p role="alert">{error}</p>}{!budget&&!error&&<p role="status">Memuat anggaran proyek…</p>}
 {s&&<><section className="linked-project-status"><div><h3>Pagu proposal · 12 bulan</h3><strong>{money(s.servicesTotal+s.annualActivitiesTotal)}</strong><p>Kegiatan {money(s.annualActivitiesTotal)} · jasa pendampingan {money(s.servicesTotal)}</p></div><div><h3>Jasa pendampingan</h3><strong>{money(s.servicesTotal)}</strong><p>Anggaran 12 bulan. Pembayaran gaji aktual dicatat terpisah.</p></div><div><h3>Kegiatan termin berjalan</h3><strong>{money(s.periodTotal)}</strong><p>{date(s.periodStart)} – {date(s.periodEnd)}</p></div></section></>}
 <AprilAdvances />
 <nav aria-label="Layanan APRIL Dayun"><a href="/finance/advances?project=APRIL">UM &amp; PJUM</a><a href="/finance/advances/budget">Anggaran dan dokumen proyek</a></nav>
 <section className="april-budget-detail"><h3>Pencairan dana proyek</h3>
  {fundingGroups.map(group=><details key={group.key}>
   <summary>{group.label} · {money(group.incoming/100)}</summary>
   <div className="scroll"><table>
    <thead><tr><th>Tanggal dana masuk</th><th>Keterangan mutasi</th><th className="amount">Dana cair</th></tr></thead>
    <tbody>{group.transactions.filter(row=>row.credit>0).map(row=><tr key={row.id}><td>{row.date?date(row.date):row.rawDate}</td><td>{row.description}</td><td className="amount">{money(row.credit/100)}</td></tr>)}</tbody>
   </table></div>
  </details>)}
 </section>
 {s&&<><section className="april-budget-detail"><h3>Serapan per kegiatan</h3>
  <p>PJUM dilaporkan mencakup laporan yang masih diperiksa. Persentase membandingkan nilai PJUM dilaporkan dengan pagu termin. Sisa pagu memperhitungkan komitmen UM.</p>
  <div className="scroll"><table><thead><tr><th>Kegiatan</th><th className="amount">Pagu proposal</th><th className="amount">Pagu termin</th><th className="amount">UM cair</th><th className="amount">PJUM dilaporkan</th><th className="amount">Serapan termin</th><th className="amount">Sisa pagu termin</th></tr></thead>
   <tbody>{activities.map(row=><tr key={row.code}><th scope="row">{row.code} · {row.name}</th><td className="amount">{money(row.annualBudget)}</td><td className="amount">{money(row.periodBudget)}</td><td className="amount">{money(row.legacyUm+row.disbursed)}</td><td className="amount">{money(row.reported)}</td><td className="amount">{percent(row.reported,row.periodBudget)}</td><td className="amount">{row.remaining===null?'—':money(row.remaining)}</td></tr>)}</tbody>
  </table></div>
 </section>
 {s&&<AprilMonthlyCashflow start={s.contractStart} end={s.contractEnd} services={rows.filter(row=>row.management)} transactions={cash.rows}/>}
 <details className="april-budget-detail"><summary>Rincian jasa pendampingan</summary><div className="scroll"><table><thead><tr><th>Komponen</th><th scope="col">Periode pembayaran</th><th scope="col" className="amount">Alokasi kontrak per bulan</th><th className="amount">Anggaran 12 bulan</th></tr></thead><tbody>{rows.filter(row=>row.management).map(row=><tr key={row.code}><th scope="row">{row.code} · {row.name}</th><td>Belum ditetapkan</td><td className="amount">{money(row.annualBudget/12)}</td><td className="amount">{money(row.annualBudget)}</td></tr>)}</tbody></table></div><p>Alokasi per bulan dihitung dari anggaran kontrak 12 bulan dibagi 12.</p></details></>}


 {cash.rows.length>0&&<details className="april-budget-detail"><summary>Mutasi rekening</summary><div className="scroll"><table><thead><tr><th>Tanggal</th><th>Uraian</th><th>Kelompok dana</th><th>Masuk</th><th>Keluar</th></tr></thead><tbody>{cash.rows.map((r:any)=><tr key={r.id}><td>{r.date||r.rawDate}</td><td>{r.description}</td><td>{fundingLabels[aprilFunding(r)]}</td><td>{money(r.credit/100)}</td><td>{money(r.debit/100)}</td></tr>)}</tbody></table></div></details>}
 </>;
}
