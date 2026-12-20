'use client';
import {createContext,useContext,useState,type ReactNode} from 'react';
import {useRegisterFeed} from './live-bank';
import {availableCash} from './available-cash.js';

type Part={bucket:string;amount:number};
type Entry={index:number;date:string;description:string;debit:number;credit:number;allocations:Part[];bankAllocations?:Part[]};
type Snapshot={entries:Entry[];transactionCount:number;bankClosing:number;asOf:string;staffAdvance:number;generalSaving:number;salaryReserve:number;pendingStaffCash:number;projectCash:number;projects:{balance:number}[]};
export const SavingContext=createContext<Snapshot|null>(null);
export function useSavingSnapshot(){
 return useRegisterFeed<Snapshot|null>('/finance/bank/api?view=saving-detail',null,true);
}
const fmt=new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',minimumFractionDigits:2});
const money=(v:number)=>fmt.format(v);
export function LiveSaving({children}:{children:ReactNode}){
 const data=useContext(SavingContext);
 const [search,setSearch]=useState('');
 const archive=<details><summary>Arsip perhitungan saat penerbitan · saldo historis</summary>{children}</details>;
 if(!data)return <><p role="status">Menunggu register Mandiri. <a href="/finance/bank">Buka lembar kas</a></p>{archive}</>;
 const cash=availableCash(data,data.projects);
 const rows=data.entries.map(e=>({...e,sen:(e.bankAllocations??e.allocations??[]).reduce((sum,a)=>a.bucket==='YG'?sum+Math.round(a.amount*100):sum,0)}))
 .filter(e=>e.sen&&String(e.description).toLowerCase().includes(search.trim().toLowerCase())).reverse();
 const incoming=rows.reduce((s,e)=>s+Math.max(0,e.sen),0);
 const outgoing=rows.reduce((s,e)=>s+Math.max(0,-e.sen),0);
 return <div style={{minWidth:0,overflowWrap:'anywhere'}}>
 <h2>Saving umum YG tersedia</h2><strong>{money(cash.generalAvailable)}</strong>
 <p>Per {data.asOf} · {data.transactionCount} mutasi Mandiri · <a href="/finance/journal?view=rekonsiliasi-bank&mutasi=semua">Periksa jurnal</a></p>
 <p>Saldo sebelum talangan proyek {money(data.generalSaving)} − talangan proyek {money(cash.projectAdvance)}. Talangan gaji sudah diperhitungkan.</p>
 {Math.round(cash.totalCash*100)!==Math.round(data.bankClosing*100)&&<p role="alert">Periksa selisih alokasi terhadap saldo Mandiri.</p>}
 <h3>Mutasi bank Saving Umum</h3>
 <p>Alokasi internal memengaruhi saldo tersedia secara terpisah. PJUM tidak menambah pengeluaran bank.</p>
 <label>Cari uraian <input type="search" style={{maxWidth:'100%'}} value={search} onChange={e=>setSearch(e.target.value)}/></label>
 <p>{rows.length} mutasi · Masuk {money(incoming/100)} · Keluar {money(outgoing/100)} · Neto {money((incoming-outgoing)/100)}</p>
 {rows.map(e=><div key={e.index} style={{display:'flex',flexWrap:'wrap',gap:8,padding:'10px 0',borderBottom:'1px solid #ccdcd5'}}>
 <div style={{flex:'1 1 230px'}}><a href={'/finance/journal?view=rekonsiliasi-bank&mutasi=semua#mutasi-'+data.asOf.slice(0,4)+':'+e.index}>{e.date}</a><br/>{e.description}</div>
 <strong>{e.sen>0?'Masuk':'Keluar'} {money(Math.abs(e.sen)/100)}</strong></div>)}
 {archive}</div>;
}
