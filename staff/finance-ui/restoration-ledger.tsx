'use client';
import {useEffect,useState,createContext,useContext} from 'react';
import type {ReactNode} from 'react';
export const RestorationScope=createContext(false);
export function RestorationSlot({ledger,children}:{ledger:boolean;children:ReactNode}){
 const active=useContext(RestorationScope);
 if(ledger)return <RestorationLedger/>;
 return active?null:<>{children}</>;
}
type Row={label:string;amount:number;kind?:string};
type Data={owner:boolean;text?:string;revision?:string;record:null|{contract:number;docs:{label:string;url:string}[];rows:Row[]};receipts:Row[];transfers:Row[];project:{balance:number;opening:number};asOf:string};
const endpoint='/finance/bank/api';
const money=(n:number)=>'Rp'+n.toLocaleString('id-ID');
const sum=(rows:Row[])=>rows.reduce((s,r)=>s+r.amount,0);
function list(rows:Row[]){
 return rows.map((r,i)=><div className="ip-line" key={i}><span>{r.label}</span><b>{money(r.amount)}</b></div>);
}
export default function RestorationLedger(){
 const [data,setData]=useState<Data|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function refresh(){
  const res=await fetch(endpoint+'?view=restoration',{cache:'no-store'});
  if(!res.ok)throw Error('Gagal membaca register proyek.');
  setData(await res.json());
 }
 useEffect(()=>{refresh().catch(e=>setError(e.message))},[]);
 async function save(text:string){
  setBusy(true);setError('');
  try{
   const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'restoration',text,revision:data?.revision})});
   if(!r.ok){const j=await r.json();throw Error(j.error||j.message||'Gagal menyimpan data.');}
   await refresh();
  }catch(e){setError(String(e))}finally{setBusy(false)}
 }
 return <section className="ip-ledger" aria-label="Histori Imbo Putui">
 <style>{`
 .ip-ledger{margin:16px 0;border:1px solid #cee2d9;border-radius:16px;padding:clamp(12px,2vw,22px);background:white;color:#163d34;min-width:0}
 .ip-ledger h3{margin:4px 0 14px}.ip-ledger summary{cursor:pointer;font-weight:650;padding:12px 0}
 .ip-ledger details{border-top:1px solid #dfebe6}.ip-ledger a{display:block;padding:7px 0;color:#066850;overflow-wrap:anywhere}
 .ip-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,175px),1fr));gap:10px;margin:12px 0}
 .ip-grid div{background:#eff7f3;padding:12px;border-radius:10px;font-size:13px}.ip-grid strong{display:block;font-size:18px;margin-top:6px}
 .ip-line{display:flex;gap:6px 16px;flex-wrap:wrap;justify-content:space-between;padding:7px 0;font-size:14px}
 .ip-line span{overflow-wrap:anywhere;flex:1 1 190px}.ip-line b{margin-left:auto}
 .ip-ledger textarea{width:100%;box-sizing:border-box;font:14px monospace}.ip-ledger button{padding:10px 15px;border-radius:8px;background:#125a48;color:white}
 `}</style>
 <small>KAS PROYEK · 2025–2026</small><h3>Imbo Putui · Kontrak dan realisasi</h3>
 {error&&<p role="alert">{error}</p>}
 {!data&&!error&&<p>Memuat register…</p>}
 {data?.record&&<Report data={data}/>}
 {data&&!data.record&&<p>Histori kontrak belum diisi.</p>}
 {data?.owner&&<details key={data.revision}><summary>Perbarui kontrak dan arsip Imbo Putui</summary>
 <p>Baris pertama berisi nilai kontrak dalam rupiah. Baris berikutnya memakai format jenis | uraian | nominal atau tautan. Jenis yang tersedia adalah Masuk 2025, PJUM 2025, PJUM 2026 dan Dokumen. Penerimaan 2026 dan transfer dibaca dari bank.</p>
 <textarea rows={12} aria-label="Data kontrak Imbo Putui" defaultValue={data.text}/>
 <button type="button" disabled={busy} onClick={e=>save(e.currentTarget.parentElement!.querySelector('textarea')!.value)}>Simpan histori Imbo Putui</button></details>}
 </section>;
}
function Report({data:d}:{data:Data}){
 const {rows,docs,contract}=d.record!;
 const group=(kind:string)=>rows.filter(r=>r.kind===kind);
 const a=group('Masuk 2025'),b=group('PJUM 2025'),c=group('PJUM 2026');
 const incoming=sum(a)+sum(d.receipts),expense=sum(b)+sum(c),carry=sum(a)-sum(b),transfer=sum(d.transfers),rest=incoming-expense;
 const metrics:[string,number][]=[['Nilai kontrak',contract],['Dana diterima',incoming],['Pengeluaran PJUM',expense],[incoming>contract?'Lebih bayar':'Sisa tagihan',Math.abs(contract-incoming)],['Sebelum transfer',rest],['Ke Saving Umum',transfer],['Saldo proyek',d.project.balance]];
 return <>
 <div className="ip-grid">{metrics.map(([label,n])=><div key={label}>{label}<strong>{money(n)}</strong></div>)}</div>
 <p>Serapan {(expense*100/contract).toLocaleString('id-ID',{maximumFractionDigits:2})}% · Register per {d.asOf}. PKS Aliansi Kolibri melanjutkan sisa kontrak Kaleka.</p>
 {(rest-transfer!==d.project.balance||Number.isFinite(d.project.opening)&&carry!==d.project.opening)&&<p role="alert">Saldo dari histori berbeda dengan register. Periksa mutasi dan PJUM.</p>}
 {[[a,b],[d.receipts,c]].map(([ins,outs],i)=><details key={i}><summary>{2025+i} · Masuk {money(sum(ins))} · PJUM {money(sum(outs))}</summary>
 {i===1&&<p>Saldo awal dari 2025 {money(carry)}. Saldo ini sudah termasuk dalam perhitungan kumulatif.</p>}
 <b>Penerimaan donor</b>{list(ins)}<b>Pengeluaran berdasarkan PJUM</b>{list(outs)}
 {i===0?<p>Saldo akhir {money(carry)}</p>:<><b>Transfer internal di luar biaya kegiatan</b>{list(d.transfers)}</>}
 </details>)}
 <details><summary>Arsip kontrak dan bukti kegiatan · {docs.length} dokumen</summary>
 {docs.map(({url,label},i)=><a key={i} target="_blank" rel="noopener noreferrer" href={url}>{label} ↗</a>)}</details>
 </>;
}
