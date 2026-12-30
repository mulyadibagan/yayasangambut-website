import {jpikPic,jpikId} from './jpik-gci.mjs';
import {aprilCashAccess} from './finance-access.mjs';
import {fail} from './core.mjs';
import {overlayProjects,pkuEntries} from './pku-ledger.mjs';

const um='/finance/advances';
const links=[['/finance/','Dashboard'],['/finance/#kas','Kas Proyek'],[um+'?list=um','UM Saya'],[um+'?list=pjum','PJUM Saya'],[um+'/claims','KPB Saya'],['/finance/#status','Status UM & PJUM']];
export function personalRail(active){
 return `<nav class="yg-finance-tools yg-rail" aria-label="Keuangan saya"><a class="yg-finance-portal" href="/"><img src="/brand/yayasan-gambut-logo.png" width="34" height="34" alt="">YG Finance<small>Portal staf ↗</small></a>
 <input type="checkbox" id="yg-nav-toggle" aria-label="Semua menu" aria-controls="yg-nav-items"><label for="yg-nav-toggle">Menu</label>
 <div id="yg-nav-items"><section><h2>Ruang staf</h2>${links.map(([href,label])=>'<a href="'+href+'"'+(href===active?' aria-current="page"':'')+'>'+label+'</a>').join('')}</section></div></nav>`;
}
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const money=v=>'Rp'+Number(v).toLocaleString('id-ID');
const states={draft:'Draf UM',submitted:'Pemeriksaan Finance',checked:'Persetujuan Direktur',approved:'Menunggu pencairan',returned:'Perbaiki UM',cancelled:'Dibatalkan',disbursed:'Siapkan PJUM',pjum_draft:'Draf PJUM',pjum_submitted:'Pemeriksaan PJUM',pjum_checked:'Persetujuan PJUM',pjum_returned:'Perbaiki PJUM',settlement:'Penyelesaian selisih',closed:'Selesai',reviewed:'Menunggu persetujuan',paid:'Dibayar',withdrawn:'Ditarik'};
export async function personalFinance(env,u){
 if(!jpikPic(u)||!u.id)fail(403,'Akses terbatas.');
 const query=(sql,v)=>env.DB.prepare(sql).bind(v);
 const [adv,claims,bank,pk]=await Promise.all([
  query("SELECT id,creator,status,total,actual,created_at,json_extract(payload,'$.document_number') AS number,json_extract(payload,'$.activity') AS title,json_extract(payload,'$.project') AS project,report IS NOT NULL AS reported FROM yg_advance_requests WHERE creator=? ORDER BY seq DESC",u.id).all(),
  query('SELECT id,applicant_email,claim_number,title,amount,status FROM yg_expense_claims WHERE applicant_email=? ORDER BY id DESC',u.email.toLowerCase()).all(),
  query('SELECT setting_value FROM finance_settings WHERE setting_key=?','finance_bank_history_v1').first(),
  pkuEntries(env)
 ]);
 const rows=adv.results.filter(x=>x.creator===u.id),kpb=claims.results.filter(x=>x.applicant_email===u.email.toLowerCase());
 const allowed=[{key:jpikId,name:'JPIK GCI · Riau',href:um+'/jpik'}];
 if(aprilCashAccess(u))allowed.push({key:'APRIL',name:'APRIL Dayun',href:'/finance/projects/april/cash'});
 const closing=JSON.parse(bank?.setting_value||'{}').closing;
 const projects=allowed.map(({key})=>{
  const p=closing?.projects?.find(x=>x.key===key);
  return {key,rows:[],incoming:Math.round((p?.incoming||0)*100),outgoing:Math.round((p?.outgoing||0)*100),balance:Math.round((p?.balance||0)*100)};
 });
 overlayProjects({projects,asOf:''},pk.filter(e=>allowed.some(a=>a.key===e.cashKey)));
 const cards=allowed.map(({key,name,href},i)=>{
  const p=projects[i],fmt=x=>key==='APRIL'&&!closing?.projects?.some(v=>v.key===key)?'Belum tersedia':money(x/100);
  return `<article><header><h3>${name}</h3>Saldo proyek<strong>${fmt(p.balance)}</strong></header><div class="pair"><span>Dana masuk<b>${fmt(p.incoming)}</b></span><span>Dana keluar<b>${fmt(p.outgoing)}</b></span></div><a href="${href}">Lihat rincian kas →</a></article>`;
 }).join('');
 const entry=(href,title,sub,status,value)=>`<a class="item" href="${href}"><span><b>${esc(title)}</b><small>${esc(sub)}</small></span><em>${esc(status)}</em><b>${money(value)}</b></a>`;
 const list=rows.map(r=>entry(um+'?id='+encodeURIComponent(r.id),r.title||r.project,[r.number||r.created_at?.slice(0,10),r.project,r.reported?'PJUM '+money(r.actual||0):''].filter(Boolean).join(' · '),states[r.status]||r.status,r.total)).join('');
 return new Response(`<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Keuangan saya · YG Finance</title><link rel="stylesheet" href="/finance-shell.css?v=lists3">
 <style>body{margin:0;background:#f4f8f6;color:#153e36;font:15px/1.5 system-ui}main{max-width:1100px;margin:auto;padding:28px 4% 80px}h1,h2,h3{line-height:1.25;margin:8px 0 16px}h2{font-size:20px;margin-top:30px}main section{scroll-margin-top:100px}main a{color:#126352;text-decoration:none;font-weight:600}main a:hover{text-decoration:underline}.tiles,.pair{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(min(100%,265px),1fr))}.tiles article,.items,.summary-links a{border-radius:15px;background:white;border:1px solid #d9e6e2;overflow:hidden}.tiles header{display:block;padding:18px 20px;background:linear-gradient(115deg,#103d36,#126551);color:white}.tiles strong,.summary-links strong{display:block;font-size:26px}.pair{grid-template-columns:1fr 1fr;padding:16px 18px;gap:8px}.pair b,main small{display:block;overflow-wrap:anywhere}.tiles article>a{display:block;padding:0 18px 16px}.summary-links a{padding:16px}.item{display:grid;align-items:center;grid-template-columns:1fr auto auto;gap:14px;padding:15px;border-bottom:1px solid #e3ede9;overflow-wrap:anywhere}.item small{font-weight:400;color:#45665e}.item em{font-size:13px;font-style:normal;border-radius:12px;background:#e6f5ef;padding:4px 10px}.items p{padding:0 16px}@media(max-width:760px){main{padding:14px 14px 48px}.item{grid-template-columns:1fr auto;gap:8px}.item span{grid-column:1/-1}.summary-links{grid-template-columns:repeat(3,1fr);gap:5px}.summary-links a{padding:9px;font-size:13px}}</style>
 <body>${personalRail('/finance/')}<main><small>YG FINANCE · RUANG STAF</small><h1>Keuangan Zamharir</h1>
 <div class="tiles summary-links">${[rows.length,rows.filter(r=>r.reported).length,kpb.length].map((n,i)=>'<a href="'+links[i+2][0]+'">'+links[i+2][1]+'<strong>'+n+'</strong></a>').join('')}</div>
 <section id="kas"><h2>Kas Proyek</h2><div class="tiles">${cards}</div></section>
 <section id="status"><h2>Status UM &amp; PJUM</h2><div class="items">${list||'<p>Belum ada pengajuan UM atau PJUM.</p>'}</div></section>
 <h2>KPB Saya</h2><div class="items">${kpb.map(r=>entry(um+'/claims/'+encodeURIComponent(r.id)+'#rincian',r.title,'KPB '+(r.claim_number??r.id),({approved:'Menunggu pembayaran',returned:'Dikembalikan'})[r.status]||states[r.status]||r.status,r.amount)).join('')||'<p>Belum ada KPB.</p>'}</div></main></body></html>`,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store'}});
}
