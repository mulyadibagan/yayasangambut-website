'use client';
import {connectArchive} from './finance-routes.js';
import {sections,activeRoute} from './finance-menu.js';
import {useEffect,useState,cloneElement,type ReactElement} from 'react';
import Disbursement from './disbursement';

const archiveLinks:Record<string,ReactElement>={
 '/#ringkasan':<a href="/finance/#ringkasan">Dashboard</a>,
 '/#kas-proyek':<a href="/finance/#kas-proyek">Kas Proyek</a>,
 '/#gaji-tim':<a href="/finance/#gaji-tim">Gaji Tim</a>,
 '/#status-um':<a href="/finance/#status-um">Status UM dan PJUM</a>,
 '/#arsip-transaksi':<a href="/finance/#arsip-transaksi">Arsip transaksi</a>
};
export default function FinanceStaffTools(){
 const [current,setCurrent]=useState('');
 useEffect(()=>{
  setCurrent(activeRoute(location.pathname,location.search));
  let cleanup=connectArchive(document,window);
  const attach=()=>{if(!cleanup)cleanup=connectArchive(document,window);};
  window.addEventListener('load',attach);
  return ()=>{cleanup?.();window.removeEventListener('load',attach);};
 },[]);
 return <><nav className="yg-finance-tools yg-rail" aria-label="Layanan Finance">
  <a className="yg-finance-portal" href="/"><img src="/brand/yayasan-gambut-logo.png" width="34" height="34" alt=""/>YG Finance<small>Portal staf ↗</small></a>
  <input type="checkbox" id="yg-nav-toggle" aria-label="Semua menu" aria-controls="yg-nav-items"/>
  <label htmlFor="yg-nav-toggle">Menu</label>
  <div id="yg-nav-items" onClick={e=>{
   if((e.target as Element).closest('a')){
    const toggle=document.querySelector<HTMLInputElement>('#yg-nav-toggle');
    if(toggle)toggle.checked=false;
   }
  }}>
   {sections.map(([heading,items])=><section key={String(heading)}><h2>{String(heading)}</h2>
    {(items as string[][]).map(([route,label])=>archiveLinks[route]?cloneElement(archiveLinks[route],{key:route}):
      <a key={route} href={'/finance'+route} aria-current={current===route?'page':undefined}>{label}</a>)}
   </section>)}
  </div>
  <style>{`
  .archive-app .archive-sidebar:has(>nav[data-unified="true"]):not(:has(.archive-side-note :is(a,button,input,select))){display:none!important}
  .archive-app .archive-sidebar>nav[data-unified="true"]{display:none!important}
  .archive-app .archive-sidebar:has(>nav[data-unified="true"]):not(:has(.archive-side-note a))>.archive-brand{display:none!important}
  .archive-app .archive-sidebar:has(>nav[data-unified="true"]){min-height:0!important;height:auto!important;margin:0!important;padding:0!important}
  `}</style>
 </nav><Disbursement/></>;
}
