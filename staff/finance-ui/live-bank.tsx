'use client';
import UnifiedBank from './unified-bank';
import {EntryGrid,MonthlySheet} from './finance-sheet';
import {useEffect,useState} from 'react';
const endpoint='/finance/bank/api';
const rupiah=(value:number)=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',minimumFractionDigits:2,maximumFractionDigits:2}).format(value);
type Project={closeoutToYG?:number;key:string;name:string;balance:number;opening:number;incoming:number;outgoing:number};
type PenReceipt={date:string;amount:number;description:string;kind:string;label:string};
type Closing={allocationReady?:boolean;pekanbaruBalance?:number;pekanbaruCount?:number;pekanbaruPending?:number;combinedBank?:number;pekanbaruDate?:string;canTransfer?:boolean;penabuluReceipts?:PenReceipt[];asOf:string;bankClosing:number;projectCash:number;transactionCount:number;salaryReserve:number;generalSaving:number;pendingStaffCash:number;staffAdvance:number;projects:Project[]};
type Line={key:string;postedAt:string;description:string;reference:string;debit:number;credit:number;balance:number;status:string;bucket?:string;um?:string;donation?:string};
type BankEntry={index:number;date:string;description?:string;reference:string;debit:number;credit:number;balance:number};
type Preview={rows:Line[];projects:{key:string;label:string}[];revision:string};
type History={rows:unknown[];coverage:unknown[];to:string};

// Per browser tab, share only concurrent reads. Never cache completed data.
const bankReads=new Map<string,Promise<any>>();
function readBankFeed(url:string):Promise<any>{
 const pending=bankReads.get(url);
 if(pending)return pending;
 const signal=AbortSignal.timeout(30000);
 const read=fetch(url,{cache:'no-store',signal}).then(response=>{
  if(!response.ok)throw Error('Bank feed unavailable');
  return response.json();
 }).finally(()=>bankReads.delete(url));
 bankReads.set(url,read);
 return read;
}

export function useRegisterFeed<T>(url:string,initial:T,closingOnly=false):T{
 const [value,setValue]=useState(initial);
 useEffect(()=>{
  const controller=new AbortController();
  let busy=false;
  async function refresh(){
   if(document.hidden||busy)return;
   busy=true;
   try{
    {
     const payload=await readBankFeed(url);
     if(!controller.signal.aborted)setValue(closingOnly?payload.closing:payload);
    }
   }catch{if(closingOnly&&!controller.signal.aborted)setValue(initial);}
   finally{busy=false;}
  }
  refresh();
  const timer=window.setInterval(refresh,60000);
  window.addEventListener('focus',refresh);
  document.addEventListener('visibilitychange',refresh);
  return ()=>{controller.abort();window.clearInterval(timer);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};
 },[url,closingOnly]);
 return value;
}

export function useLiveBank(){
 return useRegisterFeed<Closing|null>(endpoint,null,true);
}

export function useLiveBankHistory<T extends History>(baseline:T):T{
 return useRegisterFeed<T>(endpoint+'?view=history',baseline);
}

export default function BankImport(){
 const closing=useLiveBank();
 const [toolsOpen,showTools]=useState(false);
 useEffect(()=>{
  const reveal=()=>{
   const id=window.location.hash.slice(1);
   if(!id||id==='bukti')return;
   showTools(true);
   requestAnimationFrame(()=>document.getElementById(id)?.scrollIntoView());
  };
  reveal();window.addEventListener('hashchange',reveal);
  return ()=>window.removeEventListener('hashchange',reveal);
 },[]);
 const [grid,setGrid]=useState(true);
 const [version,setVersion]=useState(0);
 const [text,setText]=useState('');
 const [preview,setPreview]=useState<Preview|null>(null);
 const [choices,setChoices]=useState<Record<string,string>>({});
 const [message,setMessage]=useState('');
 const [busy,setBusy]=useState(false);
 const [balance,setBalance]=useState<number|null>(null);
 const [register,setRegister]=useState<BankEntry[]>([]);
 useEffect(()=>{
  const controller=new AbortController();
  fetch(endpoint+'?view=register',{cache:'no-store',signal:controller.signal}).then(async response=>{
   if(response.ok)setRegister((await response.json()).rows);
  }).catch(()=>{});
  return ()=>controller.abort();
 },[version]);
 const newRows=preview?.rows.filter(row=>row.status==='new')||[];
 async function submit(action:'preview'|'save'){
  if(action==='save'&&!window.confirm('Simpan hanya mutasi Mandiri Bintaro •8440? Untuk Pekanbaru •9894 gunakan menu Impor Pekanbaru.'))return;
  setBusy(true);setMessage('');
  try{
   const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,text,revision:preview?.revision,choices})});
   const data=await response.json();
   if(!response.ok)throw Error(data.error||'Mutasi belum dapat diproses.');
   if(action==='preview'){
    setPreview(data);
    setChoices(Object.fromEntries(data.rows.filter((row:Line)=>row.bucket).map((row:Line)=>[row.key,row.bucket])));
   }else{
    setVersion(v=>v+1);setBalance(data.balance);setPreview(null);setText('');
    setMessage(data.saved+' mutasi tersimpan. Saldo Mandiri '+rupiah(data.balance)+'.');
   }
  }catch(error){setMessage(error instanceof Error?error.message:'Mutasi belum dapat diproses.');}
  finally{setBusy(false);}
 }
 return <main className="yg-history">
  <a className="history-back" href="/finance">← Ringkasan keuangan</a>
  <UnifiedBank key={"register-"+version}/>
  <details open={toolsOpen} onToggle={e=>{if(e.target===e.currentTarget)showTools(e.currentTarget.open)}}><summary>Impor Bintaro, lembar kas dan kontrol keuangan</summary>
  <FinanceControl key={version}/>
  {closing?.canTransfer&&<><SpmManagement key={'spm-'+version}/><SpmSavingReassignment key={'spm-reassignment-'+version}/><ProjectTransfer key={version}/></>}
  <h2 id="import-btr">Impor & lembar bulanan Bintaro •8440</h2>{closing&&<p>Saldo Bintaro <strong>{rupiah(balance??closing.bankClosing)}</strong></p>}
  <form onSubmit={event=>{event.preventDefault();void submit('preview');}}>
   <button type="button" disabled={busy} onClick={()=>{if((grid||text)&&!window.confirm('Ganti cara input dan kosongkan draf?'))return;setGrid(!grid);setPreview(null);setText('');setMessage('');}}>{grid?'Tempel mutasi sebagai teks':'Gunakan tabel'}</button>
   {grid?<EntryGrid key={version} disabled={busy} onChange={v=>{setText(v);setPreview(null);setMessage('');}}/>:<>
   <label htmlFor="mandiri-paste">Mutasi Mandiri</label>
   <textarea id="mandiri-paste" rows={8} value={text} onChange={event=>{setText(event.target.value);setPreview(null);setMessage('');}} placeholder="Tempel tabel berisi tanggal, uraian, referensi, debit, kredit, dan saldo." style={{display:'block',width:'100%'}} required disabled={busy}/></>}
   <button type="submit" disabled={!text.trim()||busy}>Periksa mutasi</button>
  </form>
  <p role="status">{message}</p>
  {preview&&<section aria-label="Pratinjau mutasi">
   <p>{newRows.length} baru · {preview.rows.length-newRows.length} sudah tercatat</p>
   <div className="history-scroll"><table>
   <thead><tr><th>Tanggal</th><th>Uraian</th><th>Debit</th><th>Kredit</th><th>Saldo bank</th><th>Pos dana</th></tr></thead>
   <tbody>{preview.rows.map((row,index)=><tr key={row.key+':'+index}><td>{row.postedAt}</td><td>{row.description}{row.um&&<div>UM {row.um}</div>}{row.donation&&<div>Donasi cocok dengan referensi</div>}</td><td>{rupiah(row.debit)}</td><td>{rupiah(row.credit)}</td><td>{rupiah(row.balance)}</td>
   <td>{row.status==='duplicate'?'Sudah tercatat':<select aria-label={'Pos dana transaksi '+(index+1)} value={choices[row.key]||''} disabled={busy||row.bucket!=='APRIL'&&!!row.bucket&&!!(row.um||row.donation)} onChange={e=>setChoices({...choices,[row.key]:e.target.value})}><option value="">Pilih pos dana</option>{preview.projects.filter(project=>!row.debit||project.key!=='STAFF_PENDING').map(project=><option key={project.key} value={project.key}>{project.label}</option>)}</select>}</td></tr>)}</tbody>
   </table></div>
   <button type="button" onClick={()=>void submit('save')} disabled={busy||!newRows.length||newRows.some(row=>!choices[row.key])}>Simpan mutasi baru</button>
  </section>}
  <MonthlySheet key={version}/>
  {register.length>0&&<details>
   <summary>30 mutasi terakhir</summary>
   <div className="history-scroll"><table>
    <thead><tr><th>Tanggal</th><th>Uraian</th><th>Debit</th><th>Kredit</th><th>Saldo bank</th></tr></thead>
    <tbody>{register.map(entry=><tr key={entry.index}><td>{entry.date}</td><td>{entry.description||entry.reference}</td><td>{rupiah(entry.debit)}</td><td>{rupiah(entry.credit)}</td><td>{rupiah(entry.balance)}</td></tr>)}</tbody>
   </table></div>
  </details>}
  </details>
 </main>;
}

export function RestorationBankBalance(){
 const closing=useLiveBank();
 const project=closing?.projects.find(row=>row.key==='RESTO');
 if(!project||!Number.isFinite(project.balance))return null;
 return <aside style={{padding:'12px 16px',background:'#eff8f3',borderRadius:10}}>
  Saldo proyek Imbo Putui · {closing?.asOf} <strong>{rupiah(project.balance)}</strong>
  {project.closeoutToYG ? <div>Donasi saldo akhir ke saving umum YG pada 12 Desember 2026 · {rupiah(project.closeoutToYG)}</div> : null}
 </aside>;
}

export function PenabuluReceipts(){
 const closing=useLiveBank();
 const rows=closing?.penabuluReceipts;
 if(!rows?.length)return null;
 const total=(list:PenReceipt[])=>rupiah(list.reduce((sum,r)=>sum+r.amount,0));
 return <section style={{margin:'16px 0',padding:16,border:'1px solid #d1e3db',borderRadius:14,background:'#fff'}}>
  <h3 style={{margin:0}}>Rincian dana masuk Penabulu</h3>
  <p>{rows.length} mutasi kredit · <strong>{total(rows)}</strong></p>
  {['Hibah','Pengembalian UM','Kredit lain'].map(kind=>{
   const group=rows.filter(r=>r.kind===kind);
   if(!group.length)return null;
   return <div key={kind} style={{marginTop:16}}>
    <strong>{kind==='Hibah'?'Pencairan hibah':kind} · {group.length} kali · {total(group)}</strong>
    {group.map((r,i)=><div key={i} style={{display:'flex',gap:8,flexWrap:'wrap',justifyContent:'space-between',padding:'10px 0',borderBottom:'1px solid #e3ece7'}}>
     <div style={{flex:'1 1 230px'}}>{r.label} · {r.date}<br/><small style={{overflowWrap:'anywhere'}}>{r.description}</small></div>
     <b>{rupiah(r.amount)}</b>
    </div>)}
   </div>;
  })}
 </section>;
}

type ReassignmentData={revision:string;plan:{from:string;to:string;reserve:number;thr:number;amount:number;correction:number};
 saved:{date:string;nextSpmManagementRecipient:string;correction?:{date:string;amount:number}}|null};
function SpmSavingReassignment(){
 const [data,setData]=useState<ReassignmentData|null>(null);
 const [message,setMessage]=useState('');
 const [confirmed,setConfirmed]=useState(false);
 const [busy,setBusy]=useState(false);
 async function load(){
  const res=await fetch(endpoint+'?view=spm-saving-reassignment',{cache:'no-store'});
  if(!res.ok)throw Error('Rincian pengalihan belum dapat dimuat.');
  setData(await res.json());
 }
 useEffect(()=>{load().catch(()=>setMessage('Rincian pengalihan belum dapat dimuat.'));},[]);
 async function save(){
  if(!data||data.saved?.correction||!confirmed||busy)return;
  setBusy(true);
  try{
   const res=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({action:data.saved?'spm-saving-reassignment-correction':'spm-saving-reassignment',revision:data.revision})});
   const result=await res.json();
   if(!res.ok||!result.saved)throw Error(result.error||'Pengalihan belum tersimpan.');
   setData(null);setMessage('Pengalihan tersimpan. Periksa saldo per staf di laporan gaji.');
   await load().catch(()=>{});
  }catch(error){setMessage(error instanceof Error?error.message:'Pengalihan belum tersimpan.');}
  finally{setBusy(false);setConfirmed(false);}
 }
 return <details style={{padding:16,border:'1px solid #c8ded5',borderRadius:12,margin:'16px 0'}}>
  <summary>Pengalihan saving gaji Riandra ke Riena</summary>
  {data&&<>
   <p>Cadangan Riandra sampai akhir Februari 2027 · {rupiah(data.plan.reserve+(data.saved?.correction?.amount??0))}, termasuk THR {rupiah(data.plan.thr)}.</p>
   <p>Pengalihan {data.plan.from} ke {data.plan.to} · {rupiah(data.plan.amount)}</p>
   <p>Porsi manajemen SPM-CLS Riandra pada klaim berikutnya diarahkan ke Riena setelah klaim diverifikasi.</p>
   {data.saved&&<p>Pengalihan tercatat · {data.saved.date}</p>}
   {data.saved?.correction?<p>Koreksi dari Riena ke Riandra tercatat · {rupiah(data.saved.correction.amount)} · {data.saved.correction.date}</p>:<fieldset disabled={busy} style={{display:'grid',gap:8,border:0,padding:0}}>
    {data.saved&&<p>Kembalikan {rupiah(data.plan.correction)} dari Riena ke Riandra untuk cadangan THR setelah gaji Desember.</p>}
    <label><input type="checkbox" checked={confirmed} onChange={event=>setConfirmed(event.target.checked)}/> Saya telah memeriksa cadangan gaji dan THR.</label>
    <button type="button" disabled={!confirmed} onClick={()=>void save()}>{data.saved?'Bukukan koreksi cadangan THR':'Bukukan pengalihan ke Riena'}</button>
   </fieldset>}
  </>}
  <p role="status">{message}</p>
 </details>;
}

type SpmData={revision:string;spmManagement:{allocation:{date:string}|null;repayment:{date:string}|null;
 items:{name:string;amount:number}[];total:number;projectBalance:number|null;generalSaving:number;
 advance:number;remaining:number;finalReceipt:{id:string;date:string}|null}};
function SpmManagement(){
 const [data,setData]=useState<SpmData|null>(null);
 const [message,setMessage]=useState('');
 const [busy,setBusy]=useState(false);
 const [confirmed,setConfirmed]=useState(false);
 async function refresh(){
  const res=await fetch(endpoint+'?view=closeouts',{cache:'no-store'});
  if(!res.ok)throw Error('Posisi dana belum dapat dimuat.');
  setData(await res.json());
 }
 useEffect(()=>{refresh().catch(()=>setMessage('Posisi dana belum dapat dimuat.'));},[]);
 const position=data?.spmManagement;
 const canAllocate=position&&!position.allocation&&position.projectBalance===position.total-position.advance&&position.generalSaving>=position.advance;
 const canRepay=position?.remaining&&position.finalReceipt;
 async function save(){
  if(!data||!confirmed||busy||(!canAllocate&&!canRepay))return;
  setBusy(true);setMessage('');
  try{
   const action=canAllocate?'spm-management-allocate':'spm-management-repay';
   const res=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({action,revision:data.revision})});
   const result=await res.json();
   if(!res.ok||!result.saved)throw Error(result.error||'Pencatatan belum berhasil.');
   setData(null);setMessage('Pencatatan tersimpan. Muat ulang halaman untuk memperbarui seluruh saldo.');
   await refresh().catch(()=>{});
  }catch(error){setMessage(error instanceof Error?error.message:'Pencatatan belum berhasil.');}
  finally{setBusy(false);setConfirmed(false);}
 }
 return <details style={{padding:16,border:'1px solid #c8ded5',borderRadius:12,margin:'16px 0'}}>
  <summary>Talangan antarpos dan saving gaji · SPM-CLS</summary>
  {position&&<>
   <p>Manajemen September–November 2026 · {rupiah(position.total)}</p>
   <ul>{position.items.map(item=><li key={item.name}>{item.name} · {rupiah(item.amount)}</li>)}</ul>
   {position.projectBalance!==null&&<p>Saldo proyek · {rupiah(position.projectBalance)}</p>}
   <p>{position.allocation?'Talangan Saving Umum tercatat':'Talangan Saving Umum yang diperlukan'} · {rupiah(position.advance)}</p>
   {position.allocation&&<p>{position.repayment?'Talangan dikembalikan '+position.repayment.date:'Talangan belum kembali · '+rupiah(position.remaining)}</p>}
   {position.remaining>0&&<p>{position.finalReceipt?'Termin akhir GEC terdeteksi · '+position.finalReceipt.date+' · '+position.finalReceipt.id:'Menunggu mutasi termin akhir GEC.'}</p>}
   {!position.allocation&&!canAllocate&&<p>Periksa saldo proyek dan Saving Umum sebelum membukukan.</p>}
   {(canAllocate||canRepay)&&<fieldset disabled={busy} style={{display:'grid',gap:8,border:0,padding:0}}>
    <label><input type="checkbox" checked={confirmed} onChange={event=>setConfirmed(event.target.checked)}/> Saya telah memeriksa saldo dan rincian.</label>
    <button type="button" disabled={!confirmed} onClick={()=>void save()}>{canAllocate?'Bukukan talangan dan alokasi saving gaji':'Bukukan pengembalian talangan'}</button>
   </fieldset>}
  </>}
  <p role="status">{message}</p>
 </details>;
}

type TransferData={revision:string;projects:Pick<Project,'key'|'name'|'balance'>[];moves:{from:string;date:string;value:number;reason:string}[]};
function ProjectTransfer(){
 const [data,setData]=useState<TransferData|null>(null);
 const [key,setKey]=useState('');
 const [reason,setReason]=useState('');
 const [msg,setMsg]=useState('');
 const [busy,setBusy]=useState(false);
 const [checked,setChecked]=useState(false);
 const project=data?.projects.find(p=>p.key===key&&p.balance>0);
 async function refresh(){
  const r=await fetch(endpoint+'?view=closeouts',{cache:'no-store'});
  if(!r.ok)throw Error('Saldo belum dapat dimuat.');
  setData(await r.json());
 }
 useEffect(()=>{refresh().catch(()=>setMsg('Gagal memuat saldo. Muat ulang halaman.'));},[]);
 async function save(){
  if(!data||!project||!checked||busy)return;
  setBusy(true);
  try{
   const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'closeout',key,reason,revision:data.revision,amount:project.balance})});
   const result=await r.json();
   if(!r.ok||!result.saved)throw Error(result.error||'Periksa riwayat sebelum mencoba kembali.');
   setMsg('Saldo '+project.name+' sebesar '+rupiah(project.balance)+' dipindahkan ke saving umum YG.');
   setKey('');setReason('');setData(null);
   await refresh().catch(()=>setMsg('Tersimpan. Muat ulang untuk melihat riwayat.'));
  }catch(e){setMsg(e instanceof Error?e.message:'Periksa riwayat pemindahan.');}
  finally{setBusy(false);setChecked(false);}
 }
 return <details style={{padding:16,border:'1px solid #c8ded5',borderRadius:12,margin:'16px 0'}}>
  <summary style={{cursor:'pointer',fontWeight:700}}>Tutup buku proyek · Pindahkan saldo ke saving umum</summary>
  <p>Gunakan untuk proyek yang sudah ditutup dan sisa dananya boleh dialihkan. Saldo Mandiri tetap.</p>
  <fieldset disabled={busy||!data} style={{display:'grid',gap:12,border:0,padding:0}}>
   <label>Proyek dengan saldo positif<br/><select style={{maxWidth:'100%'}} value={key} onChange={e=>{setKey(e.target.value);setChecked(false);setMsg('');}}>
    <option value="">Pilih proyek</option>
    {data?.projects.filter(p=>p.balance>0).map(p=><option key={p.key} value={p.key}>{p.name} · {rupiah(p.balance)}</option>)}
   </select></label>
   {project&&<>
    <strong>{project.name} → Saving umum YG · {rupiah(project.balance)}</strong>
    <span>Saldo proyek setelah pemindahan Rp0</span>
    <label>Dasar pemindahan<br/><input maxLength={180} value={reason} onChange={e=>{setReason(e.target.value);setChecked(false);}} placeholder="Keputusan penutupan proyek" style={{width:'100%'}}/></label>
    <label><input type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)}/> Saya menyetujui pemindahan seluruh sisa dana proyek ini.</label>
    <button type="button" disabled={!checked||!reason.trim()} onClick={()=>void save()}>Pindahkan ke saving umum</button>
   </>}
  </fieldset>
  <p role="status">{msg}</p>
  <h3>Riwayat pemindahan</h3>
  {data?.moves.slice().reverse().map((m,i)=><p key={i}>{m.date} · {data.projects.find(p=>p.key===m.from)?.name||m.from} · <strong>{rupiah(m.value)}</strong><br/>{m.reason}</p>)}
 </details>;
}

type Agreement={number:string;donor?:string;currency:string;amount:string;url:string;start?:string;end?:string;at?:string};
type ControlProject={key:string;name:string;balance:number;opening:number;incoming:number;outgoing:number;revision:string|null;contract:Agreement|null;
 flows:{date:string;amount:number;status:string;id:string;description:string}[];
 transfers:{date:string;value:number;from:string;to:string}[];
 archive:null|{prior:number;current:number;reports:{label:string;url:string}[]};
 um:null|{paid:number;approved:number;outstanding:number;pending:number;refund:number}};
type ControlReport={asOf:string;allocationDifference:number;projects:ControlProject[];warnings:{id:string;reason:string}[];bank:{cutoff:string;closing:number;bookBalance:number|null;difference:number|null;openingDifference:number|null;openNet:number;count:number;remaining:number;missingEvidence:number;unlinkedJournalCount:number;months:{month:string;count:number;incoming:number;outgoing:number}[]}};
const sen=(x:number|null|undefined)=>typeof x==='number'?rupiah(x/100):'Belum tersedia';
const bankView='/finance/journal?view=rekonsiliasi-bank';
export function FinanceControl(){
 const [report,setReport]=useState<ControlReport|null>(null),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 async function refresh(){
  const response=await fetch(endpoint+'?view=control',{cache:'no-store'});
  if(!response.ok)throw Error('Rekonsiliasi belum dapat dimuat. Periksa register dan hak akses.');
  setReport(await response.json());
 }
 async function submit(p:ControlProject,form:HTMLFormElement){
  setBusy(true);setMessage('');
  try{
   const contract:Record<string,string>={};new FormData(form).forEach((v,k)=>{contract[k]=String(v)});
   const res=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'contract',key:p.key,revision:p.revision,contract})});
   if(!res.ok){const error=await res.json();throw Error(error.message||error.error||'Kontrak tidak tersimpan.');}
   await refresh();setMessage('Kontrak tersimpan · '+p.name);
  }catch(e){setMessage(String(e))}finally{setBusy(false)}
 }
 const b=report?.bank;
 return <details id="control" className="yg-control" onToggle={e=>{if(e.target===e.currentTarget&&e.currentTarget.open){setMessage('');setReport(null);refresh().catch(e=>setMessage(String(e)))}}}>
 <summary>Rekonsiliasi Mandiri, kontrak dan kas per proyek</summary>
 <style>{`
 .yg-control{background:white;color:#183b32;padding:16px;margin:12px 0;border:1px solid #bbd7ce;border-radius:14px;overflow-wrap:anywhere}
 .yg-control summary{cursor:pointer;font-weight:650;padding:8px 0}
 .yg-control details{padding:9px 0;border-top:1px solid #dce7e3}
 .yg-control .yc-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(190px,100%),1fr));gap:10px;margin:10px 0}
 .yg-control .yc-grid div{background:#edf6f2;padding:12px;border-radius:9px;font-size:13px}
 .yg-control strong{display:block;font-size:16px;margin-top:5px}
 .yg-control .yc-pending{color:#914100}
 .yg-control .yc-line{display:flex;flex-wrap:wrap;gap:6px 16px;justify-content:space-between;border-top:1px solid #edf1ef;padding:9px 0;font-size:14px}
 .yg-control .yc-line span{flex:1 1 210px}
 .yg-control .yc-line b{margin-left:auto}
 .yg-control a{color:#006451;text-decoration:underline}
 .yg-control .yc-grid input{width:100%;box-sizing:border-box;min-width:0}
 `}</style>
 {message&&<p role="status">{message}</p>}
 {report&&b?<><p>Mandiri Bintaro •8440 · Per {b.cutoff} · {b.remaining} dari {b.count} mutasi perlu ditelusuri. {b.missingEvidence} di antaranya belum memiliki tautan bukti.</p>
 <div className="yc-grid"><div>Register Bintaro •8440<strong>{sen(b.closing)}</strong></div><div>Buku Besar · 1102<strong>{sen(b.bookBalance)}</strong></div>
 <div>Register dikurangi Buku Besar<strong className={b.difference===0?'':'yc-pending'}>{sen(b.difference)}</strong></div>
 <div>Selisih pembagian kas<strong>{Number.isFinite(report.allocationDifference)?rupiah(report.allocationDifference):'Periksa register'}</strong></div></div>
 <p>Selisih saldo awal {sen(b.openingDifference)} · Neto mutasi yang perlu ditelusuri {sen(b.openNet)}</p>
 <a href={bankView}>Cek seluruh mutasi</a> · <a href="/finance/journal?view=rekonsiliasi#ringkasan">Telusuri UM dan PJUM</a>
 <p>{b.unlinkedJournalCount} jurnal bank tanpa pasangan mutasi · {report.warnings.length} catatan integrasi</p>
 <details><summary>Catatan pencocokan dokumen</summary>{report.warnings.map((w,i)=><p key={i}>{w.id} · {w.reason}</p>)}</details>
 <details><summary>Mutasi yang perlu ditelusuri per bulan</summary>
 {b.months.map(m=><div key={m.month} className="yc-line"><a href={bankView+'&bulan='+m.month}>{m.month} · {m.count} mutasi</a><span>Masuk {sen(m.incoming)}</span><span>Keluar {sen(m.outgoing)}</span></div>)}</details>
 <h3>Kontrak dan arus kas proyek</h3>
 <p>Kas mengikuti mutasi tahun {report.asOf.slice(0,4)}. UM dan PJUM mengikuti seluruh dokumen terintegrasi lintas tahun. Dana masuk dapat mencakup pengembalian UM.</p>
 {report.projects.map(p=>{
 const c=p.contract,u=p.um,issues=new Set(p.flows.filter(f=>f.status!=='Cocok dengan jurnal').map(f=>f.id)).size;
 return <details key={p.key}><summary>{p.name} · {rupiah(p.balance)} · {issues} mutasi perlu ditelusuri</summary>
 {c?<p><a href={c.url} target="_blank" rel="noopener noreferrer">{c.number}</a> · {c.donor} {c.currency} {Number(c.amount).toLocaleString('id-ID',{maximumFractionDigits:2})} {c.start&&(' · '+c.start+' – '+c.end)}</p>:<p>Kontrak belum tertaut di register bersama.</p>}
 {p.revision&&<details key={p.revision}><summary>{c?'Perbarui':'Tautkan'} kontrak</summary>
 <form onSubmit={e=>{e.preventDefault();void submit(p,e.currentTarget)}}>
 <div className="yc-grid">{[['number','Nomor PKS','text'],['donor','Pemberi dana','text'],['currency','Mata uang (IDR, USD, dll.)','text'],['amount','Nilai tanpa pemisah ribuan','number'],['start','Mulai','date'],['end','Selesai','date'],['url','Tautan Drive','url']].map(([name,title,type])=><label key={name}>{title}<input name={name} type={type} step={type==='number'?'0.01':undefined} required defaultValue={c?.[name as keyof Agreement]??(name==='currency'?'IDR':'')}/></label>)}</div>
 <button type="submit" disabled={busy}>Simpan kontrak</button></form></details>}
 {p.key==='RESTO'&&<p>Kontrak dan dokumen dikelola di Arus Kas Proyek → Imbo Putui.</p>}
 <div className="yc-grid">{u&&<><div>UM cair<strong>{sen(u.paid)}</strong></div><div>PJUM disetujui<strong>{sen(u.approved)}</strong></div><div>PJUM diperiksa<strong>{sen(u.pending)}</strong></div><div>Pengembalian terverifikasi<strong>{sen(u.refund)}</strong></div><div>UM terbuka<strong>{sen(u.outstanding)}</strong></div></>}</div>
 {p.archive&&<><div className="yc-grid"><div>PJUM arsip 2025<strong>{rupiah(p.archive.prior)}</strong></div><div>PJUM arsip 2026<strong>{rupiah(p.archive.current)}</strong></div><div>Realisasi kumulatif<strong>{rupiah(p.archive.prior+p.archive.current)}</strong></div></div>
 {p.archive.reports.map(d=><p key={d.url}><a href={d.url} target="_blank" rel="noopener noreferrer">{d.label}</a></p>)}</>}
 {!u&&<p>UM belum terhubung ke register dokumen. Periksa arsip sebelum menyimpulkan saldo UM.</p>}
 {p.transfers.map((t,i)=><p key={i}>Transfer internal {t.date} · {t.from} → {t.to} · {rupiah(t.value)}</p>)}
 {p.flows.map((r,i)=><div className="yc-line" key={i}><span>{r.date} · {r.description}</span><a href={bankView+'&mutasi=semua&cari='+encodeURIComponent(r.id)}>{r.id} · {r.status}</a><b>{sen(r.amount)}</b></div>)}
 </details>})}</>:!message&&<p>Memuat register dan jurnal…</p>}
 </details>;
}
