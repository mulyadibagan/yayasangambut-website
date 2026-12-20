'use client';
import {useEffect,useState} from 'react';
import {usePathname} from 'next/navigation';

const money=(value:number)=>'Rp'+value.toLocaleString('id-ID');
type Stage={UM:number,KPB:number,total:number,count:number};
type Report={review:Stage,director:Stage,ready:Stage,total:number,asOf:string,verify:number};
const stages=[['review','Menunggu pemeriksaan'],['director','Menunggu persetujuan Direktur'],['ready','Siap dicairkan']] as const;

export default function Disbursement(){
 const path=usePathname();
 const [report,setReport]=useState<Report|null>(null);
 const [failed,setFailed]=useState(false);
 const home=['','/','/finance','/finance/'].includes(path||'');
 useEffect(()=>{
  if(!home)return;
  let busy=false;
  const controller=new AbortController();
  async function refresh(){
   if(document.hidden||busy)return;
   busy=true;
   try{
    const res=await fetch('/finance/bank/api?view=disbursement',{cache:'no-store',signal:controller.signal});
    if(!res.ok)throw Error();
    const data=await res.json();
    if(!stages.every(([key])=>Number.isFinite(data[key]?.total)))throw Error();
    if(!controller.signal.aborted){setReport(data);setFailed(false);}
   }catch{
    if(!controller.signal.aborted){setReport(null);setFailed(true);}
   }finally{busy=false;}
  }
  refresh();
  const timer=setInterval(refresh,30000);
  window.addEventListener('focus',refresh);
  document.addEventListener('visibilitychange',refresh);
  return ()=>{controller.abort();clearInterval(timer);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};
 },[home]);
 if(!home)return null;
 return <section aria-label="Kebutuhan Pencairan Dana" style={{margin:'16px auto',width:'94%',maxWidth:1200,background:'white',border:'1px solid #d4e3dc',borderRadius:16,padding:18,boxSizing:'border-box',color:'#153f34'}}>
  <div style={{display:'flex',justifyContent:'space-between',flexWrap:'wrap',gap:8,fontSize:19}}>
   <strong>Kebutuhan Pencairan Dana</strong>
   {report&&<strong>Total UM + KPB {money(report.total)}</strong>}
  </div>
  {!report?<p>{failed?'Data pencairan belum tersedia. Sistem akan mencoba lagi.':'Memeriksa pengajuan dan mutasi bank…'}</p>:<>
   <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,245px),1fr))',gap:10,margin:'14px 0'}}>
    {stages.map(([key,title])=>{
     const stage=report[key];
     return <div key={key} style={{padding:14,borderRadius:10,background:key==='ready'?'#dcf5e6':'#f3f6f5'}}>
      <span>{title} ({stage.count})</span>
      <strong style={{display:'block',fontSize:21,margin:'6px 0'}}>{money(stage.total)}</strong>
      <small>UM {money(stage.UM)} · KPB {money(stage.KPB)}</small>
     </div>;
    })}
   </div>
   {!!report.verify&&<p role="alert">{report.verify} pengajuan di luar total perlu dicocokkan sebelum pembayaran.</p>}
   <small>Mutasi Mandiri hingga {report.asOf} · <a href="/finance/advances">Lihat UM</a> · <a href="/finance/advances/claims">Lihat KPB</a></small>
  </>}
 </section>;
}
