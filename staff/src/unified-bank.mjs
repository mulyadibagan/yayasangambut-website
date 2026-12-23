import {restoreTime} from './statement-clock.mjs';
const cents=x=>Math.round(Number(x)*100);
const base=id=>id?.split(':').slice(0,2).join(':');
export function unifiedBank(history,statement,entries,journal){
 const year=history.coverage.at(-1).year;
 const groups=new Map(),links=new Map(journal.links);
 for(const item of history.rows){
  const key=base(item.id);
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(item);
 }
 const main=history.closing.entries.map((r,i)=>{
  const id=year+':'+(r.index??i),parts=groups.get(id);
  if(!parts?.length)throw Error('Alokasi tidak ditemukan '+id);
  return restoreTime({account:'BTR',id,date:parts[0].date,time:r.date.match(/\d\d:\d\d:\d\d/)?.[0]||'00:00:00',
   description:r.description,reference:r.reference,incoming:cents(r.credit),outgoing:cents(r.debit),balance:cents(r.balance),
   projects:parts.map(p=>p.project),allocations:parts.map(p=>[p.project,p.credit-p.debit]),
   status:links.get(id)||'Periksa jurnal',evidence:journal.evidenceCounts[id]});
 });
 const byId=new Map(main.map(r=>[r.id,r])),seen=new Set(),sources=new Set();
 const local=statement.map(r=>{
  if(seen.has(r.key)||r.source&&sources.has(r.source))throw Error('Mutasi atau tautan ganda');
  seen.add(r.key);if(r.source)sources.add(r.source);
  const incoming=cents(r.credit),outgoing=cents(r.debit);
  const matched=entries.filter(e=>r.source&&e.source===r.source&&e.posted===true&&String(incoming?e.debit:e.credit).startsWith("1102.02 ")&&e.date===r.date&&e.amount===incoming+outgoing&&
   (e.pkuKey===r.key||e.businessAccount&&e.donationId&&incoming&&String(e.reference).trim().toUpperCase()===String(r.reference).trim().toUpperCase()));
  const e=matched.length===1?matched[0]:null;
  const row={id:'PKU:'+r.key,account:'PKU',date:r.date,time:r.time,description:r.description,reference:r.reference,
   incoming,outgoing,balance:cents(r.balance),source:r.source,projects:e?[e.cashKey||e.project||'YG']:[],
   status:e?'Cocok dengan jurnal':'Periksa jurnal'};
  if(e?.internalTransfer){
   const b=byId.get(base(e.bankId));
   if(!b||b.pair||b.outgoing!==incoming||b.incoming!==outgoing||b.date!==r.date)throw Error('Pasangan transfer bermasalah');
   b.pair=row.id;row.pair=b.id;b.source=r.source;
   row.status=b.status;
  }
  return row;
 });
 for(const list of [main,local]){
  for(const [i,r] of list.entries()){
   if(![r.balance,r.incoming,r.outgoing].every(Number.isSafeInteger)||i&&list[i-1].balance+r.incoming-r.outgoing!==r.balance)
    throw Error('Saldo tidak berurutan '+r.id);
  }
 }
 if(byId.size!==main.length||main.at(-1)?.balance!==cents(history.closing.bankClosing))throw Error('Periksa saldo Bintaro');
 const business=entries.filter(e=>(e.businessAccount||e.pkuKey)&&e.posted);
 const book=business.reduce((n,e)=>n+(String(e.debit).startsWith('1102.02 ')?e.amount:-e.amount),0);
 return {year,rows:[...main,...local],checks:{
  BTR:journal.difference??null,PKU:local.length?local.at(-1).balance-book:null
 }};
}
