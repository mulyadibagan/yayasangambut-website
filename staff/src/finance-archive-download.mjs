import {financeOwner} from './finance-access.mjs';

const sources={
 legacy:{title:'Lampiran transaksi lama',sql:"SELECT id, filename, object_key AS key, size_bytes AS size, mime_type AS mime FROM finance_files WHERE object_key GLOB 'finance/*'"},
 donation:{title:'Bukti dan kuitansi donasi',sql:"SELECT id, filename, storage_key AS key, size, mime FROM yg_donation_files WHERE storage_key GLOB 'donations/*'"},
 print:{title:'Salinan cetak UM',sql:"SELECT id, filename, storage_key AS key, size, mime, request_id FROM yg_advance_files WHERE storage_key GLOB 'advance-print/*'"}
};
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const error=(status,message)=>new Response(message,{status,headers});
export async function archiveDownload(req,env,user){
 if(!financeOwner(user))return error(403,'Akses ditolak.');
 if(req.method!=='GET')return error(405,'Hanya untuk membaca.');
 const params=new URL(req.url).searchParams;
 const kind=params.get('archive');
 if(kind==='list'){
  const sections=await Promise.all(Object.entries(sources).map(async ([type,source])=>{
   const {results}=await env.DB.prepare(source.sql+' ORDER BY filename,id').all();
   const links=results.map(f=>{
    const url=type==='print'?'/finance/advances/api/'+encodeURIComponent(f.request_id)+'/files/'+encodeURIComponent(f.id):'/finance/controls?archive='+type+'&amp;id='+encodeURIComponent(f.id);
    return '<li><a download href="'+url+'">'+esc(f.filename)+'</a> <small>'+Math.ceil(f.size/1024)+' KB</small></li>';
   });
   return '<section><h2>'+source.title+' ('+links.length+')</h2><ul>'+links.join('')+'</ul></section>';
  }));
  return new Response('<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Arsip lampiran · YG Finance</title><style>main{padding-block:24px;overflow-wrap:anywhere}main a{color:#00675b}main li{padding:8px 0;border-bottom:1px solid #dee8e4}main small{color:#465854}main h2{font-size:1.15rem}</style></head><body><main><a href="/finance/controls">← Kontrol pembukuan</a><h1>Arsip lampiran</h1><p>Pilih nama berkas untuk mengunduh salinan tersimpan.</p>'+sections.join('')+'</main></body></html>',{headers:{...headers,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'"}});
 }
 if(!['legacy','donation'].includes(kind)||!params.get('id'))return error(404,'Lampiran tidak ditemukan.');
 const f=await env.DB.prepare(sources[kind].sql+' AND id=?').bind(params.get('id')).first();
 if(!f)return error(404,'Lampiran tidak ditemukan.');
 const object=await env.MEDIA.get(f.key);
 if(!object)return error(404,'Berkas tidak ditemukan.');
 if(!object.size||object.size!==Number(f.size))return error(503,'Ukuran berkas tidak sesuai arsip.');
 const filename=encodeURIComponent(f.filename.replace(/[\/\\\r\n]/g,'_')).replaceAll("'","%27");
 return new Response(object.body,{headers:{...headers,'Content-Type':f.mime,'Content-Disposition':"attachment; filename*=UTF-8''"+filename}});
}
