'use client';
import {useEffect,useState} from 'react';
import {usePathname} from 'next/navigation';
type Balances={bintaro:number;pekanbaru:number;total:number;bintaroDate:string;pekanbaruDate:string;pending:number};
function BankBalances(){
 const [data,setData]=useState<Balances|null>(null);
 const [failed,setFailed]=useState(false);
 useEffect(()=>{
  const controller=new AbortController();
  let busy=false;
  async function refresh(){
   if(document.hidden||busy)return;
   busy=true;
   try{
    const res=await fetch('/finance/bank/api?view=bank-balances',{cache:'no-store',signal:controller.signal});
    if(!res.ok)throw Error();
    const next=await res.json();
    if(![next.bintaro,next.pekanbaru,next.total].every(Number.isFinite))throw Error();
    if(!controller.signal.aborted){setData(next);setFailed(false);}
   }catch{if(!controller.signal.aborted)setFailed(true);}
   finally{busy=false;}
  }
  refresh();const id=setInterval(refresh,60000);
  window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);
  return()=>{controller.abort();clearInterval(id);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};
 },[]);
 const money=new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',minimumFractionDigits:2,maximumFractionDigits:2});
 const date=(iso:string)=>/^\d{4}-\d{2}-\d{2}$/.test(iso)?new Date(iso+'T00:00:00Z').toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}):iso;
 return <section aria-label="Saldo rekening yayasan" style={{maxWidth:1200,margin:'16px auto',padding:'0 16px'}}>
 {failed?<p role="status">Saldo gabungan belum tersedia. <a href="/finance/journal?view=rekonsiliasi-bank">Periksa register bank</a></p>:!data?<p>Memuat saldo kedua rekening…</p>:<>
 <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,260px),1fr))',gap:10}}>
 {([
 ['Mandiri Bintaro · 8440',data.bintaro,'Per '+date(data.bintaroDate),'/finance/journal?view=rekonsiliasi-bank'],
 ['Mandiri Pekanbaru Nangka · 9894',data.pekanbaru,'Per '+date(data.pekanbaruDate),'/finance/journal/pekanbaru'],
 ['Total dua rekening',data.total,'Saldo terakhir masing-masing register','/finance/journal?view=rekonsiliasi-bank']
 ] as const).map(([label,amount,note,href],i)=><a key={label} href={href} style={{display:'grid',gap:6,padding:18,borderRadius:14,background:i===2?'#104b40':'#edf6f3',color:i===2?'white':'#104b40',textDecoration:'none'}}>
 <span>{label}</span><strong style={{fontSize:21}}>{money.format(amount)}</strong><small>{note}</small></a>)}
 </div>
 {data.pending>0&&<p>{data.pending} mutasi Pekanbaru sudah termasuk saldo register dan belum tertaut ke jurnal.</p>}
 </>}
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
 const path=usePathname();
 return path==='/'||path==='/finance'||path==='/finance/'?<BankBalances/>:null;
}
