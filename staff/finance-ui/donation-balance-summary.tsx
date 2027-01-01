'use client';
import {useEffect,useState} from 'react';
type Snapshot={bankClosing:number;combinedBank?:number;asOf:string;transactionCount:number;pekanbaruDate?:string;pekanbaruBalance?:number;pekanbaruCount?:number;refundPending?:{count:number;amount:number}|null;pekanbaruPending?:number};
export function BankBalances({bank}:{bank:Snapshot|null}){
 if(!bank)return <p role="status">Memuat saldo kedua rekening…</p>;
 const {bankClosing,combinedBank,pekanbaruBalance,pekanbaruDate}=bank;
 if(!pekanbaruDate||combinedBank==null||pekanbaruBalance==null||bank.pekanbaruCount==null||
    ![bankClosing,combinedBank,pekanbaruBalance].every(Number.isFinite)||
    Math.round(combinedBank*100)!==Math.round(bankClosing*100)+Math.round(pekanbaruBalance*100))
  return <p role="status">Saldo kedua rekening belum dapat dicocokkan. <a href="/finance/journal?view=rekonsiliasi-bank">Periksa register</a></p>;
 const pending=(bank.pekanbaruPending??0)-(bank.refundPending?.count??0);
 const money=new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',minimumFractionDigits:2,maximumFractionDigits:2});
 const date=(iso:string)=>/^\d{4}-\d{2}-\d{2}$/.test(iso)?new Date(iso+'T00:00:00Z').toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}):iso;
 return <section aria-label="Saldo rekening yayasan" style={{margin:'12px 0 18px'}}>
 <div className="yg-bank-grid" style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,205px),1fr))',gap:10}}>
 {([
 ['Total dua rekening',combinedBank,'Lihat semua mutasi →','/finance/bank?rekening=ALL'],
 ['Mandiri Bintaro · 8440',bankClosing,''+date(bank.asOf)+' · '+bank.transactionCount+' mutasi →','/finance/bank?rekening=BTR'],
 ['Mandiri Pekanbaru Nangka · 9894',pekanbaruBalance,''+date(pekanbaruDate)+' · '+bank.pekanbaruCount+' mutasi →','/finance/bank?rekening=PKU']
 ] as const).map(([label,amount,note,href],i)=><a key={label} href={href}  style={{display:'grid',gap:3,padding:10,borderRadius:10,background:i===0?'#104b40':'#edf6f3',color:i===0?'white':'#104b40',textDecoration:'none'}}>
 <span>{label}</span><strong style={{fontSize:'clamp(17px,2vw,22px)',overflowWrap:'anywhere'}}>{money.format(amount)}</strong><small>{note}</small>
 {combinedBank>0&&bankClosing>=0&&pekanbaruBalance>=0&&<span className="yg-mini-bar" aria-hidden="true">
 {i===0?<><i style={{width:bankClosing/combinedBank*100+'%'}}/><i style={{width:pekanbaruBalance/combinedBank*100+'%'}}/></>:<i style={{width:amount/combinedBank*100+'%',background:i===1?'#3675bb':'#218a85'}}/>}
 </span>}</a>)}
 </div>
 {pending>0&&<p role="alert"><a href="/finance/journal/pekanbaru">{pending} mutasi Pekanbaru perlu ditautkan ke jurnal</a> · sudah termasuk saldo.</p>}

 </section>;
}
export default function DonationBalanceSummary(){
 const [report,setReport]=useState<any>(null),[error,setError]=useState('');
 useEffect(()=>{
  let active=true,busy=false;const controller=new AbortController();
  async function refresh(){
   if(busy||document.hidden)return;busy=true;
   try{const response=await fetch('/finance/payroll/api/report',{cache:'no-store',signal:controller.signal});if(!response.ok)throw Error('Saldo terbaru belum dapat dimuat.');const data=await response.json();if(!Array.isArray(data.staff))throw Error('Saldo terbaru belum lengkap.');if(active){setReport(data);setError('');window.dispatchEvent(new CustomEvent('yg-finance-report',{detail:data}));}}
   catch(e){if(active&&!controller.signal.aborted)setError(e instanceof Error?e.message:'Saldo terbaru belum dapat dimuat.');}finally{busy=false;}
  }
  refresh();const timer=setInterval(refresh,30000);window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);
  return()=>{active=false;controller.abort();clearInterval(timer);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};
 },[]);
 return null;
}

type Control={refundPending?:number;valid:boolean;difference:number|null;advances:{key:string;label:string;amount:number}[];review:string[]};
export function DirectorStatus({status,pending,general}:{status:Control;pending:number;general:number}){
 const rupiah=(n:number)=>'Rp'+n.toLocaleString('id-ID',{maximumFractionDigits:2});
 const ready=status.valid&&status.difference!==null;
 const warning=!ready||status.difference!==0||pending!==0||general<0||status.review.length>0;
 return <section className="yg-director" aria-label="Prioritas keuangan" data-current={ready?'yes':'no'}>
  <style>{`
   .archive-workspace:has(.yg-director){padding-block:12px!important;gap:10px!important}
   .archive-workspace:has(.yg-director)>.archive-header{min-height:0!important;margin:0!important;padding-block:4px!important}
   .archive-workspace:has(.yg-director)>.archive-header h1{font-size:21px!important;margin:0!important}
   .team-closing:has(.yg-director){gap:8px!important;row-gap:8px!important;padding-block:4px!important;margin:0!important}
   .team-closing:has(.yg-director)>*{margin-block:0!important}
   .team-closing:has(.yg-director) .closing-overview-heading{min-height:0!important;padding:0!important}
   .team-closing:has(.yg-director) .closing-overview-heading h2{margin:0!important;font-size:19px!important}
   .team-closing:has(.yg-director) .closing-eyebrow{display:none}
   .team-closing:has(.yg-director)>h3{font-size:15px!important;line-height:1.2!important}
   .team-closing:has(.yg-director) .closing-audit-link{min-height:0!important;padding:8px 12px!important}
   .team-closing:has(.yg-director) .closing-cash-grid{gap:8px!important}
   .team-closing:has(.yg-director) .closing-cash-card{height:auto!important;min-height:0!important;padding:11px 12px!important;gap:4px!important;justify-content:start!important}
   .team-closing:has(.yg-director) .closing-cash-card strong{font-size:clamp(16px,1.42vw,21px)!important;line-height:1.25!important;overflow-wrap:anywhere}
   .team-closing:has(.yg-director) .closing-cash-card small{font-size:12px!important;line-height:1.3!important}
   .team-closing:has(.yg-director) .closing-total-saving{min-height:0!important;padding:8px 12px!important;flex-wrap:wrap}
   .team-closing:has(.yg-director) .closing-total-saving strong{font-size:17px!important}
   .team-closing:has(.yg-director) .closing-calculation summary{padding-block:6px!important}
   .yg-director{display:flex;align-items:center;flex-wrap:wrap;gap:6px 14px;font:500 13px/1.45 system-ui;color:#193f35}
   .yg-director a{color:inherit;text-decoration:underline;text-underline-offset:3px}
   .yg-director .yg-delta{background:#e5f4ea;color:#14543d;padding:6px 10px;border-radius:6px;font-weight:700}
   .yg-director .yg-danger{background:#ffefde;color:#802a12;padding:6px 10px;border-radius:6px;font-weight:700}
   .team-closing:has(.yg-director[data-current=no])>:is(.closing-cash-grid,.closing-total-saving,.closing-calculation,h3,.yg-summary-details){display:none!important}
   @media(max-width:960px){
    .team-closing:has(.yg-director) .closing-cash-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important}
    .yg-bank-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important}
    .yg-bank-grid>a:first-child{grid-column:1/-1}
   }
   @media(max-width:560px){
    .yg-bank-grid a,.team-closing:has(.yg-director) .closing-cash-card{padding:9px!important;font-size:12px!important}
    .yg-bank-grid strong,.team-closing:has(.yg-director) .closing-cash-card strong{font-size:clamp(12px,3.6vw,16px)!important;white-space:normal!important;overflow-wrap:anywhere}
    .yg-bank-grid small{font-size:11px;line-height:1.3}
    .yg-director{gap:5px 10px;font-size:12px}
   }
  `}</style>
  {ready&&!!status.refundPending&&<a className="yg-delta" href="/finance/journal/pekanbaru">Pengembalian UM menunggu pembukuan {rupiah(status.refundPending)}</a>}
  {(!ready||!status.refundPending||status.difference!==0)&&<a href="/finance/closing-2026#temuan-rekonsiliasi" className={warning?'yg-danger':'yg-delta'}>
    {ready?'Selisih bank dan alokasi '+rupiah(status.difference!):'Alokasi belum terverifikasi · Periksa rekonsiliasi'}
  </a>}
  {ready&&<>
   {general<0&&<a className="yg-danger" href="/finance/closing-2026#rincian-general">Saving umum minus</a>}
   {pending!==0&&<a className="yg-danger" href="/finance/closing-2026#rincian-staff">Alokasi staf tertunda {rupiah(pending)}</a>}
   {status.review.length>0&&<a className="yg-danger" href="/finance/#kas-proyek">Periksa klasifikasi {status.review.join(', ')}</a>}
   {status.advances.length>0&&<><b>Talangan proyek</b>{status.advances.map(p=><a key={p.key} href="/finance/closing-2026#rincian-talangan">{p.label} {rupiah(p.amount)}</a>)}</>}
  </>}
 </section>;
}
