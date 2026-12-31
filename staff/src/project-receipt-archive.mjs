import {createHash} from 'node:crypto';
import {driveAccess,google} from './agenda-drive.mjs';

// The evidence snapshot stays in the director's private Drive. Only the exact
// reviewed version can supply display data, even if the file is replaced.
const digest='8a983cacf1b3857a7c5c6ecef8ea662052bdfdf713c7293fe79054d2fa7c90eb';
const fileId='1Z3zzv0l_fFOxMcg49tAF_6CDj7HlJkLw';
const supported=new Set(['PENABULU','SPMCLS','SPM25','PPCF','ARC3','RESTO','MAEARTH']);
const cacheKey='finance-private/receipt-index/'+digest+'.json';
const verified=bytes=>createHash('sha256').update(bytes).digest('hex')===digest;
export async function recoverIndex(env,text){
 if(typeof text!=='string'||!verified(new TextEncoder().encode(text)))return false;
 const present=await env.MEDIA.get(cacheKey);
 if(present)return verified(new Uint8Array(await present.arrayBuffer()));
 const saved=await env.MEDIA.put(cacheKey,new TextEncoder().encode(text),{
  onlyIf:{etagDoesNotMatch:'*'},httpMetadata:{contentType:'application/json',cacheControl:'private, no-store'}
 });
 return !!saved;
}
let cache;
async function loadIndex(env){
 if(cache&&cache.db===env.DB&&cache.expires>Date.now())return cache.data;
 const snapshot=await env.MEDIA?.get(cacheKey).catch(()=>null);
 if(snapshot){
  const local=new Uint8Array(await snapshot.arrayBuffer());
  if(verified(local))return JSON.parse(new TextDecoder().decode(local));
 }
 const {access}=await driveAccess(env);
 const file=await google(access,'/drive/v3/files/'+fileId+'?fields=id,ownedByMe,trashed,shared,sha256Checksum');
 if(!file.ownedByMe||file.shared||file.trashed||(file.sha256Checksum&&file.sha256Checksum!==digest))throw Error('unavailable');
 const result=await fetch('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(file.id)+'?alt=media',{headers:{Authorization:'Bearer '+access},redirect:'error'});
 if(!result.ok)throw Error('missing');
 const bytes=new Uint8Array(await result.arrayBuffer());
 if(!verified(bytes))throw Error('changed');
 const data=JSON.parse(new TextDecoder().decode(bytes));
 cache={db:env.DB,data,expires:Date.now()+180000};
 return data;
}
const safe=url=>/^https:\/\/(?:drive|docs)\.google\.com\//.test(url);
const clean=s=>String(s||'').trim().toUpperCase();
// Page references apply only to the digest-pinned snapshot above. A page
// or worksheet sequence is not a vendor receipt number or a new posting.
function locate(project,code,name,row,links){
 let file=1,page=0,note='',warning='';
 if(project==='PENABULU'&&name==='02/YG_PPR/06/26'){
  if(code==='1.1.1'&&row>=76&&row<=80){page=4;note='Kuitansi 2'}
  if(code==='1.3.1'){
   if(row===101){page=4;note='Kuitansi 2'}
   if(row===103){page=7;note='Kuitansi 3 · Menunggu klarifikasi Finance';warning='PJUM, rincian Rp45.000 + Rp240.000 dan terbilang menunjukkan Rp285.000. Total rekap dan nota tertulis Rp265.000. Kolom jumlah pada rekap tertulis Rp3.250.000. Selisih Rp20.000 perlu dikonfirmasi.'}
   if(row>=105&&row<=115){page=9;note='Kuitansi 4'}
   if(row>=120&&row<=124){page=16;note='Kuitansi 8'}
  }
 }else if(project==='PENABULU'&&code==='II'){
  const sets=[[157,1,'06'],[162,2,'06'],[167,3,'06'],[63,1,'05'],[100,1,'03']];
  for(const [start,index,prefix] of sets)if(name.startsWith(prefix+'/')&&row>=start&&row<start+4){
   file=index;page=row-start+1;note='Bukti gaji';
  }
 }else if(project==='SPMCLS'&&code==='2.1.2'&&name==='Domain dan hosting'&&[60,61].includes(row)){
  page=1;note='Invoice 01226';
 }else if(project==='RESTO'&&code==='AK-T1'&&name==='Restorasi termin 1'){
  const sections=[[68,[2,1,3]],[73,[1,1,2,3,4,5,6,7]],[83,[1,2,3,3,3,4,4]],
   [92,[1,2,3,4,5,6,7,8,9]],[103,[1,2,3,4,5,6,7,8,10]],[114,[1,2,3]]];
  sections.forEach(([start,pages],i)=>{if(pages[row-start]){file=i+1;page=pages[row-start]}});
  note=({70:'0727',73:'0728',87:'0729',100:'0731',105:'11884',106:'11887',108:'11886',109:'11882',110:'11883',111:'0730',116:'0733'})[row];
  note=note?'Nota '+note:'';
 }else if(project==='RESTO'&&code==='AK'&&name==='Monitoring Imbo Putui'){
  if(row>=60&&row<=65)page=row-59;
  if(row>=67&&row<=70){file=2;page=row-66}
  note='Urutan PJUM '+(file===1?page:page+6);
  if(row===62||row===67)note+=' · Ainul Azizah (Utara)';
 }
 return page&&links[file-1]?{file,page,note,warning}:undefined;
}
export function matchArchive(rows,project,index){
 const used=new Set(),updates=new Map();
 for(const [key,code,label,amount,documents] of index){
  if(project!==key)continue;
  const candidates=rows.filter(r=>clean(r.code)===code).flatMap(r=>r.proofs||[]).filter(p=>
   p.amount===amount*100&&clean(p.label)===clean(label)&&!p.receipts?.length&&!p.archive&&!p.url?.includes('view=um'));
  if(candidates.length!==1)continue;
  const proof=candidates[0];
  if(updates.has(proof))return false;
  let total=0;
  const archive=[];
  for(const {name,url,links,items} of documents){
   if(!safe(url)||!links.every(safe)||!items.length)return false;
   const groups=new Map();
   for(const [row,date,description,value,no] of items){
    const id=url+'#'+row;
    if(used.has(id)||!Number.isSafeInteger(value)||value<=0||!description)return false;
    used.add(id);
    const group=groups.get(no)||{no,lines:[]};
    const ref=no?undefined:locate(key,code,name,row,links);
    group.lines.push({date,description,amount:value*100,...(ref?{ref}:{})});
    groups.set(no,group);
    total+=value;
   }
   archive.push({name,url,links,groups:[...groups.values()]});
  }
  if(total!==amount)return false;
  updates.set(proof,archive);
 }
 for(const [proof,archive] of updates)proof.archive=archive;
 return true;
}
export async function addArchive(env,summary,project){
 if(!supported.has(project))return;
 try{
  if(matchArchive(summary.rows,project,await loadIndex(env)))return;
 }catch{ /* Preserve all original report links when Drive is unavailable. */ }
 summary.archiveUnavailable=true;
 summary.warnings.push('Rincian arsip PJUM belum dapat dimuat. Buka laporan sumber atau coba lagi.');
}
