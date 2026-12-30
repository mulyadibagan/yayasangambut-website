import {createHash} from 'node:crypto';
import {fail} from './core.mjs';
import {unzipSync,zipSync,strFromU8,strToU8} from 'fflate';
const cases=new Map([
 [
  "07/YG_PPR/12/26",
  {
   "amount": 45300000,
   "files": [
    "1bqlXQB8lClyXlujyXExyCFQsDqHE_Sm5",
    "1kqo2E1M-_EJUwMW0KKaPOwLxSb_k6KoC"
   ],
   "hash": "b281fca64173ea0edbc232fa4de187162f3389b0443549f59b12d54e0cb82058",
   "header": 54
  }
 ],
 [
  "05/YG_SPMCLS/11/2026",
  {
   "amount": 86160000,
   "files": [
    "10-Wo4r7t8THQu5_T7rpZLjNKQ746XyLN"
   ],
   "hash": "42dd4c4f562a9e80e0d31e26f3af26ffab3b182c2aac6651fcb331a3edd644fb",
   "header": 28
  }
 ],
 [
  "10/YG_ARC3/10/2026",
  {
   "amount": 55200000,
   "files": [
    "1tNErjvDTcdQKTpPLozYvj_KEPTODhpPx",
    "1zLg1t43g92t0dHUH2pDav1vH3Va3iPVq"
   ],
   "hash": "42eed7b5f91eab2906af9c24b9811a5a9bce497378f768c52825ab5c3e2f8c1a",
   "header": 17
  }
 ]
]);
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const actors={check:'rienaprasiddha@yayasangambut.org',approve:'mulyadi@yayasangambut.org'};
export function archiveCase(record){
 const config=cases.get(record.number);
 return record.legacy_id&&config?.amount===record.total&&['closed','disbursed','pjum_draft','pjum_submitted','pjum_checked','pjum_returned','settlement'].includes(record.status)?config:null;
}
export function stamp(bytes,config,event){
 const files=unzipSync(bytes),sheet='xl/worksheets/sheet1.xml';
 const evidence='xl/worksheets/sheet'+(config.header===54?3:2)+'.xml';
 const check=event.role==='check',r=check?11:12;
 let xml=strFromU8(files[sheet]),notes=strFromU8(files[evidence]);
 const time=new Date(Date.parse(event.at)+7*3600000).toISOString().slice(0,19).replace('T',' ');
 const cell=(addr,value,style='')=>'<c r="'+addr+'" '+style+' t="inlineStr"><is><t>'+value+'</t></is></c>';
 if(!notes.includes('</sheetData>')||notes.includes('r="A'+r+'"'))fail(409,'Periksa lembar Bukti UM.');
 const title=check?'TTD pemeriksa':'TTD persetujuan';
 const line=cell('A'+r,title)+cell('B'+r,'Konfirmasi arsip YG Finance · '+event.email+' · '+time+' WIB');
 files[evidence]=strToU8(notes.replace('</sheetData>','<row r="'+r+'" ht="25" customHeight="1">'+line+'</row></sheetData>'));
 // Retain ARC3's original director image. The later confirmation is recorded separately.
 if(config.header!==17||check){
  const values=[check?'TTD pemeriksa':'TTD persetujuan',check?'Riena':'Mulyadi',time.slice(0,10),time.slice(11)+' WIB'];
  for(let i=0;i<4;i++){
   const addr=(check?'C':'E')+(config.header+i+1);
   const re=new RegExp('<c r="'+addr+'" s="([0-9]+)"'+(config.header===17?' t="inlineStr"><is><t>[^<]*</t></is></c>':'/>'));
   if(!re.test(xml))fail(409,'Kolom tanda tangan berbeda.');
   xml=xml.replace(re,(_,style)=>cell(addr,values[i],'s="'+style+'"'));
  }
  files[sheet]=strToU8(xml);
 }
 return zipSync(files);
}
export async function readDrive(id,headers,call=fetch){
 const url='https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(id);
 const meta=await call(url+'?supportsAllDrives=true&fields=id,headRevisionId,trashed,size,sha256Checksum,md5Checksum,capabilities(canEdit)',{headers});
 if(!meta.ok)fail(503,'Metadata Drive tidak dapat dibaca ('+meta.status+').');
 const info=await meta.json();
 if(info.id!==id||info.trashed||!Number(info.size)||Number(info.size)>5000000)fail(409,'Identitas atau ukuran arsip Drive berbeda.');
 const response=await call(url+'?alt=media&supportsAllDrives=true',{headers});
 if(!response.ok)fail(503,'Isi arsip Drive tidak dapat dibaca ('+response.status+').');
 const bytes=new Uint8Array(await response.arrayBuffer()),digest=hash(bytes);
 if(Number(info.size)!==bytes.length||(info.sha256Checksum?info.sha256Checksum!==digest:
    !info.md5Checksum||info.md5Checksum!==createHash('md5').update(bytes).digest('hex')))
  fail(409,'Isi Drive berubah selama pemeriksaan. Muat ulang arsip.');
 // Drive returns the file resource ETag on metadata, not necessarily on alt=media.
 let tag=meta.headers.get('etag'),api='v3';
 if(!tag||tag.startsWith('W/')||tag==='*'){
  const revision=await call('https://www.googleapis.com/drive/v2/files/'+encodeURIComponent(id)+'?supportsAllDrives=true&fields=id,etag,headRevisionId,md5Checksum,fileSize,labels(trashed)',{headers});
  if(!revision.ok)fail(503,'Versi arsip Drive tidak dapat dibaca ('+revision.status+').');
  const v=await revision.json();
  if(v.id!==id||v.labels?.trashed||!v.headRevisionId||v.headRevisionId!==info.headRevisionId||
     Number(v.fileSize)!==bytes.length||v.md5Checksum!==createHash('md5').update(bytes).digest('hex'))
   fail(409,'Revisi arsip Drive tidak cocok. Muat ulang sebelum konfirmasi.');
  tag=v.etag;api='v2';
 }
 if(!tag||tag.startsWith('W/')||tag==='*')fail(503,'Versi untuk pembaruan Drive belum tersedia.');
 if(info.capabilities?.canEdit===false)fail(403,'Akun integrasi tidak bisa memperbarui arsip Drive.');
 return {id,tag,bytes,digest,api};
}
export async function archiveSign(env,record,email,body){
 const config=archiveCase(record);
 if(!config||!Object.values(actors).includes(email)||!env.MEDIA)fail(403,'Akses arsip tidak tersedia.');
 const prefix='um-archive-confirmations/'+config.hash+'/';
 const roles=config.header===28?['approve']:['check','approve'];
 const events=[];
 let previous=config.hash,last=null;
 for(const role of roles){
  const saved=await env.MEDIA.get(prefix+role);
  if(!saved)break;
  const meta=saved.customMetadata;
  if(meta.request!==record.id||meta.previous!==previous||meta.email!==actors[role])fail(409,'Riwayat arsip berbeda.');
  last=new Uint8Array(await saved.arrayBuffer());
  events.push({role,email:meta.email,at:meta.at,previous});
  previous=hash(last);
 }
 const {driveAccess}=await import('./agenda-drive.mjs');
 const {access}=await driveAccess(env),headers={Authorization:'Bearer '+access};
 const copies=await Promise.all(config.files.map(id=>readDrive(id,headers)));
 const pending=copies.filter(x=>x.digest!==previous);
 if(pending.some(x=>x.digest!==events.at(-1)?.previous))fail(409,'Versi Drive berbeda. Tidak ada file yang ditimpa.');
 const next=roles[events.length];
 const state={events,next:next||null,pending:!!pending.length,canSign:!!next&&email===actors[next],digest:previous,url:'https://docs.google.com/spreadsheets/d/'+config.files[0]+'/edit'};
 if(!body)return state;
 if(body.digest!==previous||body.request!==record.id)fail(409,'Muat ulang arsip.');
 let targets=pending;
 if(body.action==='sync'){
  if(!pending.length)return state;
 }else{
  if(pending.length||!state.canSign||body.action!==next||body.confirm!==true)fail(403,'Tahap atau akun tidak sesuai.');
  const meta={email,previous,request:record.id,at:new Date().toISOString()};
  last=stamp(copies[0].bytes,config,{...meta,role:next});
  const saved=await env.MEDIA.put(prefix+next,last,{onlyIf:{etagDoesNotMatch:'*'},customMetadata:meta});
  if(!saved)fail(409,'Konfirmasi sudah tersimpan. Muat ulang.');
  targets=copies;
 }
 for(const copy of targets){
  const result=await fetch('https://www.googleapis.com/upload/drive/'+copy.api+'/files/'+copy.id+'?uploadType=media&supportsAllDrives=true',{method:copy.api==='v2'?'PUT':'PATCH',headers:{...headers,'If-Match':copy.tag,'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'},body:last});
  if(!result.ok)fail(409,'Konfirmasi tersimpan. Muat ulang untuk memeriksa Drive.');
 }
 return archiveSign(env,record,email,null);
}
