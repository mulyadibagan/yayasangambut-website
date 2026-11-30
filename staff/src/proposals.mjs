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
  return '<label>Dokumen proposal <input type="url" name="document" value="'+esc(row.document)+'" placeholder="https://"></label> <label>Keputusan <select name="decision">'+options(decisions,row.decision)+'</select></label>';
}
function form(row){
  return '<details><summary>Ubah</summary><form method="post"><input type="hidden" name="id" value="'+esc(row.id)+'">'+fields(row)+' <button>Simpan</button></form></details>';
}
export async function proposals(env,url,req){
  await env.DB.prepare(schema).run();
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
      if(f.has('id')){
        await env.DB.prepare('UPDATE staff_proposals SET decision=?, document=?, document_label=CASE WHEN document=? THEN document_label ELSE ? END WHERE id=?').bind(decision,doc,doc,'Buka dokumen',val('id')).run();
      }else{
        const date=val('date'), donor=val('donor'), program=val('program');
        if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!donor||!program)return new Response('Lengkapi tanggal, donor, dan program.',{status:400});
        const result=await env.DB.prepare('INSERT INTO staff_proposals(year,date_label,donor,program,stage,note,proof,document,document_label,decision) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(year,donor,program) DO NOTHING').bind(+date.slice(0,4),date.slice(8)+'/'+date.slice(5,7),donor,program,'Terkirim','','',doc,'Buka dokumen',decision).run();
        if(!result.meta.changes)return new Response('Proposal sudah tercatat.',{status:409});
        url.searchParams.set('tahun',date.slice(0,4));
      }
    }
    return Response.redirect(url.href,303);
  }
  const {results:years}=await env.DB.prepare('SELECT DISTINCT year FROM staff_proposals ORDER BY year DESC').all();
  const year=Number(url.searchParams.get('tahun')||years[0]?.year||new Date().getFullYear());
  const {results:rows}=await env.DB.prepare('SELECT * FROM staff_proposals WHERE year=? ORDER BY id').bind(Number.isInteger(year)?year:0).all();
  const list=rows.length?'<div class="scroll"><table><thead><tr><th>Tanggal bukti</th><th>Donor dan program</th><th>Status pengajuan</th><th>Dokumen</th></tr></thead><tbody>'+rows.map(r=>'<tr><td>'+esc(r.date_label)+' '+esc(r.year)+'</td><td><b>'+esc(r.donor)+'</b><br>'+esc(r.program)+'</td><td><strong>'+esc(r.decision)+'</strong><small>'+esc(r.stage)+'</small><small>'+esc(r.note)+'</small></td><td>'+link(r.document,r.document_label||'Buka dokumen')+(r.proof?'<small>'+link(r.proof,'Bukti email')+'</small>':'')+form(r)+'</td></tr>').join('')+'</tbody></table></div>':'<p>Belum ada proposal untuk tahun ini.</p>';
  const add='<details><summary>Tambah proposal</summary><form method="post"><label>Tanggal pengajuan <input type="date" name="date" required></label><label>Donor <input name="donor" required></label><label>Nama program <input name="program" required></label>'+fields({document:'',decision:decisions[0]})+' <button>Simpan proposal</button></form></details>';
  const archive=years.length?'':'<details><summary>Impor arsip proposal</summary><form method="post"><label>Data arsip JSON <textarea name="archive" required></textarea></label><button>Impor</button></form></details>';
  const body='<form><label>Tahun <select name="tahun">'+options(years.map(y=>y.year),year)+'</select></label> <button>Tampilkan</button></form><p>'+rows.length+' proposal</p>'+list+add+archive;
  return new Response('<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Daftar Proposal · Yayasan Gambut</title><style>*{box-sizing:border-box}body{font:16px/1.5 system-ui;color:#24372c;background:#f6f8f6;margin:0}main{max-width:1200px;margin:auto;padding:clamp(16px,4vw,48px)}a{color:#21563c}div{overflow:auto}table{border-collapse:collapse;width:100%;background:white}th,td{text-align:left;padding:12px;vertical-align:top;border-bottom:1px solid #d6ded7}th{background:#e5ede6}td:first-child{min-width:8rem}small{display:block;margin-top:5px}button,select{font:inherit;padding:5px 10px}details{margin:12px 0}summary{cursor:pointer;color:#21563c}label{display:inline-block;margin:6px}input{padding:7px}small{max-width:36em}</style><main><a href="/">← Ruang Staf</a><h1>Daftar Proposal</h1>'+body+'</main></html>',{headers:{'content-type':'text/html; charset=utf-8','cache-control':'private, no-store','x-robots-tag':'noindex'}});
}