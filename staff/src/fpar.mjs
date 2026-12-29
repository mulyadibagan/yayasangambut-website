import {fail} from './core.mjs';
const prefix='fpar_draft:';
const valid=/^FPAR-\d{8}-BTR-PKU-[1-9]\d{0,11}$/;
const money=v=>'Rp'+(v/100).toLocaleString('id-ID',{minimumFractionDigits:2,maximumFractionDigits:2});
function words(n){
 const small='nol satu dua tiga empat lima enam tujuh delapan sembilan sepuluh sebelas'.split(' ');
 if(n<12)return small[n];
 if(n<20)return words(n-10)+' belas';
 for(const [k,label] of [[1e9,'miliar'],[1e6,'juta'],[1000,'ribu'],[100,'ratus'],[10,'puluh']]){
  if(n>=k)return (n<2*k&&(k===100||k===1000)?'se'+label:words(Math.floor(n/k))+' '+label)+(n%k?' '+words(n%k):'');
 }
}
export function form(d){
 if(!valid.test(d.id)||!Number.isSafeInteger(d.amount)||d.amount<=0||d.amount>999999999999)fail(400,'Draf tidak valid.');
 const date=new Date(d.date+'T00:00:00Z').toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
 const n=d.amount*100;
 const row=(name,x,y)=>'<tr><td>'+name+'</td><td>'+money(x)+'</td><td>'+money(y)+'</td></tr>';
 return `<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${d.id}</title>
<style>
@page{size:A4;margin:16mm 17mm}*{box-sizing:border-box}body{font:11pt/1.45 Arial,sans-serif;color:#192e42;margin:0 auto;max-width:176mm}header,footer,section{display:flex;align-items:center;justify-content:space-between}header{border-bottom:2pt solid;padding-bottom:12px}img{width:57px;margin-right:14px}header div{flex:1}small,footer{font-size:9pt;color:#455769}h1{font-size:17pt;line-height:1.2;margin:26px 0 6px}h2{font-size:10pt;text-transform:uppercase;letter-spacing:1px;margin:22px 0 8px}p{margin:7px 0}table{width:100%;border-collapse:collapse;font-size:10pt}th,td{border-bottom:1px solid #bdc7d0;padding:9px 5px;text-align:right}th:first-child,td:first-child{text-align:left}tr:last-child,th{font-weight:bold}article{border:1px solid #91a3b2;padding:12px 16px;margin-top:18px}strong{font-size:18pt}section{margin:22px 0 14px;align-items:flex-start}section div{width:47%;text-align:center}section b{display:block;padding-top:73px;border-bottom:1px solid #9babb9;padding-bottom:3px;margin-bottom:4px}footer{margin-top:23px;border-top:1px solid;padding-top:9px}
@media screen{body{padding:22px;max-width:190mm}aside{margin:0 0 20px;background:#edf3f6;padding:10px}}@media print{aside{display:none}}
</style><aside>Gunakan Ctrl+P atau menu Cetak untuk mencetak atau menyimpan PDF ukuran A4.</aside>
<header><img src="/brand/yayasan-gambut-logo.png" alt=""><div><b>YAYASAN GAMBUT</b><br><small>YG Finance &nbsp; / &nbsp; Administrasi Keuangan</small></div><small>INTERNAL &nbsp; · &nbsp; MENUNGGU TANDA TANGAN</small></header>
<h1>Formulir Pemindahbukuan Antar Rekening</h1>
<small>Referensi draf &nbsp; ${d.id} &nbsp; · &nbsp; ${date}</small>
<article>Jumlah yang diajukan<br><strong>${money(n)}</strong><br><i>${words(d.amount).replace(/^./,c=>c.toUpperCase())} rupiah</i></article>
<h2>Rincian pemindahbukuan</h2>
<p>Dari &nbsp; <b>Bank Mandiri Bintaro · •••• 8440</b><br>Ke &nbsp;&nbsp;&nbsp; <b>Bank Mandiri KCP Pekanbaru Nangka · •••• 9894</b></p>
<p>Kedua rekening atas nama Yayasan Gambut.</p>
<p>Yayasan mengajukan pemindahbukuan untuk menyediakan dana operasional di Pekanbaru. Alokasi dana proyek, saving gaji, dan saving umum tetap sama.</p>
<h2>Proyeksi saldo per ${date}</h2>
<table><tr><th>Rekening</th><th>Sebelum transfer</th><th>Setelah transfer</th></tr>
${row('Mandiri Bintaro',d.b,d.b-n)}${row('Mandiri Pekanbaru',d.p,d.p+n)}${row('Total saldo bank',d.b+d.p,d.b+d.p)}</table>
<p><small>Proyeksi belum memperhitungkan biaya bank. Periksa nomor rekening lengkap, saldo tersedia, kewajiban yang belum dibayar, dan ketentuan donor sebelum transfer.</small></p>
<section><div>Diajukan dan diverifikasi oleh<b>Ir. Riena Rachmatillah P.</b>Finance Manager<br><br>Tanggal __________________</div><div>Disetujui oleh<b>Mulyadi</b>Direktur<br><br>Tanggal __________________</div></section>
<p><small>Formulir ini belum membuktikan pelaksanaan transfer. Setelah dana diterima, lampirkan bukti transfer dan cocokkan kedua mutasi sebelum pembukuan.</small></p>
<footer><span>YG Finance &nbsp; / &nbsp; Pemindahbukuan internal</span><span>Belum dibukukan &nbsp; · &nbsp; 1 / 1</span></footer></html>`;
}
export async function drafts(env,id){
 if(id){
  if(!valid.test(id))fail(400,'Referensi tidak valid.');
  const r=await env.DB.prepare('SELECT setting_value FROM finance_settings WHERE setting_key=?').bind(prefix+id).first();
  if(!r)fail(404,'Draf tidak ditemukan.');
  return new Response(form(JSON.parse(r.setting_value)),{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store'}});
 }
 const list=await env.DB.prepare("SELECT setting_key FROM finance_settings WHERE setting_key GLOB 'fpar_draft:*' ORDER BY setting_key DESC LIMIT 30").all();
 return Response.json(list.results.map(r=>r.setting_key.slice(prefix.length)).filter(v=>valid.test(v)),{headers:{'Cache-Control':'private, no-store'}});
}
export async function saveDraft(env,user,amount,b,statementKey){
 const r=await env.DB.prepare('SELECT setting_value FROM finance_settings WHERE setting_key=?').bind(statementKey).first();
 const p=JSON.parse(r?.setting_value||'{}').rows?.at(-1)?.balance;
 if(!Number.isSafeInteger(amount)||amount<1||amount>999999999999||!Number.isFinite(b)||!Number.isFinite(p)||amount>b)fail(400,'Periksa nominal dan saldo rekening.');
 const date=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Jakarta'});
 const id='FPAR-'+date.replaceAll('-','')+'-BTR-PKU-'+amount;
 const draft={id,date,amount,b:Math.round(b*100),p:Math.round(p*100),createdBy:user.email};
 await env.DB.prepare('INSERT INTO finance_settings(setting_key,setting_value) VALUES(?,?) ON CONFLICT(setting_key) DO NOTHING').bind(prefix+id,JSON.stringify(draft)).run();
 return Response.json({id},{headers:{'Cache-Control':'private, no-store'}});
}
