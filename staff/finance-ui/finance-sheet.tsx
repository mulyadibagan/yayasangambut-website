'use client';
import {useEffect,useState} from 'react';
const columns=['Tanggal dan jam','Uraian','Referensi','Debit','Kredit','Saldo'];
const blank=()=>columns.map(()=>'');
export function EntryGrid({onChange,disabled}:{onChange:(s:string)=>void;disabled:boolean}){
 const [rows,setRows]=useState(()=>[blank(),blank(),blank()]);
 const [error,setError]=useState('');
 function commit(next:string[][]){
  setRows(next);
  const active=next.filter(r=>r.some(s=>s.trim()));
  const bad=active.findIndex(r=>!/^\d{1,4}[ /-]/.test(r[0].trim())||!r[1].trim()||!r[5].trim()||(!r[3].trim()&&!r[4].trim())||r.some(s=>/[|\t\r\n]/.test(s)));
  setError(bad<0?'':'Cek baris berisi data ke-'+(bad+1)+'. Isi tanggal dan jam, uraian, debit atau kredit, dan saldo.');
  onChange(bad<0?active.map(r=>r.join('\t')).join('\n'):'');
 }
 function paste(i:number,j:number,text:string){
  const cells=text.replace(/\r/g,'').replace(/\n+$/,'').split('\n').map(r=>r.split('\t'));
  if(j===0&&/^(date|tanggal)( dan jam)?$/i.test(cells[0][0].trim()))cells.shift();
  if(i+cells.length>250||cells.some(r=>j+r.length>6)){setError('Maksimal 250 baris dan 6 kolom. Data belum ditempel.');onChange('');return;}
  const next=rows.map(r=>r.slice());
  cells.forEach((r,n)=>{next[i+n]??=blank();r.forEach((v,k)=>next[i+n][j+k]=v);});
  commit(next);
 }
 return <fieldset className="yg-entry" disabled={disabled} style={{border:0,padding:0,minWidth:0}}>
 <p>Tempel enam kolom dari Excel mulai di sel pertama. Format tanggal <b>12 Dec 2026 18:37:46</b>. Gunakan Tab untuk berpindah sel.</p>
 <div style={{overflowX:'auto',maxHeight:420}}><table style={{borderCollapse:'collapse',width:'100%'}}><thead><tr><th>No.</th>{columns.map(c=><th key={c} style={{textAlign:'left',padding:8,background:'#e8f3ee'}}>{c}</th>)}<th/></tr></thead>
 <tbody>{rows.map((r,i)=><tr key={i}><td>{i+1}</td>{r.map((v,j)=><td key={j} data-field={columns[j]} style={{padding:0,border:'1px solid #d1e3db'}}><input aria-label={columns[j]+' baris '+(i+1)} style={{minWidth:j===0?190:j===1?225:125,width:'100%',boxSizing:'border-box',border:0,borderRadius:0,padding:9,textAlign:j>2?'right':'left'}} value={v} onChange={e=>{const next=rows.map(a=>a.slice());next[i][j]=e.target.value;commit(next);}} onPaste={e=>{const s=e.clipboardData.getData('text');if(/[\t\n]/.test(s)){e.preventDefault();paste(i,j,s);}}}/></td>)}<td><button type="button" aria-label={'Hapus baris draf '+(i+1)} onClick={()=>commit(rows.length>1?rows.filter((_,k)=>k!==i):[blank()])}>×</button></td></tr>)}</tbody></table></div>
 <button type="button" disabled={rows.length>=250} onClick={()=>commit([...rows,blank()])}>+ Baris</button>
 <p role="status">{error}</p></fieldset>;
}
type Total={month:string;key:string;debit:number;credit:number};
type Sheet={revision?:string;labels:Record<string,string>;totals:Total[];rows:{journal:{id?:string;source?:string;reason?:string;project?:string;accounts?:string[];evidence?:{number:string;url:string}[]};donationId?:string;date:string;stamp:string;index:number;description:string;reference:string;debit:number;credit:number;balance:number;parts:{key:string;amount:number}[]}[]};
const money=(n:number)=>(n/100).toLocaleString('id-ID',{minimumFractionDigits:2,maximumFractionDigits:2});
export function MonthlySheet(){
 const [data,setData]=useState<Sheet|null>(null);
 const [month,setMonth]=useState(''),[key,setKey]=useState(''),[error,setError]=useState(false);
 useEffect(()=>{
  const controller=new AbortController();
  fetch('/finance/bank/api?view=sheet',{cache:'no-store',signal:controller.signal}).then(async r=>{
   if(!r.ok)throw Error();const sheet:Sheet=await r.json();setData(sheet);setMonth(sheet.rows.at(-1)?.date.slice(0,7)||'');
  }).catch(()=>{if(!controller.signal.aborted)setError(true);});
  return ()=>controller.abort();
 },[]);
 if(!data)return <p role="status">{error?'Rekap belum dapat dimuat. Muat ulang halaman.':'Memuat rekap…'}</p>;
 const months=Array.from(new Set(data.totals.map(t=>t.month))).sort().reverse();
 const all=data.rows.filter(r=>r.date.startsWith(month));
 const list=data.totals.filter(t=>t.month===month);
 const label=(k:string)=>data.labels[k]||k;
 const lines=all.flatMap(r=>{
  const parts=r.parts.filter(p=>!key||p.key===key);
  if(!parts.length)return [];
  const sum=parts.reduce((n,p)=>n+p.amount,0);
  return [{...r,post:parts.map(p=>label(p.key)).join(', ')+(r.donationId?' · Cocok dengan mutasi':''),debit:key?Math.max(0,-sum):r.debit,credit:key?Math.max(0,sum):r.credit}];
 });
 const debit=lines.reduce((n,r)=>n+r.debit,0),credit=lines.reduce((n,r)=>n+r.credit,0);
 const head=['Tanggal','Uraian','Referensi','Pos dana','Debit','Kredit'];
 function exportRows(){
  const rows=[head,...lines.map(r=>[r.stamp,r.description,r.reference,r.post,r.debit,r.credit]),['','','','Total',debit,credit]];
  const csv=rows.map(row=>row.map(v=>{if(typeof v==='number')return (v/100).toFixed(2).replace('.',',');const s=String(v??'');return '"'+(/^\s*[=+@-]/.test(s)?"'":'')+s.replaceAll('"','""')+'"';}).join(';')).join('\r\n');
  const url=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download='Kas-YG-'+month+'-'+(key||'Mandiri')+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 return <section className="history-panel"><h2>Rekap mutasi bulanan</h2>
 <div style={{display:'flex',gap:12,flexWrap:'wrap'}}>
 <select aria-label="Bulan laporan" value={month} onChange={e=>{setMonth(e.target.value);setKey('');}}>{months.map(m=><option key={m}>{m}</option>)}</select>
 <select aria-label="Pos dana laporan" value={key} onChange={e=>setKey(e.target.value)}><option value="">Semua pos dana</option>{list.map(t=><option key={t.key} value={t.key}>{label(t.key)}</option>)}</select>
 <button type="button" disabled={!lines.length} onClick={exportRows}>Unduh CSV untuk Excel</button></div>
 <p>{lines.length} mutasi · Masuk Rp{money(credit)} · Keluar Rp{money(debit)} · Bersih Rp{money(credit-debit)}</p>
 {!key&&all.length>0&&<p>Saldo awal Rp{money(all[0].balance+all[0].debit-all[0].credit)} · Saldo akhir Rp{money(all[all.length-1].balance)}</p>}
 <p>Donasi yang sudah cocok mengikuti alokasi tersimpan. Pemindahan internal tidak menambah arus kas.</p>
 <div className="history-scroll"><table><thead><tr>{head.map(h=><th key={h}>{h}</th>)}<th>Jurnal</th></tr></thead><tbody>{lines.map(r=><tr key={r.index}><td>{r.stamp}</td><td>{r.description}</td><td>{r.reference}</td><td>{r.post}{r.donationId&&<div><a href={'/finance/donations/'+encodeURIComponent(r.donationId)+'/receipt'}>Unduh kuitansi</a></div>}</td><td>{money(r.debit)}</td><td>{money(r.credit)}</td><td><JournalCell row={r} revision={data.revision} onPosted={source=>setData(current=>current && ({...current,rows:current.rows.map(item=>item.index===r.index && item.date===r.date && item.journal?.id===r.journal.id ? {...item,journal:{...item.journal,source}} : item)}))}/></td></tr>)}</tbody></table></div></section>;
}

function JournalCell({row,revision,onPosted}:{onPosted:(source:string)=>void;row:Sheet['rows'][number];revision?:string}){
 const j=row.journal;
 const source=j?.source;
 const [account,setAccount]=useState('');
 const [stage,setStage]=useState((row.description||'').slice(0,220));
 const [proof,setProof]=useState('');
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 if(source)return <a href={'/finance/journal?view=jurnal&status=posted#'+encodeURIComponent(source)}>{source}</a>;
 if(!j?.id||!revision)return <a href={'/finance/journal?view=rekonsiliasi-bank&bulan='+row.date.slice(0,7)+'#mutasi-'+row.date.slice(0,4)+':'+row.index}>{j?.reason||'Periksa jurnal'}</a>;
 const debit=row.credit?'1102 · Bank':account,credit=row.credit?account:'1102 · Bank';
 const amount='Rp'+money(row.credit||row.debit);
 async function post(){
  if(busy||!window.confirm('Bukukan '+j.id+' sebesar '+amount+'?\nDebit '+debit+'\nKredit '+credit+'\n'+stage))return;
  setBusy(true);setError('');
  try{
   const r=await fetch('/finance/bank/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'journal',revision,id:j.id,stage,account,proof:proof.trim(),confirm:true})});
   const result=await r.json();
   if(!r.ok||!result.source)throw Error(result.error||'Periksa status jurnal sebelum mencoba lagi.');
   onPosted(result.source);
  }catch(e){setError(e instanceof Error?e.message:'Periksa status jurnal.');}finally{setBusy(false);}
 }
 return <details><summary style={{cursor:'pointer'}}>Siapkan jurnal</summary>
 <fieldset disabled={busy} style={{display:'grid',gap:9,minWidth:290,whiteSpace:'normal',textAlign:'left',border:0}}>
 <strong>{j.id} · {j.project} · {amount}</strong>
 <label>Uraian jurnal<textarea style={{width:'100%'}} value={stage} maxLength={220} onChange={e=>setStage(e.target.value)}/></label>
 <label>Akun {row.credit?'kredit':'debit'}<select style={{display:'block',width:'100%'}} value={account} onChange={e=>setAccount(e.target.value)}>
 <option value="">Pilih akun</option>{j.accounts?.map(a=><option key={a}>{a}</option>)}</select></label>
 {j.evidence?.map((e,i)=><a key={i} href={e.url} target="_blank" rel="noopener noreferrer">{e.number}</a>)}
 <label>Tautan bukti {j.evidence?.length?'tambahan':'(wajib)'}<input style={{width:'100%'}} type="url" placeholder="https://" value={proof} onChange={e=>setProof(e.target.value)}/></label>
 {account&&<div>Debit · {debit}<br/>Kredit · {credit}<br/>Nilai per sisi · {amount}</div>}
 <button type="button" disabled={!account||!stage.trim()||(!j.evidence?.length&&!proof.trim())||busy} onClick={()=>void post()}>{busy?'Menyimpan…':'Bukukan jurnal'}</button>
 {error&&<p role="alert">{error}</p>}
 </fieldset></details>;
}
