'use client';
import {useEffect,useState} from 'react';

type Notification={id:string,number:string,applicant:string,total:number,note:string,href:string,title?:string,actionLabel?:string};
export default function FinanceNotifications(){
 const [items,setItems]=useState<Notification[]>([]);
 const [director,setDirector]=useState(false);
 const [error,setError]=useState(false);
 useEffect(()=>{
  let active=true,loading=false;
  async function refresh(){
   if(loading||document.hidden)return;
   loading=true;
   try{
    const response=await fetch('/finance/api/tasks',{cache:'no-store'});
    if(!response.ok)throw Error();
    const data=await response.json();
    if(!Array.isArray(data.items))throw Error();
    if(active){setItems(data.items);setDirector(data.director===true);setError(false);}
   }catch{if(active){setItems([]);setError(true);}}
   finally{loading=false;}
  }
  refresh();
  const timer=setInterval(refresh,60000);
  document.addEventListener('visibilitychange',refresh);window.addEventListener('focus',refresh);
  return ()=>{active=false;clearInterval(timer);document.removeEventListener('visibilitychange',refresh);window.removeEventListener('focus',refresh);};
 },[]);
 if(error)return <p role="status" className="yg-finance-notifications">Daftar tugas belum dapat dimuat. Sistem akan mencoba lagi otomatis.</p>;
 if(director)return <section aria-label="Tugas Direktur" aria-live="polite" className="yg-finance-notifications" style={{overflowWrap:'anywhere'}}>
  <h2>Tugas Direktur ({items.length})</h2>
  {!items.length?<p>Tidak ada pengajuan yang perlu ditindaklanjuti.</p>:<ul>
   {items.map(item=><li key={item.id} style={{display:'flex',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:8,paddingBlock:10}}>
    <div style={{minWidth:0,flex:'1 1 260px'}}><strong>{item.title}</strong>
     <p>{item.applicant} · <b>Rp {Number(item.total).toLocaleString('id-ID')}</b></p>
     {item.note&&<small>Catatan Finance · {item.note}</small>}
    </div>
    <a style={{background:'#164637',color:'white',padding:'10px 14px',borderRadius:7,textDecoration:'none'}} href={item.href}>{item.actionLabel}</a>
   </li>)}
  </ul>}
 </section>;
 if(!items.length)return null;
 return <section className="yg-finance-notifications" aria-label="Notifikasi Finance" aria-live="polite">
  <details>
   <summary style={{cursor:'pointer',fontSize:14,lineHeight:1.45,overflowWrap:'anywhere'}}>
    <strong>Notifikasi Finance ({items.length})</strong> · {items[0].title||('PJUM '+items[0].number+' selesai diperiksa Finance')}{items.length>1?' · +'+(items.length-1)+' lainnya':''}
   </summary>
  <ul>{items.map(item=><li key={item.id}>
   <strong>{item.title||`PJUM ${item.number} selesai diperiksa Finance`}</strong>
   <p>{item.applicant} · {new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(item.total)}{item.note?' · '+item.note:''}</p>
   <a href={item.href}>{item.actionLabel||'Buka untuk persetujuan'}</a>
  </li>)}</ul>
  </details>
 </section>;
}
