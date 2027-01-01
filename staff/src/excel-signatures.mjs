import {createHash} from 'node:crypto';
import {unzipSync,zipSync,strFromU8,strToU8} from 'fflate';
import {readAdvanceWorkbook} from './pjum-excel.mjs';
import {documentSignature} from './document-signature.mjs';
import {claimCopy,officialClaimSQL,claimName,reportName} from './report-archive.mjs';
import {driveAccess,validFolder,google} from './agenda-drive.mjs';
import {fail} from "./core.mjs";

const [director,finance,zam]=['mulyadi','rienaprasiddha','zamharier'].map(n=>n+'@yayasangambut.org');
const names=new Map([[director,'Mulyadi'],[finance,'Riena'],[zam,'Zamharir']]);
const sha=b=>createHash('sha256').update(b).digest('hex');
const sql=(env,s,...args)=>env.DB.prepare(s).bind(...args);
const mime='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const privateHeaders={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
export function placeSignatures(bytes,kind,stamps){
 const book=readAdvanceWorkbook(bytes,true);
 const sheets=book.sheets.filter(s=>new RegExp('name="'+kind+'"','i').test(s));
 if(sheets.length!==1)throw Error('Periksa nama sheet '+kind);
 const sheet=sheets[0],cells=book.readSheet(sheet),path=book.pathFor(sheet);
 const label=a=>String(cells.get(a)||'').trim().replace(/[,.:]+$/,'').toLowerCase();
 const headers=[...cells.keys()].filter(a=>/^C\d+$/.test(a)&&label(a)===(kind==='PJUM'?'dilaporkan oleh':'diajukan oleh'));
 if(headers.length!==1)throw Error('Blok tanda tangan tidak unik.');
 const row=Number(headers[0].slice(1));
 if(label('D'+row)!=='diperiksa oleh'||label('G'+row)!=='disetujui oleh')throw Error('Periksa kolom pemeriksa dan direktur.');
 let size=0;
 const files=unzipSync(bytes,{filter:f=>{
  size+=f.originalSize;
  if(size>24000000||/^(?:_xmlsignatures|xl\/(?:externalLinks|vbaProject|embeddings))|\.\.\//i.test(f.name))throw Error('Berkas tidak didukung.');
  return true;
 }});
 const xml=key=>strFromU8(files[key]);
 const sheetRel=path.replace('worksheets/','worksheets/_rels/')+'.rels';
 const rid=xml(path).match(/<drawing\b[^>]*\br:id="([^"]+)"/)?.[1];
 const links=xml(sheetRel).match(/<Relationship\s[^>]*>/g)||[];
 const target=links.find(s=>s.includes('Id="'+rid+'"')&&s.includes('/drawing"'))?.match(/Target="(?:\.\.\/|\/xl\/)drawings\/(drawing\d+\.xml)"/)?.[1];
 if(!target)throw Error('Periksa gambar kepala surat.');
 const drawing='xl/drawings/'+target,rels='xl/drawings/_rels/'+target+'.rels';
 let d=xml(drawing),r=xml(rels);
 if(!/<\/(?:xdr:)?wsDr>/.test(d)||!r.includes('</Relationships>')||[...d.matchAll(/<(?:xdr:)?from>[^]*?<(?:xdr:)?row>(\d+)</g)].some(m=>+m[1]>=row-1))throw Error('Gambar bertumpuk atau format tidak sesuai.');
 const used=[];
 for(const [i,stamp] of stamps.entries()){
  if(!stamp?.image)continue;
  const col=['C','D','G'][i],email=stamp.email;
  if(!names.has(email)||(i===1&&email!==finance)||(i===2&&email!==director))throw Error('Peran tidak cocok.');
  const signer=label(col+(row+5)).replace(/^nama\s*:?\s*/,'');
  if(!signer&&i!==2||signer&&!signer.startsWith(names.get(email).toLowerCase())&&!(email===zam&&/^zamharie?r\b/.test(signer)))throw Error('Nama penanda tangan berbeda.');
  for(let j=1;j<=4;j++)if(label(col+(row+j)))throw Error('Kolom tanda tangan sudah terisi.');
  const img=stamp.image,view=new DataView(img.buffer,img.byteOffset,img.byteLength);
  const w=view.getUint32(16),h=view.getUint32(20),scale=Math.min(144/w,62/h);
  const id='rIdYGSign'+i,file='yg-sign-'+i+'.png';
  if(!w||!h||r.includes(id)||files['xl/media/'+file])throw Error('Gambar tidak valid.');
  const time=new Date(stamp.at).toISOString(),who=names.get(email);
  const anchor='<xdr:oneCellAnchor xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><xdr:from><xdr:col>'+[2,3,6][i]+'</xdr:col><xdr:colOff>35000</xdr:colOff><xdr:row>'+row+'</xdr:row><xdr:rowOff>20000</xdr:rowOff></xdr:from><xdr:ext cx="'+Math.round(w*scale*9525)+'" cy="'+Math.round(h*scale*9525)+'"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="'+(9200+i)+'" name="TTD '+who+'" descr="'+email+' '+time+'"/><xdr:cNvPicPr/></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="'+id+'"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>';
  files['xl/media/'+file]=img;
  d=d.replace(/<\/(?:xdr:)?wsDr>/,anchor+'$&');
  r=r.replace('</Relationships>','<Relationship Id="'+id+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/'+file+'"/></Relationships>');
  used.push({role:i,email,time,sha256:sha(img)});
 }
 if(!used.length)return null;
 files[drawing]=strToU8(d);files[rels]=strToU8(r);
 return {bytes:zipSync(files,{level:6,mtime:new Date(2020,0,1)}),used};
}

const assets=new Map([director,finance,zam].map((email,i)=>[email,[["1NqmkpEVt1U2yuwfyPV9K1I_hRfzf6sEB","528cd27d8c07c5738097ed29ea43d2ab4ed3de1c2831dec0d97bd9e9269d601a","2026-11-22T09:12:20.259Z"],["1IKf9J2tf_mOUuae5UGnBmu0Q3YsyD0pw","c59a0ef5587b699010a9b3ff5843c718169bf2775e87e8934538da5ca96a34f8","2026-11-22T09:12:15.086Z"],["1ukNZitggZhz1oC7cDrrwoGQE4H-DiGFu","d17edd0e53b83ecb56c7fb745ceffc428bf633fd63c6df38070f69ea2fbd6678","2027-01-01T09:51:20.937Z"]][i]]));
export async function staffImage(env,email,at){
 const asset=assets.get(email);
 if(!asset||!Number.isFinite(Date.parse(at))||Date.parse(at)<Date.parse(asset[2]))return null;
 if(email===director){
  const existing=await documentSignature(env,{status:'approved',reviewed_at:at,reviewer_email:email});
  if(existing)return existing;
 }
 if(!env.FINANCE_DRIVE_FOLDER_ID)return null;
 const {access}=await driveAccess(env);
 const response=await fetch('https://www.googleapis.com/drive/v3/files/'+asset[0]+'?alt=media&supportsAllDrives=true',{headers:{Authorization:'Bearer '+access}});
 if(!response.ok)throw Error('Tanda tangan privat belum tersedia.');
 const image=new Uint8Array(await response.arrayBuffer());
 if(sha(image)!==asset[1]||image[0]!==137||image[1]!==80)throw Error('Gambar tanda tangan berubah.');
 return image;
}
export function verifiedStages(kind,row,events){
 if(kind==='KPB'){
  if(!['submitted','reviewed','approved','paid'].includes(row.status))return [];
  const result=[{email:row.applicant_email,at:row.submitted_at}];
  if(row.status!=='submitted'&&row.reviewed_by===finance&&Date.parse(row.reviewed_at)>=Date.parse(row.submitted_at)){
   result.push({email:finance,at:row.reviewed_at});
   if(['approved','paid'].includes(row.status)&&row.approved_by===director&&Date.parse(row.approved_at)>=Date.parse(row.reviewed_at))result.push({email:director,at:row.approved_at});
  }
  return result;
 }
 if(!['pjum_submitted','pjum_checked','closed','settlement'].includes(row.status))return [];
 const start=events.findLastIndex(x=>x.action==='report_submit');
 if(start<0||events.slice(start).some(x=>['return','report_return','cancel','report'].includes(x.action)))return [];
 const stage=[],expected=[row.creator_email,finance,director];
 for(const event of events.slice(start)){
  const index=stage.length;
  if(index===3||event.action!==['report_submit','report_check','report_approve'][index])continue;
  if(event.actor_email.toLowerCase()!==expected[index])break;
  if(index===1&&row.status==='pjum_submitted'||index===2&&!['settlement','closed'].includes(row.status))break;
  stage.push({at:event.created_at,email:expected[index]});
 }
 return stage;
}

async function build(env,kind,id,selected,expected){
 let row,events=[],file,filename,fileId;
 if(kind==='KPB'){
  row=await sql(env,'SELECT *, '+officialClaimSQL('yg_expense_claims')+' AS official FROM yg_expense_claims WHERE id=?',id).first();
  if(!row?.claim_number)return null;
  const attachments=JSON.parse(row.attachments||'{}');
  file=attachments.workbook;
  if(!file?.archiveV1||selected&&file.key!==selected)return null;
  const event=await sql(env,'SELECT payload FROM yg_expense_claim_emails WHERE id=? AND request_id=?','kpb:'+id+':submit'+(file.revisionId?':'+file.revisionId:''),id).first();
  const p=JSON.parse(event?.payload||'{}');
  if(p.action!=='sendExpenseClaimUpdate'||p.decision!=='submit'||p.sourceEmailId||p.actor!==row.applicant_email||p.amount!==row.amount||String(p.requestId)!==String(id))return null;
  filename=claimName(row.official);
 }else{
  row=await sql(env,'SELECT * FROM yg_advance_requests WHERE id=?',id).first();
  if(!row?.report)return null;
  events=(await sql(env,'SELECT action,actor_email,created_at,version,snapshot FROM yg_advance_events WHERE request_id=? ORDER BY version',id).all()).results;
  const submit=events.filter(x=>x.action==='report_submit').at(-1);
  const snapshot=JSON.parse(submit?.snapshot||'{}');
  if(!snapshot.pjumSheet||snapshot.sourceEmailId||selected&&snapshot.pjumSheet!==selected)return null;
  fileId=snapshot.pjumSheet;
  file=await sql(env,"SELECT storage_key AS key FROM yg_advance_files WHERE id=? AND request_id=? AND purpose='pjum'",snapshot.pjumSheet,id).first();
  if(!file?.key?.startsWith('pjum-sheet/'))return null;
  filename=reportName(JSON.parse(row.report).report_number);
 }
 const stages=verifiedStages(kind,row,events);
 if(!stages.length||!names.has(stages[0].email))return null;
 const object=await env.MEDIA.get(file.key);
 if(!object)return null;
 const raw=new Uint8Array(await object.arrayBuffer());
 const bytes=kind==='KPB'?claimCopy(raw,row.official):raw;
 if(Date.parse(stages[0].at)<Date.parse('2027-01-01T09:50:00Z')&&!expected){
  const known=kind==='KPB'?'56e09318e20fc97fd3afc5b256f42fcb2e2c2daab781f9bc957bae809ff3afc0':'923fd96d6000c0c0ec4d0acf7d0294125be5c17b829739564a981190b1545df8';
  if(stages[0].email!==director||sha(bytes)!==known)return null;
 }
 if(expected&&(sha(bytes)!==expected||stages[0].email!==director))throw Error('Versi Excel berbeda.');
 const stamps=await Promise.all(stages.map(async s=>({...s,image:await staffImage(env,s.email,s.at)})));
 const result=placeSignatures(bytes,kind,stamps);
 if(!result)return null;
 return {...result,fileId,primaryName:filename,base:bytes,stamps,revision:file.revisionId||"",filename:filename.replace(/\.xlsx$/i,'_TTD_V'+stages.length+'.xlsx'),source:sha(raw),version:stages.length};
}
export async function excelCopy(env,kind,id,selected,primary=false){
 const result=await build(env,kind,id,selected);
 if(primary&&result&&kind==='KPB'&&env.FINANCE_DRIVE_FOLDER_ID){
  try{
   const driveId=await claimDriveId(env,id,result,env.FINANCE_DRIVE_FOLDER_ID);
   if(driveId){
    const {access}=await driveAccess(env);
    const meta=await readPrimary(access,driveId);
    if(!checkPrimary(meta,kind,id,result,env.FINANCE_DRIVE_FOLDER_ID))
     return new Response(null,{status:302,headers:{...privateHeaders,Location:'https://docs.google.com/spreadsheets/d/'+encodeURIComponent(driveId)+'/edit'}});
   }
  }catch{/* Serve the authenticated current copy if Drive is unavailable or stale. */}
 }
 return result?new Response(result.bytes,{headers:{...privateHeaders,'Content-Type':mime,'Content-Disposition':'attachment; filename="'+result.filename+'"'}}):null;
}
// Publish against the existing workbook with identity, revision and stage checks.
// A separate Drive copy must not block the primary after review or approval.
export async function refreshReport(env,id,required){
 const out=await build(env,'PJUM',id,null);
 if(!out||out.version!==required||out.used.length!==required||out.used.some((v,i)=>v.role!==i))
  throw Error('Tahap tanda tangan belum lengkap.');
 const {access,root:parent}=await driveAccess(env);
 const root=env.FINANCE_DRIVE_FOLDER_ID;
 await validFolder(access,root,parent);
 return publishPrimary(env,'PJUM',id,out,access,root,(p,opts)=>google(access,p,opts));
}
export async function saveSigned(env,kind,id,expected){
 if(!env.FINANCE_DRIVE_FOLDER_ID)return null;
 const out=await build(env,kind,id,null,expected);
 if(!out||out.used.length!==out.version||!out.used.some(item=>item.role===0))return null;
 const root=env.FINANCE_DRIVE_FOLDER_ID;
 const {access,root:parent}=await driveAccess(env);
 await validFolder(access,root,parent);
 const signature=sha(JSON.stringify([kind,id,out.source,out.used]));
 const record='document-private/signed-index/'+signature+'.json';
 const call=(p,opts)=>google(access,p,opts);
 let prior=await env.MEDIA.get(record);
 if(!prior){
  const reserved=(await call('/drive/v3/files/generateIds?count=1&space=drive&type=files')).ids?.[0];
  if(!reserved)throw Error('ID arsip belum tersedia.');
  await env.MEDIA.put(record,JSON.stringify({reserved,root,source:out.source,events:out.used,sha256:sha(out.bytes)}),{onlyIf:new Headers({'If-None-Match':'*'})});
  prior=await env.MEDIA.get(record);
 }
 const saved=await prior.json();
 if(saved.root!==root||!saved.reserved)throw Error('Lokasi arsip berubah.');
 const meta=async()=>{
  const response=await fetch('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(saved.reserved)+'?supportsAllDrives=true&fields=id,trashed,sha256Checksum,parents,appProperties',{headers:{Authorization:'Bearer '+access}});
  if(response.status===404)return null;
  if(!response.ok)throw Error('Periksa akses arsip.');
  return response.json();
 };
 let existing=await meta();
 if(!existing){
  const boundary='yg-'+crypto.randomUUID();
  const metadata={id:saved.reserved,name:out.filename,mimeType:mime,appProperties:{ygSignature:signature}};
  const body=new Blob(['--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify(metadata)+'\r\n--'+boundary+'\r\nContent-Type: '+mime+'\r\n\r\n',out.bytes,'\r\n--'+boundary+'--\r\n']);
  await call('/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id',{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body});
  existing=await meta();
 }
 if(!existing||existing.trashed||existing.sha256Checksum!==saved.sha256||existing.appProperties?.ygSignature!==signature)throw Error('Arsip berbeda. Tidak ditimpa.');
 return publishPrimary(env,kind,id,out,access,root,call);
}

// Only the two verified January submissions can be restored here. No finance mutation or notification.
export async function currentCopies(req,env,user){
 if(user.email.toLowerCase()!==director)fail(403,'Akses terbatas.');
 const url=new URL(req.url);
 if(!['GET','POST'].includes(req.method))fail(405,'Metode tidak tersedia.');
 const rows=[
  ['PJUM','01/YG-APRDYN/01/2027','923fd96d6000c0c0ec4d0acf7d0294125be5c17b829739564a981190b1545df8'],
  ['KPB','01/2027','56e09318e20fc97fd3afc5b256f42fcb2e2c2daab781f9bc957bae809ff3afc0']
 ];
 let note='';
 if(req.method==='POST'){
  if(req.headers.get('Origin')!==env.APP_ORIGIN)fail(403,'Asal permintaan tidak valid.');
  const item=rows.find(x=>x[0]===url.searchParams.get('kind'));
  if(!item)fail(400,'Jenis tidak sesuai.');
  const [kind,number,expected]=item;
  const ids=kind==='KPB'? [{id:4}] : (await sql(env,"SELECT id FROM yg_advance_requests WHERE creator_email=? AND json_extract(report,'$.report_number')=?",director,number).all()).results;
  if(ids.length!==1)fail(409,'Periksa nomor dan pemilik PJUM.');
  try{
   const driveId=await saveSigned(env,kind,ids[0].id,expected);
   note=driveId?'<p role="status">'+kind+' · Tersimpan. <a href="https://drive.google.com/open?id='+encodeURIComponent(driveId)+'">Buka Excel utama</a></p>':'<p role="alert">Belum tersimpan. Periksa bukti pengajuan dan tanda tangan aktif.</p>';
  }catch(e){console.warn('Verifikasi salinan Excel',kind,e.name);note='<p role="alert">Belum tersimpan. Verifikasi versi Excel, identitas atau akses Drive gagal.</p>';}
 }
 return new Response('<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Arsip tanda tangan</title><link rel="stylesheet" href="/advances.css"><main><a href="/finance/advances/claims">Kembali ke KPB</a><h1>Arsip tanda tangan</h1><p>Excel utama di Drive mengikuti tindakan yang tercatat. Versi sebelumnya disimpan terpisah. Status dan pembukuan tetap. Tidak mengirim email.</p>'+note+rows.map(([kind,number])=>'<form action="?signed=current&amp;kind='+kind+'" method="post"><button type="submit">Sinkronkan Excel '+kind+' '+number+'</button></form>').join('')+'</main></html>',{headers:{...privateHeaders,'Content-Type':'text/html; charset=utf-8'}});
}

export function checkPrimary(meta,kind,id,out,root){
 const tags=meta?.appProperties;
 const linked=kind==='KPB'?tags?.ygClaim===String(id)&&tags?.kind==='workbook':
  tags?.ygAdvanceRequest===String(id)&&tags?.ygAdvanceFile===out.fileId;
 if(!linked||meta.trashed||meta.mimeType!==mime||(meta.name!==out.primaryName&&!(kind==='PJUM'&&meta.name===out.primaryName.replace(/\.xlsx$/,'_revisi-'+out.fileId.slice(0,8)+'.xlsx')))||!meta.parents?.includes(root))throw Error('Identitas Excel utama berbeda.');
 if(meta.sha256Checksum===sha(out.bytes))return false;
 if(!meta.etag)throw Error('Versi Drive belum tersedia.');
 if(meta.sha256Checksum===sha(out.base))return true;
 for(let i=1;i<out.version;i++){
  const prior=placeSignatures(out.base,kind,out.stamps.slice(0,i));
  if(prior&&meta.sha256Checksum===sha(prior.bytes))return true;
 }
 throw Error('Excel utama telah berubah. Periksa revisi Drive.');
}

async function publishPrimary(env,kind,id,out,access,root,call){
 let driveId;
 if(kind==='KPB'){
  driveId=await claimDriveId(env,id,out,root);
 }else{
  const lookup=()=>sql(env,"SELECT drive_id FROM yg_advance_drive WHERE request_id=? AND file_id=? AND status='archived' AND root_id=?",id,out.fileId,root).first();
  driveId=(await lookup())?.drive_id;
  if(!driveId){
   const file=await sql(env,'SELECT * FROM yg_advance_files WHERE id=? AND request_id=?',out.fileId,id).first();
   if(file){const {archiveAdvanceFile}=await import('./advance-drive.mjs');await archiveAdvanceFile(env,file);}
   driveId=(await lookup())?.drive_id;
  }
 }
 if(!driveId)throw Error('Arsip utama belum tersedia.');
 const path='/drive/v3/files/'+encodeURIComponent(driveId);
 const read=()=>readPrimary(access,driveId);
 const meta=await read();
 const patch=checkPrimary(meta,kind,id,out,root);
 if(patch){
  const current=await build(env,kind,id,null);
  if(!current||current.source!==out.source||current.fileId!==out.fileId||current.revision!==out.revision||sha(current.bytes)!==sha(out.bytes))throw Error('Tahap berubah.');
  if(meta.useV2){
   const response=await fetch('https://www.googleapis.com/upload'+path.replace('/v3/','/v2/')+'?uploadType=media&supportsAllDrives=true&fields=id',{
    method:'PUT',headers:{Authorization:'Bearer '+access,'If-Match':meta.etag,'Content-Type':mime},body:out.bytes});
   if(!response.ok)throw Error('Excel utama gagal diperbarui (Drive '+response.status+').');
  }else await call('/upload'+path+'?uploadType=media&supportsAllDrives=true&fields=id',{method:'PATCH',headers:{'If-Match':meta.etag,'Content-Type':mime},body:out.bytes});
  if(checkPrimary(await read(),kind,id,out,root))throw Error('Versi baru belum terverifikasi.');
 }
 const digest=createHash('md5').update(out.bytes).digest('hex');
 await env.MEDIA.put('document-private/main-versions/'+driveId+'/'+digest,JSON.stringify({source:out.source,version:out.version,hash:sha(out.bytes)}));
 return driveId;
}

async function claimDriveId(env,id,out,root){
  const state=JSON.parse((await sql(env,'SELECT setting_value FROM finance_settings WHERE setting_key=?','kpb_drive_v1:'+id).first())?.setting_value||'{}');
  if(state.root===root&&state.done&&(state.revisionId||'')===out.revision)return state.ids?.[0];
}
async function readPrimary(access,driveId){
 const path='/drive/v3/files/'+encodeURIComponent(driveId);
  const r=await fetch('https://www.googleapis.com'+path+'?supportsAllDrives=true&fields=id,name,trashed,mimeType,parents,appProperties,version,sha256Checksum',{headers:{Authorization:'Bearer '+access}});
  if(!r.ok)throw Error('Excel utama belum dapat diperiksa.');
  const meta=await r.json();
  const etag=r.headers.get('etag');
  if(etag||!meta.version)return {...meta,etag};
  // Drive v3 may omit ETag. Bind the v2 validator to the same file and monotonic version.
  const check=await fetch('https://www.googleapis.com/drive/v2/files/'+encodeURIComponent(driveId)+'?supportsAllDrives=true&fields=id,version,etag',{headers:{Authorization:'Bearer '+access}});
  if(!check.ok)throw Error('Versi Drive gagal diperiksa ('+check.status+').');
  const v2=await check.json();
  if(v2.id!==meta.id||String(v2.version)!==String(meta.version)||!v2.etag)throw Error('Versi Drive berubah. Muat ulang.');
  return {...meta,etag:v2.etag,useV2:true};
 };
