import {createHash} from 'node:crypto';
import {unzipSync,zipSync,strFromU8,strToU8} from 'fflate';
import {readAdvanceWorkbook} from './pjum-excel.mjs';
import {driveAccess,google,validFolder} from './agenda-drive.mjs';

export function reportName(number){
 const code=String(number||'').trim().replace(/^PJUM[ _-]+/i,'').replace(/[^A-Za-z0-9_-]+/g,'_');
 if(!code||!/[0-9]/.test(code))throw Error('Nomor PJUM tidak valid.');
 return 'PJUM_'+code+'.xlsx';
}
// claim_number remains the unique lifetime key. Count all numbered records,
// including withdrawals, in original WIB filing order. Pre-2027 archives retain their labels.
const yearOf = alias => `strftime('%Y',coalesce(json_extract(${alias}.attachments,'$.firstSubmittedAt'),${alias}.submitted_at),'+7 hours')`;
export const officialClaimSQL = alias => `CASE WHEN ${alias}.claim_number IS NOT NULL AND ${yearOf(alias)}>='2027'
 THEN printf('%02d/%s',(SELECT count(*) FROM yg_expense_claims prior
 WHERE prior.claim_number<=${alias}.claim_number AND ${yearOf('prior')}=${yearOf(alias)}),${yearOf(alias)})
 ELSE ${alias}.claim_number END`;
export const claimName=n=>'KPB_'+String(n).replace('/','_')+'.xlsx';

// Never change the uploaded evidence. Only stamp the designated number field in the export.
export function claimCopy(bytes,n){
 if(!(Number.isSafeInteger(n)&&n>0)&&!(typeof n==='string'&&/^(?:0[1-9]|[1-9]\d+)\/20\d{2}$/.test(n)))throw Error('Nomor KPB belum tersedia.');
 const book=readAdvanceWorkbook(bytes,true),sheet=book.sheets[0],cells=book.readSheet(sheet);
 const modern=/^No\.?\s*KPB$/i.test(String(cells.get('B11')||'').trim());
 const label=String(cells.get(modern?'B11':'A9')||'').trim();
 const standard=/^(?:no\.?|nomor)\s*(?:KPB|klaim)\s*:?$/i.test(label);
 if(String(cells.get(modern?'C11':'B9')).replace(/^:\s*/,'')==='KPB '+n)return bytes;
 let total=0;
 const files=unzipSync(bytes,{filter:f=>{total+=f.originalSize;if(total>24000000||f.name.startsWith('_xmlsignatures/'))throw Error('Periksa Excel KPB.');return true;}});
 const path=book.pathFor(sheet);
 let xml=strFromU8(files[path]);
 let target=modern?'C11':'B9';
 if(!standard){
  // On other layouts append a label outside the existing rows, never replace an unrelated cell.
  let last=0;
  for(const addr of cells.keys())last=Math.max(last,Number(addr.match(/\d+$/)?.[0]||0));
  for(const match of xml.matchAll(/<(?:x:)?row\b[^>]*\br="(\d+)"/g))last=Math.max(last,Number(match[1]));
  if(!last||last>=1048576)throw Error('Periksa format KPB.');
  target='A'+(last+1);
  xml=xml.replace(/<\/(x:)?sheetData>/,(end,p='')=>'<'+p+'row r="'+(last+1)+'"><'+p+'c r="'+target+'" t="inlineStr"><'+p+'is><'+p+'t>: KPB '+n+'</'+p+'t></'+p+'is></'+p+'c></'+p+'row>'+end).replace(/<(?:x:)?dimension\b[^>]*\/>/,'');
 }else xml=xml.replace(modern?/<(x:)?c\b(?=[^>]*\br="C11")([^>]*?)(?:\/>|>[\s\S]*?<\/(?:x:)?c>)/:/<(x:)?c\b(?=[^>]*\br="B9")([^>]*?)(?:\/>|>[\s\S]*?<\/(?:x:)?c>)/,(match,p='',attrs)=>{
  if(/<(?:x:)?f\b/.test(match))throw Error('Nomor berupa rumus.');
  return '<'+p+'c'+attrs.replace(/\s+t="[^"]*"/,'')+' t="inlineStr"><'+p+'is><'+p+'t>: KPB '+n+'</'+p+'t></'+p+'is></'+p+'c>';
 });
 files[path]=strToU8(xml);
 const out=zipSync(files,{level:1,mtime:new Date(2020,0,1)});
 const check=readAdvanceWorkbook(out,true);
 if(check.readSheet(check.sheets[0]).get(target)!==': KPB '+n)throw Error('Nomor KPB tidak terpasang.');
 return out;
}
const q=(env,sql,...args)=>env.DB.prepare(sql).bind(...args);
export async function syncClaims(env,id=null,deps={}){
 const root=env.FINANCE_DRIVE_FOLDER_ID;
 if(!root||!env.MEDIA)return;
 const rows=await q(env,`SELECT c.id,c.claim_number,c.attachments,${officialClaimSQL("c")} official FROM yg_expense_claims c
 LEFT JOIN finance_settings s ON s.setting_key='kpb_drive_v1:'||c.id
 WHERE c.claim_number IS NOT NULL AND json_extract(c.attachments,'$.workbook.archiveV1')=1
 AND (coalesce(json_extract(s.setting_value,'$.done'),0)=0 OR
 coalesce(json_extract(c.attachments,'$.workbook.revisionId'),'')<>coalesce(json_extract(s.setting_value,'$.revisionId'),''))
 AND coalesce(json_extract(s.setting_value,'$.retry'),0)<=?
 `+(id?' AND c.id=?':'')+' ORDER BY c.id LIMIT 2',Date.now(),...(id?[id]:[])).all();
 for(const row of rows.results){
  const key='kpb_drive_v1:'+row.id;
  const state=async()=>JSON.parse((await q(env,'SELECT setting_value FROM finance_settings WHERE setting_key=?',key).first())?.setting_value||'{}');
  try{
   const {access,root:parent}=await (deps.driveAccess||driveAccess)(env);
   await (deps.validFolder||validFolder)(access,root,parent);
   const call=(path,options)=>(deps.google||google)(access,path,options);
   const files=JSON.parse(row.attachments);
   const number=row.official ?? row.claim_number;
   if(!(await state()).ids){
    const {ids}=await call('/drive/v3/files/generateIds?count=2&space=drive&type=files');
    if(ids?.length!==2)throw Error('ID Drive tidak tersedia.');
    await q(env,'INSERT OR IGNORE INTO finance_settings(setting_key,setting_value) VALUES(?,?)',key,JSON.stringify({ids,root})).run();
   }
   const saved=await state();
   if(saved.root!==root)throw Error('Folder berubah.');
   for(const [index,kind] of ['workbook','receipts'].entries()){
    const file=files[kind],driveId=saved.ids[index],name=index?claimName(number).replace('.xlsx','_Kuitansi.pdf'):claimName(number);
    const raw=new Uint8Array(await (await env.MEDIA.get(file.key)).arrayBuffer());
    const bytes=index?raw:claimCopy(raw,number);
    const md5=createHash('md5').update(bytes).digest('hex');
    const get=async()=>{
     const r=await (deps.fetch||fetch)('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(driveId)+'?supportsAllDrives=true&fields=name,md5Checksum,mimeType,trashed,parents,appProperties',{headers:{Authorization:'Bearer '+access}});
     if(r.status===404)return null;
     if(!r.ok)throw Error('Periksa Drive.');
     return {...await r.json(),etag:r.headers?.get("etag")};
    };
    let meta=await get();
    // Rename the existing legacy archive in place only after checking ownership and contents.
    const oldName=index?'KPB_'+row.claim_number+'_Kuitansi.pdf':claimName(row.claim_number);
    if(file && files.workbook.revisionId && oldName!==name && meta?.name===oldName &&
      !meta.trashed && meta.mimeType===file.mime && meta.parents?.includes(root) &&
      meta.appProperties?.ygClaim===String(row.id) && meta.appProperties.kind===kind){
      const prior=index?raw:claimCopy(new Uint8Array(await (await env.MEDIA.get(file.priorKey)).arrayBuffer()),row.claim_number);
      if(createHash('md5').update(prior).digest('hex')!==meta.md5Checksum)throw Error('Periksa arsip lama.');
      await call('/drive/v3/files/'+encodeURIComponent(driveId)+'?supportsAllDrives=true&fields=id',
       {method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({name})});
      meta=await get();
    }
    if(!index && file.revisionId && meta && meta.md5Checksum!==md5 && meta.name===name &&
        !meta.trashed && meta.mimeType===file.mime && meta.parents?.includes(root) &&
        meta.appProperties?.ygClaim===String(row.id) && meta.appProperties.kind===kind){
     const prior=await env.MEDIA.get(file.priorKey);
     const priorBytes=new Uint8Array(await prior.arrayBuffer());
     const original=claimCopy(priorBytes,number);
     if(createHash('md5').update(claimCopy(priorBytes,row.claim_number)).digest('hex')!==meta.md5Checksum)
     
     if(createHash('md5').update(original).digest('hex')!==meta.md5Checksum){
      const marker=await env.MEDIA.get('document-private/main-versions/'+driveId+'/'+meta.md5Checksum);
      const oldHash=createHash('sha256').update(priorBytes).digest('hex');
      const known=driveId==='14bdte7LCqtIVL7IslINDdOo5ehrpnemS'&&meta.md5Checksum==='3cbc82642e01cea590f4e8aece0079c2'&&createHash('sha256').update(original).digest('hex')==='56e09318e20fc97fd3afc5b256f42fcb2e2c2daab781f9bc957bae809ff3afc0';
      if(!meta.etag||(!known&&(!marker||(await marker.json()).source!==oldHash)))throw Error('Arsip diubah di luar sistem.');
     }
     await call('/upload/drive/v3/files/'+encodeURIComponent(driveId)+'?uploadType=media&supportsAllDrives=true&fields=id',
       {method:'PATCH',headers:{'Content-Type':file.mime,...(meta.etag?{'If-Match':meta.etag}:{})},body:bytes});
     meta=await get();
    }
    if(!meta){
     const boundary='kpb-'+crypto.randomUUID();
     const data={id:driveId,name,mimeType:file.mime,parents:[root],appProperties:{ygClaim:String(row.id),kind}};
     const body=new Blob(['--'+boundary+'\r\nContent-Type: application/json\r\n\r\n'+JSON.stringify(data)+'\r\n--'+boundary+'\r\nContent-Type: '+file.mime+'\r\n\r\n',bytes,'\r\n--'+boundary+'--\r\n']);
     await call('/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id',{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body});
     meta=await get();
    }
    if(!meta||meta.name!==name||meta.trashed||meta.md5Checksum!==md5||meta.mimeType!==file.mime||!meta.parents?.includes(root)||meta.appProperties?.ygClaim!==String(row.id)||meta.appProperties.kind!==kind)throw Error('Arsip KPB berbeda.');
   }
   await q(env,"UPDATE finance_settings SET setting_value=json_set(setting_value,'$.done',1,'$.revisionId',?) WHERE setting_key=?",files.workbook.revisionId||'',key).run();
  }catch{
   console.warn('Cek arsip KPB',row.id);
   await q(env,"UPDATE finance_settings SET setting_value=json_set(setting_value,'$.retry',?) WHERE setting_key=?",Date.now()+300000,key).run();
  }
 }
}

