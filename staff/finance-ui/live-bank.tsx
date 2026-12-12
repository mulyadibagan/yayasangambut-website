'use client';
import {useEffect,useState} from 'react';
const endpoint='/finance/bank/api';
const rupiah=(value:number)=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR'}).format(value);
type Project={closeoutToYG?:number;key:string;name:string;balance:number;opening:number;incoming:number;outgoing:number};
type PenReceipt={date:string;amount:number;description:string;kind:string;label:string};
type Closing={penabuluReceipts?:PenReceipt[];asOf:string;bankClosing:number;projectCash:number;transactionCount:number;salaryReserve:number;generalSaving:number;pendingStaffCash:number;staffAdvance:number;projects:Project[]};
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
 },[balance]);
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
    setBalance(data.balance);setPreview(null);setText('');
    setMessage(data.saved+' mutasi tersimpan. Saldo Mandiri '+rupiah(data.balance)+'.');
   }
  }catch(error){setMessage(error instanceof Error?error.message:'Mutasi belum dapat diproses.');}
  finally{setBusy(false);}
 }
 return <main className="yg-history">
  <a className="history-back" href="/finance">← Ringkasan keuangan</a>
  <h1>Tempel mutasi Mandiri</h1>
  {closing&&<p>Saldo register <strong>{rupiah(balance??closing.bankClosing)}</strong></p>}
  <form onSubmit={event=>{event.preventDefault();void submit('preview');}}>
   <label htmlFor="mandiri-paste">Mutasi Mandiri</label>
   <textarea id="mandiri-paste" rows={8} value={text} onChange={event=>{setText(event.target.value);setPreview(null);setMessage('');}} placeholder="Tempel tabel berisi tanggal, uraian, referensi, debit, kredit, dan saldo." style={{display:'block',width:'100%'}} required disabled={busy}/>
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
