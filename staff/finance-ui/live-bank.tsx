'use client';
import {EntryGrid,MonthlySheet} from './finance-sheet';
import {useEffect,useState} from 'react';
const endpoint='/finance/bank/api';
const rupiah=(value:number)=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',minimumFractionDigits:2,maximumFractionDigits:2}).format(value);
type Project={closeoutToYG?:number;key:string;name:string;balance:number;opening:number;incoming:number;outgoing:number};
type PenReceipt={date:string;amount:number;description:string;kind:string;label:string};
type Closing={canTransfer?:boolean;penabuluReceipts?:PenReceipt[];asOf:string;bankClosing:number;projectCash:number;transactionCount:number;salaryReserve:number;generalSaving:number;pendingStaffCash:number;staffAdvance:number;projects:Project[]};
type Line={key:string;postedAt:string;description:string;reference:string;debit:number;credit:number;balance:number;status:string;bucket?:string;um?:string;donation?:string};
type BankEntry={index:number;date:string;description?:string;reference:string;debit:number;credit:number;balance:number};
type Preview={rows:Line[];projects:{key:string;label:string}[];revision:string};
type History={rows:unknown[];coverage:unknown[];to:string};

export function useLiveBank(){
 const [closing,setClosing]=useState<Closing|null>(null);
 useEffect(()=>{
  const controller=new AbortController();
  fetch(endpoint,{cache:'no-store',signal:controller.signal}).then(async response=>{
   if(response.ok)setClosing((await response.json()).closing);
  }).catch(()=>{});
  return ()=>controller.abort();
 },[]);
 return closing;
}

export function useLiveBankHistory<T extends History>(baseline:T):T{
 const [history,setHistory]=useState(baseline);
 useEffect(()=>{
  const controller=new AbortController();
  fetch(endpoint+'?view=history',{cache:'no-store',signal:controller.signal}).then(async response=>{
   if(response.ok)setHistory(await response.json());
  }).catch(()=>{});
  return ()=>controller.abort();
 },[]);
 return history;
}

export default function BankImport(){
 const closing=useLiveBank();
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
  <h1>Lembar kas Mandiri</h1>
  {closing?.canTransfer&&<ProjectTransfer key={version}/>}
  {closing&&<p>Saldo register <strong>{rupiah(balance??closing.bankClosing)}</strong></p>}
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
