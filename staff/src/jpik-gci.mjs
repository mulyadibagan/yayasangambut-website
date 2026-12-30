import {financeDashboardAccess} from './finance-access.mjs';
export const jpikId='JPIK-GCI-2027';
export const jpikName='Pemantauan GCI – JPIK Riau';
export const jpikPic=u=>!!u&&!u.disabled&&u.email?.toLowerCase()==='zamharier@yayasangambut.org';
export const jpikAccess=u=>jpikPic(u)||financeDashboardAccess(u);
function line(code,title,rate,quantity=1,days=1,unit='paket'){
 return {description:code+' · '+title,quantity,times:1,frequencyUnit:"kali",days,durationUnit:"hari",unit,rate};
}
function group(code,name,detailLines){
 return {code,name,detailLines,budget:detailLines.reduce((n,l)=>n+l.quantity*l.times*l.days*l.rate,0),legacyCommitted:0,legacyRealized:0};
}
export function jpikBudget(){
 return [
 group('GCI-A','Desk research',[
 line('A1','Data AHU dan penelusuran dokumen awal',500000),
 line('A2','Honor reviewer desk research dan analisis spasial',400000,2,5,'orang'),
 line('A3','ATK, tinta, kertas dan penggandaan dokumen',500000)]),
 group('GCI-B','Pemantauan lapangan',[
 line('B1','Sewa kendaraan dan BBM tim',1000000,1,14,'unit'),
 line('B2','Per diem investigator',250000,3,14,'orang'),
 line('B3','Penginapan tim',350000,3,14,'orang'),
 line('B4','Konsumsi tim dan pertemuan atau wawancara',200000,3,14,'orang'),
 line('B5','Perlengkapan, dokumentasi dan transportasi logistik lokal',2400000)]),
 group('GCI-C','Pelaporan dan administrasi',[line('C1','Penyusunan laporan, penggandaan, administrasi dan pengiriman',1000000)])];
}
export function jpikCash(data,summary){
 const cash=data.projects.find(p=>p.id===jpikId);
 const money=v=>'Rp'+Number(v).toLocaleString('id-ID');
 const stat=(label,value)=>'<div>'+label+'<strong>'+value+'</strong></div>';
 const total=summary.activities.reduce((n,a)=>n+a.budget,0);
 return new Response(`<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Kas proyek JPIK GCI · YG Finance</title>
 <style>body{font:16px/1.55 system-ui;color:#183f37;background:#f4f8f6}main{max-width:960px;margin:auto;padding:2vw}section,article{background:white;border:1px solid #d0e3da;border-radius:14px;padding:18px;margin:14px 0}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(158px,1fr));gap:14px}strong{display:block;font-size:1.18rem}p{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap}a{color:#12604e}h1,h2{line-height:1.2}h2{font-size:1.15rem}small{display:block}</style>
 <main><nav><a href="/finance/projects">Kas Proyek</a> · <a href="/finance/advances">UM &amp; PJUM</a></nav>
 <h1>${jpikName}</h1>${jpikId} · PT Diamond Raya Timber<br>EkNas JPIK · PIC Zamharir · 14 Desember 2026 – 15 Maret 2027<br>Rekening kontrak BRK Syariah · Penerimaan Termin I melalui Mandiri Pekanbaru
 <section>${stat('Pagu kontrak',money(total))}${['Dana masuk','Dana keluar','Saldo tercatat'].map((s,i)=>stat(s,data.cashAvailable?money(cash?.[['cashIn','cashOut','netCash'][i]]??0):'Belum tersedia')).join('')}</section>
 Kas hanya mencakup mutasi yang sudah terhubung ke proyek. Rencana termin Rp5 juta, Rp45 juta dan Rp6 juta tidak menambah saldo.
 <h2>RAB Annex II · Tiga kelompok pengajuan</h2>
 ${summary.activities.map(a=>`<article><h2>${a.code} · ${a.name} · ${money(a.budget)}</h2>
 ${a.detailLines.map(l=>`<p><span>${l.description}<small>${l.quantity} ${l.unit} × ${l.days} hari × ${money(l.rate)}</small></span><b>${money(l.quantity*l.days*l.rate)}</b></p>`).join('')}
 <hr>Draf ${money(a.draft)} · Dalam proses ${money(a.pending)} · Dicairkan ${money(a.disbursed)} · Dilaporkan dalam PJUM ${money(a.reported)} · Sisa pagu ${money(a.remaining)}</article>`).join('')}
 Zamharir dapat memilih A, B, C, A + B atau A + B + C melalui menu UM &amp; PJUM. Periksa draf yang sudah ada sebelum mengajukan.</main></html>`,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store'}});
}
