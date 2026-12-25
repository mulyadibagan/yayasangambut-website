'use client';
import {useEffect,useState} from 'react';
import {usePathname} from 'next/navigation';

const money=(value:number)=>'Rp'+value.toLocaleString('id-ID');
type Entry={kind:"UM"|"KPB",id:string|number,number:string|number,name?:string,title?:string,amount:number};
type Stage={items:Entry[],UM:number,KPB:number,total:number,count:number};
type Report={review:Stage,director:Stage,ready:Stage,total:number,asOf:string,verify:number};
const stages=[['review','Menunggu pemeriksaan'],['director','Menunggu persetujuan Direktur'],['ready','Siap dicairkan']] as const;

export default function Disbursement(){
 const [open,setOpen]=useState<string|null>(null);
 const toggle=(key:string)=>setOpen(old=>old===key?null:key);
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
    if(!stages.every(([key])=>Number.isFinite(data[key]?.total)&&Array.isArray(data[key].items)))throw Error();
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
 if(report&&report.total===0&&report.verify===0&&stages.every(([k])=>report[k].items.length===0&&report[k].count===0&&report[k].total===0))
  return <div style={{fontSize:13,margin:'4px auto',width:'96%',maxWidth:1200,color:'#215648'}}>Tidak ada antrean pencairan UM dan KPB · <a href="/finance/advances">Lihat pengajuan</a></div>;
 return <section aria-label="Kebutuhan Pencairan Dana" className="yg-pay">
  <style>{`
   .yg-pay{margin:8px auto;width:96%;max-width:1200px;color:#173f35;font-size:13px;line-height:1.35}
   .yg-pay button,.yg-pay a{font:inherit;color:inherit;cursor:pointer;box-sizing:border-box;min-height:44px;border-radius:8px;padding:6px 10px;display:flex;align-items:center;justify-content:space-between;gap:6px;text-align:left}
   .yg-pay button{border:1px solid #dce6e1;background:white;width:100%;text-transform:none;letter-spacing:normal}
   .yg-pay button:first-child,.yg-pay button:last-child{background:#e6f6ed}
   .yg-pay button:hover,.yg-pay button[aria-expanded=true],.yg-pay a:hover{background:#d5efdf;border-color:#38785d}
   .yg-pay :focus-visible{outline:2px solid #136745;outline-offset:1px}
   .yg-pay strong{display:block;font-size:15px;white-space:nowrap}
   .yg-pay-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px}
   .yg-pay-list{border:1px solid #dce6e1;border-radius:8px;background:white;padding:6px 10px;margin-top:5px;overflow-wrap:anywhere}
   .yg-pay-list a{border-top:1px solid #e8efeb;text-decoration:none}
   .yg-pay-list a b{text-decoration:underline;text-underline-offset:2px}
   @media(max-width:860px){.yg-pay-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.yg-pay button{padding:5px 7px;font-size:12px}.yg-pay strong{font-size:14px}}
   @media(max-width:480px){.yg-pay-list a{align-items:flex-start;flex-direction:column}}
  `}</style>
  {!report?<span>{failed?'Data pencairan belum tersedia. Sistem akan mencoba lagi.':'Memeriksa pengajuan dan mutasi bank…'}</span>:<>
   <div className="yg-pay-grid">
    <button type="button" aria-expanded={open==='all'} onClick={()=>toggle('all')}><span>Total pencairan UM + KPB<strong>{money(report.total)}</strong></span><span aria-hidden="true">{open==='all'?'−':'+'}</span></button>
    {stages.map(([key,title])=><button type="button" key={key} aria-expanded={open===key} onClick={()=>toggle(key)}>
     <span>{title} ({report[key].count})<strong>{money(report[key].total)}</strong>
     {report.total>0&&<span className="yg-mini-bar" aria-hidden="true"><i style={{width:Math.min(100,Math.max(0,report[key].total/report.total*100))+'%'}}/></span>}</span><span aria-hidden="true">{open===key?'−':'+'}</span>
    </button>)}
   </div>
   {open&&<div className="yg-pay-list">
    {stages.filter(([key])=>open==='all'||open===key).map(([key,title])=>{
     const stage=report[key];
     return <div key={key}>
      <div style={{padding:'6px 0'}}><b>{title}</b> · UM {money(stage.UM)} · KPB {money(stage.KPB)}</div>
      {!stage.items.length&&<p>Tidak ada pengajuan pada tahap ini.</p>}
      {stage.items.map(item=><a key={item.kind+item.id} href={item.kind==='UM'?'/finance/advances?view=um&id='+encodeURIComponent(item.id):'/finance/advances/claims/'+encodeURIComponent(item.id)+'#rincian'}>
       <span><b>{item.kind} {item.number||'Lihat pengajuan'}</b> · {item.name} {item.title&&' · '+item.title}</span>
       <strong>{money(item.amount)} ↗</strong>
      </a>)}
     </div>;
    })}
    <small>Mutasi Mandiri hingga {report.asOf}</small>
   </div>}
   {!!report.verify&&<p role="alert">{report.verify} pengajuan di luar total perlu dicocokkan sebelum pembayaran.</p>}
  </>}
 </section>;
}
