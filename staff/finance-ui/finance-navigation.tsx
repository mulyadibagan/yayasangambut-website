'use client';
import {useEffect} from 'react';
import Disbursement from './disbursement';

export default function FinanceStaffTools(){
 useEffect(()=>{
  const open=()=>{
   if(location.hash!=='#kas-proyek')return;
   const button=Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find(b=>/^(Arus Kas Proyek|Cashflow Project)$/i.test(b.innerText.trim()));
   if(button&&button.getAttribute('aria-pressed')!=='true'&&button.getAttribute('aria-selected')!=='true')button.click();
   requestAnimationFrame(()=>document.querySelector('.yg-cash-view')?.scrollIntoView({block:'start'}));
  };
  open();
  window.addEventListener('hashchange',open);
  return ()=>window.removeEventListener('hashchange',open);
 },[]);
 return <><nav className="yg-finance-tools" aria-label="Layanan Finance">
  <a className="yg-finance-portal" href="/">← Portal staf YG</a>
  <div onClick={e=>{if((e.target as Element).closest('a'))e.currentTarget.querySelectorAll('details').forEach(d=>d.open=false)}}>
   <a href="/finance/">Dashboard</a>
   <a href="/finance/#kas-proyek" onClick={()=>{if(location.hash==='#kas-proyek')location.hash=''}}>Kas Proyek</a>
   <details><summary>Transaksi</summary><section>
    <a href="/finance/advances">UM, PJUM dan KPB</a><a href="/finance/donations">Donasi</a>
    <a href="/finance/invoices">Invoice</a><a href="/finance/payroll">Pengajuan gaji</a>
    <a href="/finance/email-sync">Sinkronisasi email</a>
   </section></details>
   <details><summary>Bank &amp; Rekonsiliasi</summary><section>
    <a href="/finance/bank">Lembar Kas</a><a href="/finance/closing-2026">Rekonsiliasi</a>
    <a href="/finance/journal?view=rekonsiliasi-bank">Mutasi rekening</a>
   </section></details>
   <details><summary>Akuntansi</summary><section>
    <a href="/finance/journal">Jurnal</a><a href="/finance/journal?view=buku-besar">Buku besar</a>
   </section></details>
   <details><summary>Laporan</summary><section>
    <a href="/finance/project-income">Penerimaan proyek</a><a href="/finance/reports">Penerimaan &amp; pengeluaran</a>
   </section></details>
  </div>
  <style>{`
  .yg-finance-tools details{position:relative;min-width:0}
  .yg-finance-tools summary{cursor:pointer;padding:10px;white-space:normal}
  .yg-finance-tools details[open] section{position:absolute;right:0;z-index:100;background:#124638;color:white;display:grid;padding:8px;border-radius:10px;width:220px;box-shadow:0 6px 22px #102e3020}
  @media(max-width:960px){.yg-finance-tools details[open] section{position:static;width:auto}.yg-finance-tools details[open]{grid-column:1/-1}}
  @media print{.yg-finance-tools{display:none!important}}
  `}</style>
 </nav><Disbursement/></>;
}
