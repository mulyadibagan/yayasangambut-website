import {registry,linkKey,resolve,review,saveReview} from './finance-document-mail.mjs';
import {scanIndex,readIndex} from './finance-scoped-mail.mjs';
// Called after the staff session, finance owner and write-origin checks.
const displayDate=value=>value&&Number.isFinite(Date.parse(value))?new Intl.DateTimeFormat('id-ID',{dateStyle:'long',timeStyle:'short',timeZone:'Asia/Jakarta'}).format(new Date(value))+' WIB':'Belum tercatat';
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export async function financeEmailSync(req,env,identityHeaders,owner=false){
 if(!['GET','POST'].includes(req.method))return new Response('Metode tidak diizinkan.',{status:405});
 let preview='',notice='',docs=[],groups=[],raw=null;
 const keyQuery=async()=> (await env.DB.prepare('SELECT setting_value FROM finance_settings WHERE setting_key=?').bind(linkKey).first())?.setting_value;
 if(req.method==='POST'&&!new URL(req.url).searchParams.has('link')){
  if(req.headers.get('Origin')!==env.APP_ORIGIN)return new Response('Akses ditolak',{status:403});
  let result='ok';
  try{await scanIndex(env)}catch(e){result=['CONNECT','STALE'].includes(e.message)?e.message:'failed'}
  return new Response(null,{status:303,headers:{Location:'/finance/email-sync?result='+result,'Cache-Control':'no-store'}});
 }
 const {state}=await readIndex(env);
 try{
  if(state.records.length){
   docs=await registry(env);
   raw=await keyQuery();
  }
  let links=JSON.parse(raw||'{}');
  if(req.method==='POST'){
   if(!owner||req.headers.get('Origin')!==env.APP_ORIGIN)return new Response('Akses ditolak',{status:403});
   const form=await req.formData();
   preview=String(form.get('links')||'').trim();
   links=review(preview,state.records,docs,links,new Date().toISOString());
   if(form.get('commit')==='yes'){
    await saveReview(env,preview,state.records,docs,raw);
    return new Response(null,{status:303,headers:{Location:'/finance/email-sync','Cache-Control':'no-store'}});
   }
   notice='Pratinjau · belum disimpan';
  }
  groups=resolve(state.records,docs,links);
 }catch(e){
  notice=e.message==='UNKNOWN'?'Periksa nomor register atau ID pesan. Tidak ada perubahan.':e.message==='CONFLICT'?'Tautan berbeda sudah tersimpan. Tidak ada perubahan.':'Register belum dapat dicocokkan. Muat ulang untuk memeriksa.';
  groups=resolve(state.records,[],{});
 }
 const error=({CONNECT:'Koneksi Gmail baca-saja Direktur belum tersedia.',STALE:'Data berubah. Periksa hasil terbaru.',failed:'Pemindaian belum berhasil. Arsip dan waktu pemeriksaan sebelumnya dipertahankan.'})[new URL(req.url).searchParams.get('result')];
 const message=r=>`<tr><td>${escape(displayDate(r.date))}</td><td><a target="_blank" rel="noopener noreferrer" href="https://mail.google.com/mail/u/0/#all/${encodeURIComponent(r.id)}">${escape(r.title)}</a><br><small>${escape(r.id)}</small></td></tr>`;
 const count=groups.reduce((n,g)=>n+(g.targets.length?g.items.length:0),0);
 const rows=groups.map(g=>`<details><summary>${g.targets.length?g.targets.map(t=>escape(t.label)).join(' + '):'Belum tertaut · '+escape(g.items[0].title)} · ${g.items.length} pesan</summary>
 ${g.targets.map(t=>`<p><a href="${escape(t.url)}">${escape(t.label)}</a> · ${escape(t.description)}</p>`).join('')}
 <table><tbody>${g.items.map(message).join('')}</tbody></table></details>`).join('');
 const editor=owner?`<details ${preview?'open':''}><summary>Tautkan pesan terverifikasi</summary><form method="post" action="/finance/email-sync?link=1"><label>Nomor register dan ID pesan, satu kelompok per baris. Gunakan | untuk bukti gabungan dan ~ untuk spasi.<textarea style="display:block;width:98%" rows="6" name="links" required>${escape(preview)}</textarea></label><button>Pratinjau</button> ${notice.startsWith('Pratinjau')?'<button name="commit" value="yes">Simpan tautan terverifikasi</button>':''}</form><details><summary>Nomor register tersedia</summary>${docs.map(d=>`<p>${escape(d.key)} ${escape(d.alias)} · ${escape(d.description)}</p>`).join('')}</details></details>`:'';
 const reportArchive=await verifiedReports(env);
 return new Response(`<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sinkronisasi Email · YG Finance</title><link rel="icon" href="/favicon.png"><style>body{font:16px system-ui;background:#f3f6f4;color:#193b30;margin:0}main{max-width:1000px;margin:40px auto;padding:24px;background:white;border-radius:16px}summary{cursor:pointer;padding:10px 0;font-weight:600}details{border-top:1px solid #ddd;overflow-wrap:anywhere}a{color:#175c43}button{background:#175c43;color:white;border:0;padding:14px 20px;border-radius:8px;font:inherit;cursor:pointer}table{width:100%;border-collapse:collapse}td,th{text-align:left;padding:12px;border-bottom:1px solid #ddd}.table{overflow:auto}.error{color:#9a2929}dl{display:grid;grid-template-columns:1fr 1fr;gap:12px}dd{margin:0;font-weight:bold}</style></head><body><main><a href="/finance">← Keuangan YG</a><h1>Sinkronisasi transaksi dengan Bu Riena</h1>
 <p>Hanya pesan dengan subjek transaksi dan alamat rienaprasiddha@yayasangambut.org pada Dari, Kepada atau Cc. Nama dalam isi pesan dan balasan lain tidak dihitung.</p>
 ${error?`<p role="alert" class="error">${escape(error)}</p>`:''}
 <p>Hanya tautan, tanggal dan subjek. Tidak mengirim pesan, membuat pengajuan, atau membukukan transaksi. Pemeriksaan pertama mencakup 30 hari terakhir. Pemindaian berikutnya mencakup ulang satu hari untuk menghindari pesan terlewat.</p>
 <form method="post" action="/finance/email-sync"><button type="submit">${state.next?'Lanjutkan halaman berikutnya':'Periksa email transaksi dengan Bu Riena'}</button></form>
 ${state.next?'<p class="error">Pemindaian sebagian. Masih ada halaman berikutnya.</p>':''}
 ${state.completed&&Date.now()/1000-state.completed>604800?'<p>Terakhir selesai lebih dari 7 hari lalu.</p>':''}
 <dl><dt>Terakhir selesai sampai</dt><dd>${escape(displayDate(state.completed?new Date(state.completed*1000).toISOString():null))}</dd>
 <dt>Pesan diperiksa pada halaman terakhir</dt><dd>${state.checked??0}</dd><dt>Sesuai filter</dt><dd>${state.matched??0}</dd><dt>Tautan baru</dt><dd>${state.added??0}</dd></dl>
 <h2>Referensi transaksi unik (${state.records.length})</h2>
 <p>${count} pesan tertaut · ${state.records.length-count} belum tertaut · ${new Set(groups.flatMap(g=>g.targets.map(t=>t.id))).size} dokumen</p>
 <p role="status">${escape(notice)}</p>${editor}${rows}
 <hr><p>Arsip terverifikasi sebelumnya tetap tersimpan terpisah.</p>${reportArchive}</main></body></html>`,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
}

async function verifiedReports(env){
 try{
  const result=await env.DB.prepare("SELECT title,project,notes,attachments_json FROM finance_email_candidates WHERE detected_type='LAPORAN' AND status='documented' ORDER BY received_at DESC LIMIT 100").all();
  const reports=result.results||[];
  const cards=reports.map(report=>{
   let files=[];try{files=JSON.parse(report.attachments_json||'[]');if(!Array.isArray(files))files=[];}catch{}
   const links=files.map(file=>{
    try{const url=new URL(file.url);if(url.protocol!=='https:'||!['drive.google.com','docs.google.com'].includes(url.hostname))return '';return '<li><a href="'+escape(url.href)+'" target="_blank" rel="noopener noreferrer">'+escape(file.name)+'</a></li>';}catch{return '';}
   }).join('');
   return '<article><h3>'+escape(report.title)+'</h3><p>'+escape(report.project)+'</p><ul>'+links+'</ul><details><summary>Rincian verifikasi</summary><p>'+escape(String(report.notes||'').replace(/\s*\([a-f0-9]{12,}\)/gi,''))+'</p></details></article>';
  }).join('');
  return '<h2>Arsip laporan terverifikasi ('+reports.length+')</h2><p>Arsip pelaporan dan konfirmasi pemeriksa. Tidak membuat permintaan dana atau persetujuan baru, dan tidak mengubah saldo bank.</p>'+cards;
 }catch{return '<h2>Arsip laporan terverifikasi</h2><p>Arsip laporan belum dapat dibaca. Periksa kembali nanti.</p>';}
}
