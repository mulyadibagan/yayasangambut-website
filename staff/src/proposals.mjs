import {driveAccess} from './agenda-drive.mjs';
const id='176Efi_VxnEF45ETc-8bPX0dGq0sF4hNWWaStob0wHog';
const sheet='https://docs.google.com/spreadsheets/d/'+id+'/edit#gid=2026';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function link(url,label){
  if(!/^https:\/\/(docs\.google\.com|drive\.google\.com|mail\.google\.com|maearth\.com)\//.test(url))return 'Belum tersedia';
  return '<a target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">'+esc(label)+'</a>';
}
export async function proposals(env,url){
  let body,status=200;
  try{
    const {access}=await driveAccess(env);
    const range=encodeURIComponent("'Register tahunan'!A2:I");
    const r=await fetch('https://sheets.googleapis.com/v4/spreadsheets/'+id+'/values/'+range,{headers:{Authorization:'Bearer '+access}});
    if(!r.ok)throw Error('register');
    const rows=(await r.json()).values||[];
    const years=[...new Set(rows.map(row=>row[6]).filter(Boolean))].sort().reverse();
    const year=url.searchParams.get('tahun')||years[0];
    const selected=rows.filter(row=>row[6]===year);
    body='<form><label>Tahun <select name="tahun">'+years.map(y=>'<option'+(y===year?' selected':'')+'>'+esc(y)+'</option>').join('')+'</select></label> <button>Tampilkan</button></form><p>'+selected.length+' proposal</p>';
    if(selected.length)body+='<div><table><thead><tr><th>Tanggal bukti</th><th>Donor / mitra</th><th>Program</th><th>Status</th><th>Dokumen</th></tr></thead><tbody>'+selected.map(([date,donor,program,state,note,proof,yr,file,label])=>'<tr><td>'+esc(date)+' '+esc(yr)+'</td><td>'+esc(donor)+'</td><td>'+esc(program)+'</td><td><strong>'+esc(state)+'</strong><small>'+esc(note)+'</small></td><td>'+link(file,label||'Proposal')+'<small>'+link(proof,'Bukti email')+'</small></td></tr>').join('')+'</tbody></table></div>';
  }catch{
    status=503;
    body='<p>Daftar belum dapat dimuat. Buka daftar proposal di Google Sheets untuk melihat data.</p>';
  }
  return new Response('<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Daftar Proposal · Yayasan Gambut</title><style>*{box-sizing:border-box}body{font:16px/1.5 system-ui;color:#24372c;background:#f6f8f6;margin:0}main{max-width:1200px;margin:auto;padding:clamp(16px,4vw,48px)}a{color:#21563c}div{overflow:auto}table{border-collapse:collapse;width:100%;background:white}th,td{text-align:left;padding:12px;vertical-align:top;border-bottom:1px solid #d6ded7}th{background:#e5ede6}td:first-child{min-width:8rem}small{display:block;margin-top:5px}button,select{font:inherit;padding:5px 10px}</style><main><a href="/">← Ruang Staf</a><h1>Daftar Proposal</h1>'+body+'<p>'+link(sheet,'Buka daftar proposal di Google Sheets')+'</p></main></html>',{status,headers:{'content-type':'text/html; charset=utf-8','cache-control':'private, no-store','x-robots-tag':'noindex'}});
}