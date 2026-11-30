const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function link(url,label){
  if(!/^https:\/\/(docs\.google\.com|drive\.google\.com|mail\.google\.com|maearth\.com)\//.test(url))return 'Belum tersedia';
  return '<a target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">'+esc(label)+'</a>';
}

const decisions = ['Menunggu keputusan','Diterima','Ditolak'];
const schema = `CREATE TABLE IF NOT EXISTS staff_proposals (
  id INTEGER PRIMARY KEY, year INTEGER NOT NULL, date_label TEXT NOT NULL,
  donor TEXT NOT NULL, program TEXT NOT NULL, stage TEXT NOT NULL,
  note TEXT NOT NULL, proof TEXT NOT NULL, document TEXT NOT NULL,
  document_label TEXT NOT NULL, decision TEXT NOT NULL,
  UNIQUE(year,donor,program))`;

function options(values,current){
  return values.map(value=>'<option'+(value===current?' selected':'')+'>'+esc(value)+'</option>').join('');
}
function documentUrl(value){
  return !value || /^https:\/\/(docs\.google\.com|drive\.google\.com|maearth\.com)\//.test(value);
}
function fields(row){
  return '<label>Nilai proposal dan mata uang <input name="amount" maxlength="100" placeholder="Misalnya IDR 100.000.000" value="'+esc(row.amount)+'"></label><label>Cara pengajuan <input name="channel" maxlength="80" value="'+esc(row.channel)+'"></label><label>Dokumen proposal <input type="url" name="document" value="'+esc(row.document)+'" placeholder="https://"></label> <label>Keputusan <select name="decision">'+options(decisions,row.decision)+'</select></label>';
}
function form(row){
  return '<details><summary>Ubah rincian</summary><form method="post"><input type="hidden" name="id" value="'+esc(row.id)+'"><label>Tanggal bukti <input type="date" name="evidence_date" value="'+esc(evidenceKey(row.date_label,row.year))+'"></label>'+fields(row)+' <button>Simpan</button></form></details>';
}

const months=['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
function evidenceKey(label, year){
  const parts=String(label).trim().match(/^(\d{1,2})[ /]+([A-Za-z]{3}|\d{1,2})$/);
  if(!parts)return '';
  const day=Number(parts[1]);
  const month=months.indexOf(parts[2])+1 || Number(parts[2]);
  if(!Number.isInteger(month)||month<1||month>12||day<1||day>new Date(Date.UTC(year,month,0)).getUTCDate())return '';
  return year+'-'+String(month).padStart(2,'0')+'-'+String(day).padStart(2,'0');
}
function evidenceDate(label,year){
  const key=evidenceKey(label,year);
  return key?key.slice(8)+' '+months[Number(key.slice(5,7))-1]+' '+year:label+' '+year;
}
function foreignAmount(value){
  const match=/^([A-Z]{3})\s+(\d+(?:\.\d{3})*(?:,\d+)?)(?:\s*[–—-]\s*(\d+(?:\.\d{3})*(?:,\d+)?))?(?:\s*\([^)]*\))?$/.exec(value||'');
  if(!match || match[1]==='IDR')return null;
  return {currency:match[1],values:match.slice(2).filter(Boolean).map(n=>Number(n.replaceAll('.','').replace(',','.')))};
}
async function referenceRates(){
  try{
    const response=await fetch('https://api.frankfurter.dev/v1/latest',{signal:AbortSignal.timeout(4000),cf:{cacheEverything:true,cacheTtl:21600}});
    if(!response.ok)return null;
    const {rates,date}=await response.json();
    if(!rates?.IDR || !/^\d{4}-\d{2}-\d{2}$/.test(date))return null;
    return {rates:{...rates,EUR:1},date};
  }catch{return null;}
}
function conversion(value,reference){
  const amount=foreignAmount(value);
  if(!amount)return '';
  const rate=reference?.rates[amount.currency];
  if(!rate)return '<small>Kurs belum tersedia</small>';
  const idr=amount.values.map(n=>'Rp'+Math.round(n*reference.rates.IDR/rate).toLocaleString('id-ID'));
  const [year,month,day]=reference.date.split('-');
  return '<small>≈ '+idr.join(' – ')+'</small><small>Kurs ECB · '+evidenceDate(day+'/'+month,year)+'</small>';
}

export async function proposals(env,url,req){
  await env.DB.prepare(schema).run();
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS staff_proposal_details (proposal_id INTEGER PRIMARY KEY REFERENCES staff_proposals(id), amount TEXT NOT NULL, channel TEXT NOT NULL)').run();
  if(req.method==='POST'){
    const f=await req.formData();
    const val=k=>String(f.get(k)||'').trim();
    if(f.has('archive')){
      let rows;
      try{ rows=JSON.parse(val('archive')); }catch{}
      if(!Array.isArray(rows)||!rows.length||rows.length>100||!rows.every(a=>Array.isArray(a)&&a.length===9&&a.every(v=>typeof v==='string'&&v.length<=4000)&&/^\d{4}$/.test(a[6])&&a[1]&&a[2]&&documentUrl(a[7])))return new Response('Data arsip tidak valid.',{status:400});
      await env.DB.batch(rows.map(([date,donor,program,stage,note,proof,year,doc,label])=>env.DB.prepare('INSERT INTO staff_proposals(year,date_label,donor,program,stage,note,proof,document,document_label,decision) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(year,donor,program) DO NOTHING').bind(+year,date,donor,program,stage,note,proof,doc,label,['Pelaksanaan','Pendanaan disetujui'].includes(stage)?'Diterima':'Menunggu keputusan')));
    }else{
      const decision=val('decision'), doc=val('document');
      if(!decisions.includes(decision)||!documentUrl(doc)||doc.length>4000)return new Response('Periksa keputusan dan tautan dokumen.',{status:400});
      const amount=val('amount'), channel=val('channel');
      if(amount.length>100||channel.length>80)return new Response('Nilai atau cara pengajuan terlalu panjang.',{status:400});
      const details=env.DB.prepare('INSERT INTO staff_proposal_details(proposal_id,amount,channel) VALUES(?,?,?) ON CONFLICT(proposal_id) DO UPDATE SET amount=excluded.amount,channel=excluded.channel');
      if(f.has('id')){
        const date=val('evidence_date');
        const label=date.slice(8)+'/'+date.slice(5,7);
        if(date && (!/^\d{4}-\d{2}-\d{2}$/.test(date)||evidenceKey(label,Number(date.slice(0,4)))!==date))return new Response('Tanggal bukti tidak valid.',{status:400});
        await env.DB.batch([env.DB.prepare('UPDATE staff_proposals SET year=COALESCE(?,year), date_label=COALESCE(?,date_label), decision=?, document=?, document_label=CASE WHEN document=? THEN document_label ELSE ? END WHERE id=?').bind(date?Number(date.slice(0,4)):null,date?label:null,decision,doc,doc,'Buka dokumen',val('id')),details.bind(val('id'),amount,channel)]);
      }else{
        const date=val('date'), donor=val('donor'), program=val('program');
        if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!donor||!program)return new Response('Lengkapi tanggal, donor, dan program.',{status:400});
        const [result]=await env.DB.batch([env.DB.prepare('INSERT INTO staff_proposals(year,date_label,donor,program,stage,note,proof,document,document_label,decision) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(year,donor,program) DO NOTHING').bind(+date.slice(0,4),date.slice(8)+'/'+date.slice(5,7),donor,program,'Terkirim','','',doc,'Buka dokumen',decision),env.DB.prepare('INSERT INTO staff_proposal_details(proposal_id,amount,channel) SELECT last_insert_rowid(),?,? WHERE changes()=1').bind(amount,channel)]);
        if(!result.meta.changes)return new Response('Proposal sudah tercatat.',{status:409});
        url.searchParams.set('tahun',date.slice(0,4));
      }
    }
    return Response.redirect(url.href,303);
  }
  const {results:years}=await env.DB.prepare('SELECT DISTINCT year FROM staff_proposals ORDER BY year DESC').all();
  const year=Number(url.searchParams.get('tahun')||years[0]?.year||new Date().getFullYear());
  const {results:rows}=await env.DB.prepare('SELECT p.*, d.amount, d.channel FROM staff_proposals p LEFT JOIN staff_proposal_details d ON d.proposal_id=p.id WHERE year=? ORDER BY p.id').bind(Number.isInteger(year)?year:0).all();
  rows.sort((a,b)=>(evidenceKey(a.date_label,a.year)||'9999').localeCompare(evidenceKey(b.date_label,b.year)||'9999') || a.id-b.id);
  const reference=rows.some(r=>foreignAmount(r.amount))?await referenceRates():null;
  const counts=[['Total proposal',rows.length],...decisions.map(d=>[d,rows.filter(r=>r.decision===d).length])];
  const summary='<section class="counts" aria-label="Ringkasan tahun terpilih">'+counts.map(([name,n])=>'<div><b>'+n+'</b><span>'+esc(name)+'</span></div>').join('')+'</section>';
  const list=rows.length?'<div class="table-wrap" tabindex="0" role="region" aria-label="Tabel proposal"><table><thead><tr><th>Tanggal bukti</th><th>Donor dan program</th><th>Nilai proposal</th><th>Status pengajuan</th><th>Dokumen</th></tr></thead><tbody>'+rows.map(r=>'<tr><td>'+esc(evidenceDate(r.date_label,r.year))+'</td><th scope="row">'+esc(r.donor)+'<small>'+esc(r.program)+'</small></th><td class="amount">'+esc(r.amount||'Belum terverifikasi')+conversion(r.amount,reference)+'</td><td><span class="badge s'+decisions.indexOf(r.decision)+'">'+esc(r.decision)+'</span>'+(r.channel?'<small>'+esc(r.channel)+'</small>':'')+'</td><td class="docs">'+link(r.document,r.document_label||'Buka dokumen')+(r.proof?link(r.proof,'Bukti email'):'')+form(r)+'</td></tr>').join('')+'</tbody></table></div>':'<p>Belum ada proposal untuk tahun ini.</p>';
  const add='<details><summary>Tambah proposal</summary><form method="post"><label>Tanggal pengajuan <input type="date" name="date" required></label><label>Donor <input name="donor" required></label><label>Nama program <input name="program" required></label>'+fields({document:'',decision:decisions[0]})+' <button>Simpan proposal</button></form></details>';
  const archive=years.length?'':'<details><summary>Impor arsip proposal</summary><form method="post"><label>Data arsip JSON <textarea name="archive" required></textarea></label><button>Impor</button></form></details>';
  const body=summary+'<div class="bar"><form><label>Tahun <select name="tahun">'+options(years.map(y=>y.year),year)+'</select></label> <button>Tampilkan</button></form>'+add+'</div>'+list+archive;
  return new Response('<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Daftar Proposal · Yayasan Gambut</title><link rel="stylesheet" href="/proposals.css"><main><a href="/">← Ruang Staf</a><h1>Daftar Proposal</h1>'+body+'</main></html>',{headers:{'content-type':'text/html; charset=utf-8','cache-control':'private, no-store','x-robots-tag':'noindex'}});
}