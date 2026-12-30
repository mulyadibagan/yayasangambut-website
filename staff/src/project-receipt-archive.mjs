import {createHash} from 'node:crypto';
import {driveAccess,google} from './agenda-drive.mjs';

// The evidence snapshot stays in the director's private Drive. Only the exact
// reviewed version can supply display data, even if the file is replaced.
const digest='8a983cacf1b3857a7c5c6ecef8ea662052bdfdf713c7293fe79054d2fa7c90eb';
const name='YG-Finance-Index-PJUM-20261230-v1.json';
const supported=new Set(['PENABULU','SPMCLS','SPM25','PPCF','ARC3','RESTO','MAEARTH']);
let cache;
async function loadIndex(env){
 if(cache?.db===env.DB&&cache.expires>Date.now())return cache.data;
 const {access}=await driveAccess(env);
 const params=new URLSearchParams({q:"name = '"+name+"' and trashed = false and 'me' in owners",fields:'files(id,sha256Checksum,shared)',pageSize:'5'});
 const {files}=await google(access,'/drive/v3/files?'+params);
 const file=files.find(f=>!f.shared&&f.sha256Checksum===digest);
 if(!file)throw Error('unavailable');
 const result=await fetch('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(file.id)+'?alt=media',{headers:{Authorization:'Bearer '+access},redirect:'error'});
 if(!result.ok)throw Error('missing');
 const bytes=new Uint8Array(await result.arrayBuffer());
 if(createHash('sha256').update(bytes).digest('hex')!==digest)throw Error('changed');
 const data=JSON.parse(new TextDecoder().decode(bytes));
 cache={db:env.DB,data,expires:Date.now()+180000};
 return data;
}
const safe=url=>/^https:\/\/(?:drive|docs)\.google\.com\//.test(url);
const clean=s=>String(s||'').trim().toUpperCase();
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
    group.lines.push({date,description,amount:value*100});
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
 summary.warnings.push('Rincian arsip PJUM belum dapat dimuat. Buka laporan sumber atau coba lagi.');
}
