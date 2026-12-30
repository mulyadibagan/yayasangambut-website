'use client';
import {useEffect,useState} from 'react';

type Notification={id:string,number:string,applicant:string,total:number,note:string,href:string,title?:string,actionLabel?:string};
export default function FinanceNotifications(){
 const [items,setItems]=useState<Notification[]>([]);
 const [tasks,setTasks]=useState<Notification[]|null>(null);
 const [director,setDirector]=useState(false);
 const [error,setError]=useState(false);
 useEffect(()=>{
  let active=true,loading=false;
  let approved:Set<string>|null=null;
  function current(list:Notification[]){
   return list.filter(item=>!approved||!item.id?.startsWith('payroll-')||!approved.has(item.id));
  }
  function sync(event:Event){
   approved=new Set<string>((event as CustomEvent<string[]>).detail);
   setItems(old=>old.filter(item=>!approved?.has(item.id)));
  }
  window.addEventListener('yg-payout-queue',sync);
  async function refresh(){
   if(loading||document.hidden)return;
   loading=true;
   try{
    const response=await fetch('/finance/api/tasks',{cache:'no-store'});
    if(!response.ok)throw Error();
    const data=await response.json();
    if(!Array.isArray(data.items))throw Error();
    if(active){setTasks(Array.isArray(data.tasks)?data.tasks:null);setItems(data.director?current(data.items):data.items);setDirector(data.director===true);setError(false);}
   }catch{if(active){setItems([]);setTasks(null);setError(true);}}
   finally{loading=false;}
  }
  refresh();
  const timer=setInterval(refresh,30000);
  document.addEventListener('visibilitychange',refresh);window.addEventListener('focus',refresh);
  return ()=>{active=false;window.removeEventListener('yg-payout-queue',sync);clearInterval(timer);document.removeEventListener('visibilitychange',refresh);window.removeEventListener('focus',refresh);};
 },[]);
 if(error)return <p role="status" className="yg-finance-notifications">Daftar tugas belum dapat dimuat. Sistem akan mencoba lagi otomatis.</p>;
 if(director)return items.length?<TaskList label="Tugas Direktur" items={items}/>:null;
 return <>
  {tasks&&<TaskList label="Tugas Finance" items={tasks}/>}
  {items.length>0&&<DonationList items={items}/>}
 </>;
}

function TaskList({label,items}:{label:string,items:Notification[]}){
 if(!items.length)return <section className="yg-finance-notifications" aria-label={label}><strong>{label} (0)</strong> · Tidak ada tugas tertunda.</section>;
  const rupiah=(value:number)=>'Rp '+Number(value).toLocaleString('id-ID');
  return <section aria-label={label} className="yg-finance-notifications"
   style={{margin:'5px auto',padding:'6px 12px',maxWidth:1200,fontSize:13,overflowWrap:'anywhere'}}>
   <details>
    <summary style={{cursor:'pointer',lineHeight:'28px'}}>
     <strong>{label} ({items.length})</strong> · {items[0].title?.split(' · ')[0]} · {rupiah(items[0].total)}
     {items.length>1?' · +'+(items.length-1)+' lainnya':''}
    </summary>
    <ul style={{maxHeight:'40vh',overflowY:'auto'}}>
     {items.map(item=><li key={item.id} style={{display:'flex',alignItems:'center',flexWrap:'wrap',gap:6,paddingBlock:6,margin:0}}>
      <div style={{flex:'1 1 240px',minWidth:0}}><strong>{item.title}</strong><br/>
       {item.applicant} · {rupiah(item.total)}{item.note?' · '+item.note:''}
      </div>
      <a style={{padding:'9px 6px'}} href={item.href}>{item.actionLabel}</a>
     </li>)}
    </ul>
   </details>
  </section>;
}

function DonationList({items}:{items:Notification[]}){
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
