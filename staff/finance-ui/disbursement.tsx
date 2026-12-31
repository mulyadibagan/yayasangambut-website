'use client';
import {useEffect,useState} from 'react';
import {usePathname} from 'next/navigation';

const money=(value:number)=> (value<0?'−':'')+'Rp'+Math.abs(value).toLocaleString('id-ID');
type Entry={kind:"UM"|"KPB"|"Gaji",id:string|number,number:string|number,name?:string,title?:string,amount:number};
type Stage={items:Entry[],UM:number,KPB:number,Gaji:number,total:number,count:number};
type Report={account117?:{year:string;ledger:number;register:number;difference:number}|null;pdInbox?:{accounts?:{source:string,target:string},mailSent?:boolean,accountIssue?:boolean,stage?:"director"|"transfer",id:string,number:string,amount:number}[],payrollReview?:{id:string,period:string,amount:number,bankCandidate:boolean}[],review:Stage,director:Stage,ready:Stage,total:number,balance:number|null,projected:number|null,pkuDate?:string,asOf:string,verify:number};
const stages=[['review','Menunggu pemeriksaan'],['director','Menunggu persetujuan Direktur'],['ready','Siap dicairkan']] as const;

const breakdown=(s:Stage)=>(['UM','KPB','Gaji'] as const).filter(k=>s[k]>0).map(k=>k+' '+money(s[k])).join(' · ');

export default function Disbursement(){
 const [open,setOpen]=useState<string|null>(null);
 const toggle=(key:string)=>setOpen(old=>old===key?null:key);
 const path=usePathname();
 const [report,setReport]=useState<Report|null>(null);
 const [failed,setFailed]=useState(false);
 useEffect(()=>{
  if(document.querySelector('script[src^="/finance-cards.js"]'))return;
  const script=document.createElement('script');
  script.src='/finance-cards.js?v=4';
  document.head.append(script);
 },[]);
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
    if(!controller.signal.aborted){setReport(data);setFailed(false);
     window.dispatchEvent(new CustomEvent('yg-payout-queue',{detail:data.ready.items.filter((i:Entry)=>i.kind==='Gaji').map((i:Entry)=>'payroll-'+i.id)}));}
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
  {report&&<aside aria-label="Temuan rekonsiliasi" style={{background:'#fff9ec',border:'1px solid #e8d6ac',borderRadius:12,padding:'12px 16px',marginBottom:12}}>
   <strong style={{fontSize:16}}>{report.account117?.difference?'2 temuan':'1 temuan'} untuk Bu Riena dan Mulyadi</strong>
   <div>Rekonsiliasi seluruh proyek · Di luar total pencairan dan proyeksi saldo</div>
   <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,310px),1fr))',gap:12,marginTop:10}}>
    <div style={{background:'white',padding:12,borderRadius:8}}>
     {report.account117?<>
      <strong>Akun 117 · {report.account117.difference?'Selisih '+money(report.account117.difference):'Cocok'}</strong>
      <p>Buku besar {report.account117.year} {money(report.account117.ledger)} dikurangi UM belum dilaporkan {money(report.account117.register)}.</p>
      <a href="/finance/journal?view=buku-besar&akun=117%20%C2%B7%20Uang%20muka%20kegiatan">Buku besar 117</a> · <a href={`/finance/um-pjum?year=${report.account117.year}&status=missing`}>Register UM</a>
      {report.account117.difference!==0&&<p>Periksa jurnal penyelesaian sebelum membukukan koreksi. <a href="/finance/journal?view=jurnal&proyek=AK_CORE_2025&status=all">Periksa jurnal Core Fund 2025 →</a></p>}
     </>:<strong>Akun 117 · Data rekonsiliasi belum tersedia</strong>}
    </div>
    <div style={{background:'white',padding:12,borderRadius:8}}>
     <strong>Penabulu · Selisih rekap {money(285000-265000)}</strong>
     <p>PJUM 02 · Kode 1.3.1 · Kuitansi 3. <b>Menunggu klarifikasi Finance</b>. PJUM, rincian Rp45.000 + Rp240.000 dan terbilang menunjukkan Rp285.000. Total rekap dan nota tertulis Rp265.000. Kolom jumlah pada rekap tertulis Rp3.250.000. Selisih Rp20.000 perlu dikonfirmasi.</p>
     <div style={{display:'flex',flexWrap:'wrap'}}>{[6,7].map(page=><a key={page} style={{textDecoration:'underline'}} href={'/finance/bank/api?view=receipt-page&file=1Z9_azSGfRLVoSpyz3RmsWp3ykqVOyrRC&page='+page} target="_blank" rel="noreferrer">{page===6?'Rekap hlm. 6':'Nota hlm. 7'} ↗</a>)}</div>
    </div>
   </div>
  </aside>}
  {report?.pdInbox?.map(pd=><aside key={pd.id} style={{padding:'12px',border:'1px solid #9abbb2',marginBottom:10}}>
   <strong>{pd.stage==='director'?'Tugas Direktur · Tanda tangani Form PD':pd.stage==='transfer'?'Menunggu transfer Bu Riena · Form PD':'Permintaan tanda tangan dari Direktur'} · {pd.number}</strong>
   <p>{pd.stage==='transfer'?'Kedua tanda tangan lengkap.':pd.stage==='director'?'Bu Riena sudah menandatangani. Mohon periksa dan tanda tangani.':'Bu Riena, mohon periksa dan tanda tangani.'} Pemindahbukuan {money(pd.amount)} dari Mandiri Bintaro ke Mandiri Pekanbaru. Mohon tunggu konfirmasi transfer sebelum pembukuan.</p>
   {pd.accounts&&<div style={{display:'flex',flexWrap:'wrap',gap:'8px 32px'}}>
    <span>Sumber · Mandiri Bintaro <b>{pd.accounts.source}</b></span>
    <span>Tujuan · Mandiri Pekanbaru Nangka <b>{pd.accounts.target}</b></span>
   </div>}
   {pd.mailSent&&<small>Email pemberitahuan terkirim ke {pd.stage==='director'?'Mulyadi':'Bu Riena'}.</small>}
   {pd.accountIssue&&<p role="alert">Periksa kembali rekening sebelum transfer.</p>}
   <a href={'/finance/bank/api?view=fpar&id='+encodeURIComponent(pd.id)} target="_blank" rel="noopener">{pd.stage==='transfer'?'Buka dan cetak Form PD':'Buka dan tanda tangani Form PD'} ↗</a>
  </aside>)}
  {!report?<span>{failed?'Data pencairan belum tersedia. Sistem akan mencoba lagi.':'Memeriksa pengajuan dan mutasi bank…'}</span>:<>
   {report.total>0&&<div className="yg-pay-grid">
    <button type="button" aria-expanded={open==='all'} onClick={()=>toggle('all')}><span>Total UM + KPB + Gaji<strong>{money(report.total)}</strong></span><span aria-hidden="true">{open==='all'?'−':'+'}</span></button>
    {stages.filter(([key])=>report[key].total>0).map(([key,title])=><button type="button" key={key} aria-expanded={open===key} onClick={()=>toggle(key)}>
     <span>{title} ({report[key].count})<strong>{money(report[key].total)}</strong>
     {report.total>0&&<span className="yg-mini-bar" aria-hidden="true"><i style={{width:Math.min(100,Math.max(0,report[key].total/report.total*100))+'%'}}/></span>}</span><span aria-hidden="true">{open===key?'−':'+'}</span>
    </button>)}
   </div>}
   {report.ready.total>0&&<div style={{display:'flex',flexWrap:'wrap',gap:'4px 18px',padding:'7px 10px',background:'#f4f8f6'}}>
    <span>Siap cair · {breakdown(report.ready)}</span>
    {report.balance!=null&&report.projected!=null?
     <b style={{color:report.projected<0?'#9a301d':'#164c3c'}}>Proyeksi setelah pencairan {money(report.projected)}</b>:
     <span>Proyeksi menunggu saldo kedua rekening.</span>}
   </div>}
   {report.total>0&&open&&<div className="yg-pay-list">
    {stages.filter(([key])=>report[key].total>0&&(open==='all'||open===key)).map(([key,title])=>{
     const stage=report[key];
     return <div key={key}>
      <div style={{padding:'6px 0'}}><b>{title}</b> · {breakdown(stage)}</div>
      {!stage.items.length&&<p>Tidak ada pengajuan pada tahap ini.</p>}
      {stage.items.map(item=><a key={item.kind+item.id} href={item.kind==='Gaji'?'/finance/payroll?id='+encodeURIComponent(item.id):item.kind==='UM'?'/finance/advances?view=um&id='+encodeURIComponent(item.id):'/finance/advances/claims/'+encodeURIComponent(item.id)+'#rincian'}>
       <span><b>{item.kind} {item.number||'Lihat pengajuan'}</b>{item.name&&' · '+item.name} {item.title&&' · '+item.title}</span>
       <strong>{money(item.amount)} ↗</strong>
      </a>)}
     </div>;
    })}

   </div>}

   {!!report.payrollReview?.length&&<details className="yg-pay-list">
    <summary style={{cursor:'pointer',color:'#795115'}}>Perlu verifikasi · {report.payrollReview.length} pengajuan gaji di luar total dan proyeksi</summary>
    {report.payrollReview.map(row=><a key={row.id} href={'/finance/payroll?id='+encodeURIComponent(row.id)}>
     <span>Gaji {row.period} · {row.bankCandidate?'Cocokkan dengan mutasi gaji':'Periode sebelumnya · cek bukti pembayaran'}</span>
     <strong>{money(row.amount)} ↗</strong></a>)}
   </details>}
   {!!report.verify&&<p role="alert">{report.verify} pengajuan di luar total perlu dicocokkan sebelum pembayaran.</p>}
  </>}
 </section>;
}

