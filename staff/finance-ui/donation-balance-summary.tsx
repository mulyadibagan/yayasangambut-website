'use client';
import {useEffect,useState} from 'react';
type Snapshot={bankClosing:number;combinedBank?:number;asOf:string;transactionCount:number;pekanbaruDate?:string;pekanbaruBalance?:number;pekanbaruCount?:number;pekanbaruPending?:number};
export function BankBalances({bank}:{bank:Snapshot|null}){
 if(!bank)return <p role="status">Memuat saldo kedua rekening…</p>;
 const {bankClosing,combinedBank,pekanbaruBalance,pekanbaruDate}=bank;
 if(!pekanbaruDate||combinedBank==null||pekanbaruBalance==null||bank.pekanbaruCount==null||
    ![bankClosing,combinedBank,pekanbaruBalance].every(Number.isFinite)||
    Math.round(combinedBank*100)!==Math.round(bankClosing*100)+Math.round(pekanbaruBalance*100))
  return <p role="status">Saldo kedua rekening belum dapat dicocokkan. <a href="/finance/journal?view=rekonsiliasi-bank">Periksa register</a></p>;
 const pending=bank.pekanbaruPending??0;
 const money=new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',minimumFractionDigits:2,maximumFractionDigits:2});
 const date=(iso:string)=>/^\d{4}-\d{2}-\d{2}$/.test(iso)?new Date(iso+'T00:00:00Z').toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}):iso;
 return <section aria-label="Saldo rekening yayasan" style={{margin:'12px 0 18px'}}>
 <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,205px),1fr))',gap:10}}>
 {([
 ['Total dua rekening',combinedBank,'Periksa rekonsiliasi →','/finance/closing-2026#temuan-rekonsiliasi'],
 ['Mandiri Bintaro · 8440',bankClosing,'Mutasi terakhir '+date(bank.asOf)+' · '+bank.transactionCount+' mutasi →','/finance/journal?view=rekonsiliasi-bank&mutasi=semua'],
 ['Mandiri Pekanbaru Nangka · 9894',pekanbaruBalance,'Mutasi terakhir '+date(pekanbaruDate)+' · '+bank.pekanbaruCount+' mutasi →','/finance/journal/pekanbaru']
 ] as const).map(([label,amount,note,href],i)=><a key={label} href={href}  style={{display:'grid',gap:6,padding:13,borderRadius:10,background:i===0?'#104b40':'#edf6f3',color:i===0?'white':'#104b40',textDecoration:'none'}}>
 <span>{label}</span><strong style={{fontSize:'clamp(17px,2vw,22px)',overflowWrap:'anywhere'}}>{money.format(amount)}</strong><small>{note}</small></a>)}
 </div>
 {pending>0&&<p role="alert"><a href="/finance/journal/pekanbaru">{pending} mutasi Pekanbaru perlu ditautkan ke jurnal</a> · sudah termasuk saldo.</p>}
 <details style={{marginTop:8}}><summary>Rincian dan pelaporan</summary>
 <nav aria-label="Kontrol keuangan" style={{display:'flex',gap:16,flexWrap:'wrap',paddingBlock:10}}>
 <a href="/finance/#kas-proyek">Kas dan realisasi proyek</a><a href="/finance/reports">Penerimaan dan pengeluaran</a>
 <a href="/finance/journal?view=buku-besar">Buku besar</a></nav></details>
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

