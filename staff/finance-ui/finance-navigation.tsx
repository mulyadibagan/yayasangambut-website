'use client';
import {connectArchive} from './finance-routes.js';
import {useEffect} from 'react';
import Disbursement from './disbursement';

export default function FinanceStaffTools(){
 useEffect(()=>{
  let cleanup=connectArchive(document,window);
  const attach=()=>{if(!cleanup)cleanup=connectArchive(document,window);};
  const close=(event:Event)=>{
   document.querySelectorAll<HTMLDetailsElement>('.yg-finance-tools details[open]').forEach(d=>{
    if(!d.contains(event.target as Node)||event.type==='keydown')d.open=false;
   });
  };
  const escape=(event:KeyboardEvent)=>{if(event.key==='Escape')close(event);};
  window.addEventListener('load',attach);
  document.addEventListener('click',close);
  document.addEventListener('keydown',escape);
  return ()=>{cleanup?.();window.removeEventListener('load',attach);document.removeEventListener('click',close);document.removeEventListener('keydown',escape);};
 },[]);
 return <><nav className="yg-finance-tools" aria-label="Layanan Finance">
  <a className="yg-finance-portal" href="/">← Portal staf YG</a>
  <div onClick={e=>{if((e.target as Element).closest('a'))e.currentTarget.querySelectorAll('details').forEach(d=>d.open=false)}}>
   <a href="/finance/#ringkasan">Dashboard</a>
   <a href="/finance/#kas-proyek">Kas Proyek</a>
   <details><summary>Transaksi</summary><section>
    <a href="/finance/advances">UM, PJUM dan KPB</a><a href="/finance/donations">Donasi</a>
    <a href="/finance/invoices">Invoice</a><a href="/finance/payroll">Pengajuan gaji</a>
    <a href="/finance/#status-um">Status UM dan PJUM</a><a href="/finance/#gaji-tim">Riwayat gaji tim</a>
    <a href="/finance/email-sync">Sinkronisasi email</a>
   </section></details>
   <details><summary>Bank &amp; Rekonsiliasi</summary><section>
    <a href="/finance/bank">Lembar Kas</a><a href="/finance/closing-2026">Rekonsiliasi</a>
    <a href="/finance/journal?view=rekonsiliasi-bank">Rekonsiliasi mutasi</a><a href="/finance/#riwayat-mutasi">Riwayat mutasi</a>
   </section></details>
   <details><summary>Akuntansi</summary><section>
    <a href="/finance/journal">Jurnal</a><a href="/finance/journal?view=buku-besar">Buku besar</a>
   </section></details>
   <details><summary>Laporan</summary><section>
    <a href="/finance/#arsip-transaksi">Arsip transaksi</a><a href="/finance/project-income">Penerimaan proyek</a><a href="/finance/reports">Penerimaan &amp; pengeluaran</a>
   </section></details>
  </div>
  <style>{`
  .archive-app .archive-sidebar>nav[data-unified="true"]{display:none!important}
  .archive-app .archive-sidebar:has(>nav[data-unified="true"]):not(:has(.archive-side-note a))>.archive-brand{display:none!important}
  .archive-app .archive-sidebar:has(>nav[data-unified="true"]){min-height:0!important;height:auto!important;margin:0!important;padding:0!important}
  .yg-finance-tools a[aria-current=page],.yg-finance-tools details:has(a[aria-current=page]) summary{background:#e1f3ea;color:#103e36;border-radius:8px}
  .yg-finance-tools details{position:relative;min-width:0}
  .yg-finance-tools summary{cursor:pointer;padding:10px;white-space:normal}
  .yg-finance-tools details[open] section{position:absolute;right:0;z-index:100;background:#124638;color:white;display:grid;padding:8px;border-radius:10px;width:220px;box-shadow:0 6px 22px #102e3020}
  @media(max-width:960px){.yg-finance-tools details[open] section{position:static;width:auto}.yg-finance-tools details[open]{grid-column:1/-1}}
  @media print{.yg-finance-tools{display:none!important}}
  `}</style>
 </nav><Disbursement/></>;
}
