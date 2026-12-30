import {createHash} from 'node:crypto';
import {driveAccess,google,validFolder,drivePreviewUrl} from './agenda-drive.mjs';
const q=(e,s,...a)=>e.DB.prepare(s).bind(...a);
const now=()=>new Date().toISOString();
export async function advanceDriveStatus(env,id){
 if(!env.FINANCE_DRIVE_FOLDER_ID)return {enabled:false,files:[]};
 const files=(await q(env,'SELECT file_id,status,web_url,error FROM yg_advance_drive WHERE request_id=?',id).all()).results;
 return {enabled:true,files};
}
export function verifyAdvanceArchive(meta,file,row,hash,root){
 if(meta.trashed||meta.mimeType!==file.mime||Number(meta.size)!==file.size||meta.md5Checksum!==hash||!meta.parents?.includes(root)||meta.appProperties?.ygAdvanceFile!==file.id||meta.appProperties?.ygAdvanceRequest!==file.request_id)throw Error('Arsip Drive berbeda; dokumen yang ada tidak ditimpa.');
 return drivePreviewUrl(meta.webViewLink);
}
export async function archiveAdvanceFile(env,file,deps={}){
 const root=env.FINANCE_DRIVE_FOLDER_ID;if(!root)return {enabled:false};
 const managed=file.storage_key.startsWith('pjum-sheet/');
 if(managed){
  const e=await q(env,`SELECT snapshot FROM yg_advance_events WHERE request_id=? AND action='report_submit' AND json_extract(snapshot,'$.pjumSheet')=? ORDER BY version DESC LIMIT 1`,file.request_id,file.id).first();
  if(!e)return {pending:true};
  file={...file,filename:JSON.parse(e.snapshot).pjumFilename};
 }
 const at=now();await q(env,"INSERT INTO yg_advance_drive(file_id,request_id,root_id,updated_at) VALUES(?,?,?,?) ON CONFLICT(file_id) DO NOTHING",file.id,file.request_id,root,at).run();
 const owner=crypto.randomUUID(),lease=Date.now()+120000;
 const claim=await q(env,'UPDATE yg_advance_drive SET lease_owner=?,lease_until=? WHERE file_id=? AND lease_until<? RETURNING *',owner,lease,file.id,Date.now()).first();if(!claim)return {pending:true};
 try{
 if(deps.previous){
  const current=await q(env,'SELECT storage_key FROM yg_advance_files WHERE id=?',file.id).first();
  if(current.storage_key!==deps.previous.storage_key)return {pending:true};
 }
 if(claim.root_id!==root)throw Error('Tujuan arsip berubah; periksa arsip lama.');
 const {access,root:connectedRoot}=await (deps.driveAccess||driveAccess)(env);
 await (deps.validFolder||validFolder)(access,root,connectedRoot);
 const call=(path,options)=>(deps.google||google)(access,path,options);
 const object=await env.MEDIA.get(file.storage_key);if(!object)throw Error('Berkas sumber belum tersedia.');
 const bytes=new Uint8Array(await (object.arrayBuffer?object.arrayBuffer():new Response(object.body).arrayBuffer()));
 if(bytes.length!==file.size)throw Error('Ukuran sumber tidak sesuai.');
 const hash=createHash('md5').update(bytes).digest('hex');
 let driveId=claim.drive_id;
 if(!driveId){const generated=await call('/drive/v3/files/generateIds?count=1&space=drive&type=files');driveId=generated.ids?.[0];if(!driveId)throw Error('ID arsip Drive belum tersedia.');await q(env,'UPDATE yg_advance_drive SET drive_id=? WHERE file_id=? AND lease_owner=?',driveId,file.id,owner).run();}
 const metadataPath='/drive/v3/files/'+encodeURIComponent(driveId)+'?supportsAllDrives=true&fields=id,name,mimeType,size,md5Checksum,parents,trashed,appProperties,webViewLink';
 // A reserved ID is persisted before upload. Retry inspects that same ID first.
 const get=async()=>{
 const response=await (deps.fetch||fetch)('https://www.googleapis.com'+metadataPath,{headers:{Authorization:'Bearer '+access}});
 if(response.status===404)return null;if(!response.ok)throw Error('Arsip Drive belum dapat diperiksa.');return {...await response.json(),etag:response.headers?.get('etag')};
 };
 let meta=await get();
 const previous=deps.previous;
 const official=/^advance-print\/[^/]+\/submitted-\d+\.xlsx$/.test(file.storage_key);
 if(official&&meta&&(meta.md5Checksum!==hash||meta.name!==file.filename)){
  if(!previous||previous.id!==file.id||!previous.storage_key.startsWith('advance-print/'+file.request_id+'/'))throw Error('Periksa arsip UM.');
  const old=await env.MEDIA.get(previous.storage_key);
  const oldHash=createHash('md5').update(new Uint8Array(await old.arrayBuffer())).digest('hex');
  verifyAdvanceArchive(meta,previous,claim,oldHash,root);
  if(!meta.etag)throw Error('Versi Drive tidak diketahui.');
 }
 const patch=official&&meta&&(meta.md5Checksum!==hash||meta.name!==file.filename);
 if(managed&&!meta){
  // Never create a second file with the same official name. Retain a changed submission as a labelled revision.
  const query="'"+root+"' in parents and trashed=false and name='"+file.filename+"'";
  const matches=await call('/drive/v3/files?fields=files(id,appProperties)&supportsAllDrives=true&includeItemsFromAllDrives=true&q='+encodeURIComponent(query));
  if(matches.files?.length){
   if(matches.files.some(m=>m.appProperties?.ygAdvanceRequest!==file.request_id))throw Error('Nomor PJUM telah digunakan.');
   file={...file,filename:file.filename.replace(/\.xlsx$/,'_revisi-'+file.id.slice(0,8)+'.xlsx')};
  }
 }
 if(managed&&meta?.name===file.filename.replace(/\.xlsx$/,'_revisi-'+file.id.slice(0,8)+'.xlsx'))file={...file,filename:meta.name};
 if(!meta||patch){
 const boundary='yg-pjum-'+crypto.randomUUID(),metadata=patch?{name:file.filename}:{id:driveId,name:official||managed?file.filename:file.purpose+'-'+file.request_id.slice(0,8)+'-'+file.filename,mimeType:file.mime,parents:[root],appProperties:{ygAdvanceFile:file.id,ygAdvanceRequest:file.request_id,ygAdvancePurpose:file.purpose}};
 const body=new Blob(['--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify(metadata)+'\r\n--'+boundary+'\r\nContent-Type: '+file.mime+'\r\n\r\n',bytes,'\r\n--'+boundary+'--\r\n']);
 await call('/upload/drive/v3/files'+(patch?'/'+encodeURIComponent(driveId):'')+'?uploadType=multipart&supportsAllDrives=true&fields=id',{method:patch?'PATCH':'POST',headers:{...(patch?{'If-Match':meta.etag}:{}),'Content-Type':'multipart/related; boundary='+boundary},body});
 meta=await get();if(!meta)throw Error('Arsip Drive belum terkonfirmasi.');
 }
 if((official||managed)&&meta.name!==file.filename)throw Error('Nama Excel berbeda.');
 const url=verifyAdvanceArchive(meta,file,claim,hash,root);
 if(previous)await q(env,'UPDATE yg_advance_files SET storage_key=?,size=?,filename=? WHERE id=? AND storage_key=?',file.storage_key,file.size,file.filename,file.id,previous.storage_key).run();
 await q(env,"UPDATE yg_advance_drive SET status='archived',web_url=?,error=NULL,retry_at=0,updated_at=? WHERE file_id=? AND lease_owner=?",url,now(),file.id,owner).run();
 return {status:'archived',url};
 }catch(error){
 if(deps.onError)deps.onError(error);
 await q(env,"UPDATE yg_advance_drive SET status='error',error=?,retry_at=?,updated_at=? WHERE file_id=? AND lease_owner=?",'Arsip Drive belum berhasil. Dokumen unggahan tetap aman; coba sinkronisasi kembali.',Date.now()+300000,now(),file.id,owner).run();
 return {status:'error'};
 }finally{await q(env,'UPDATE yg_advance_drive SET lease_owner=NULL,lease_until=0 WHERE file_id=? AND lease_owner=?',file.id,owner).run();}
}
export async function syncAdvanceDrive(env,requestId=null){
 if(!env.FINANCE_DRIVE_FOLDER_ID)return;
 const files=(await q(env,"SELECT f.* FROM yg_advance_files f LEFT JOIN yg_advance_drive d ON d.file_id=f.id WHERE (f.storage_key NOT LIKE 'pjum-sheet/%' OR EXISTS(SELECT 1 FROM yg_advance_events e WHERE e.request_id=f.request_id AND e.action='report_submit' AND json_extract(e.snapshot,'$.pjumSheet')=f.id)) AND (f.storage_key NOT LIKE 'advance-print/%' OR f.storage_key LIKE 'advance-print/%/submitted-%.xlsx') AND (d.file_id IS NULL OR (d.status!='archived' AND d.retry_at<=?))"+(requestId?' AND f.request_id=?':'')+' ORDER BY f.created_at LIMIT 3',Date.now(),...(requestId?[requestId]:[])).all()).results;
 for(const file of files)await archiveAdvanceFile(env,file);
}


// Keep a separate archived snapshot for each saved UM version. Printing does
// not change the request, its status, or its attached source documents.
export async function savePrintWorkbook(env,row,user,{bytes,filename},mime,submission=null,previous=null){
 if(!env.MEDIA)throw Error('Penyimpanan dokumen belum tersedia.');
 const key='advance-print/'+row.id+'/'+(submission?'submitted-'+submission:row.version)+'.xlsx';
 let file=await q(env,'SELECT * FROM yg_advance_files WHERE storage_key=?',key).first();
 if(file)return file;
 const digest=createHash('sha256').update(submission?'official-um/'+row.id:key).digest('hex');
 const id=digest.slice(0,8)+'-'+digest.slice(8,12)+'-4'+digest.slice(13,16)+'-8'+digest.slice(17,20)+'-'+digest.slice(20,32);
 await env.MEDIA.put(key,bytes,{httpMetadata:{contentType:mime},onlyIf:{etagDoesNotMatch:'*'}});
 const source=await env.MEDIA.head(key);
 if(!source)throw Error('Salinan Excel belum tersedia.');
 if(previous)return {...previous,filename,size:source.size,storage_key:key};
 await q(env,"INSERT INTO yg_advance_files(id,request_id,purpose,filename,mime,size,storage_key,actor_email,created_at) VALUES(?,?,'um',?,?,?,?,?,?) ON CONFLICT(storage_key) DO NOTHING",id,row.id,filename,mime,source.size,key,user.email,now()).run();
 file=await q(env,'SELECT * FROM yg_advance_files WHERE storage_key=?',key).first();
 return file;
}
