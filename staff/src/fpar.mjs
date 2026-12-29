import {escape,terbilang,formPDStyle} from './payroll-print.mjs';
import {fail} from './core.mjs';
const prefix='fpar_draft:';
const valid=/^FPAR-\d{8}-BTR-PKU-[1-9]\d{0,11}$/;
const money=v=>'Rp'+(v/100).toLocaleString('id-ID',{minimumFractionDigits:2,maximumFractionDigits:2});
const register=/^PD-[A-F0-9]{8}\/YG-Bnd\/(0[1-9]|1[0-2])\/20\d\d$/;
export function form(d){
 if(!valid.test(d.id)||!Number.isSafeInteger(d.amount)||d.amount<=0||d.amount>999999999999)fail(400,'Draf tidak valid.');
 const date=new Date(d.date+'T00:00:00Z').toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
 const n=d.amount*100;
 const number=register.test(d.number)?d.number:'Belum terdaftar';
 const row=(name,x,y)=>'<tr><td>'+name+'</td><td class="amount">'+money(x)+'</td><td class="amount">'+money(y)+'</td></tr>';
 const words=(terbilang(d.amount).trim().replace(/\s+/g,' ')+' rupiah.').replace(/^./,c=>c.toUpperCase());
 return `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${number} · Form PD</title><style>${formPDStyle}
 .signatures{grid-template-columns:repeat(2,1fr);text-align:center;gap:56px}.signature-space{height:84px}.balances .amount{width:30%}.paper .lines td{vertical-align:middle}.date-line{margin-top:24px}.lines .sum{text-align:right} @media print{.paper{max-width:none}.signatures{break-inside:avoid}}
 </style></head><body><div class="toolbar"><a href="/finance/bank">Kembali ke mutasi</a>Gunakan Ctrl+P untuk mencetak atau menyimpan PDF.</div>
 <article class="paper"><div class="heading"><img class="logo" src="/brand/yayasan-gambut-logo.png" alt="Yayasan Gambut"><div><b>YAYASAN GAMBUT</b><h1>Formulir Permintaan Dana</h1><p class="state">PEMINDAHBUKUAN ANTAR REKENING · MENUNGGU TANDA TANGAN</p></div></div>
 <table class="identity"><tbody>${[['No. Formulir',number],['Tanggal Dokumen',date],['Bendahara','Ir. Riena Rachmatillah P.'],['Jabatan','Bendahara / Finance Manager'],['Keperluan','Pemindahbukuan dana operasional Yayasan Gambut dari Mandiri Bintaro ke Mandiri Pekanbaru Nangka.']].map(([k,v])=>'<tr><td>'+k+'</td><td>: '+escape(v)+'</td></tr>').join('')}</tbody></table>
 <p><b>Rincian Permintaan:</b></p><table class="lines"><thead><tr><th class="number">No.</th><th class="code">Kode Anggaran</th><th>Rincian Keperluan</th><th class="amount">Perkiraan Biaya (Rp)</th><th class="remarks">Keterangan</th></tr></thead>
 <tbody><tr><td class="number">1</td><td>—</td><td>Pemindahbukuan internal dari Bank Mandiri Bintaro •••• 8440<br>a.n. Yayasan Gambut</td><td class="amount">${d.amount.toLocaleString('id-ID')}</td><td>Tujuan: Bank Mandiri KCP Pekanbaru Nangka •••• 9894<br>a.n. Yayasan Gambut</td></tr></tbody>
 <tfoot><tr><td colspan="3" class="sum">Total</td><td class="amount">${d.amount.toLocaleString('id-ID')}</td><td></td></tr></tfoot></table>
 <p class="words"><b>Dalam Huruf:</b> ${words}</p>
 <p><b>Proyeksi saldo rekening</b></p><table class="lines balances"><thead><tr><th>Rekening</th><th class="amount">Sebelum transfer</th><th class="amount">Setelah transfer</th></tr></thead>
 <tbody>${row('Mandiri Bintaro',d.b,d.b-n)}${row('Mandiri Pekanbaru',d.p,d.p+n)}</tbody><tfoot>${row('Total saldo bank',d.b+d.p,d.b+d.p)}</tfoot></table>
 <p class="small">Alokasi dana proyek dan saving tetap. Proyeksi belum termasuk biaya bank. Cocokkan nomor rekening lengkap dengan data bank sebelum transfer.</p>
 <div class="approval-block"><p class="date-line">Tangerang Selatan, ${date}</p><div class="signatures"><div>Bendahara,<div class="signature-space"></div><b>Ir. Riena Rachmatillah P.</b><p>Finance Manager</p></div><div>Persetujuan rincian,<div class="signature-space"></div><b>Mulyadi, S.P.</b><p>Direktur</p></div></div>
 <p class="small">Belum dibukukan. Lampirkan bukti transfer dan cocokkan mutasi kedua rekening sebelum pembukuan.</p></div></article></body></html>`;
}
export async function drafts(env,id){
 if(id){
  if(!valid.test(id))fail(400,'Referensi tidak valid.');
  const r=await env.DB.prepare('SELECT setting_value FROM finance_settings WHERE setting_key=?').bind(prefix+id).first();
  if(!r)fail(404,'Draf tidak ditemukan.');
  return new Response(form(JSON.parse(r.setting_value)),{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store'}});
 }
 const list=await env.DB.prepare("SELECT setting_key, json_extract(setting_value,'$.number') AS number FROM finance_settings WHERE setting_key GLOB 'fpar_draft:*' ORDER BY setting_key DESC LIMIT 30").all();
 return Response.json(list.results.map(r=>({id:r.setting_key.slice(prefix.length),number:r.number})).filter(v=>valid.test(v.id)),{headers:{'Cache-Control':'private, no-store'}});
}
export async function saveDraft(env,user,amount,b,statementKey){
 const r=await env.DB.prepare('SELECT setting_value FROM finance_settings WHERE setting_key=?').bind(statementKey).first();
 const p=JSON.parse(r?.setting_value||'{}').rows?.at(-1)?.balance;
 if(!Number.isSafeInteger(amount)||amount<1||amount>999999999999||!Number.isFinite(b)||!Number.isFinite(p)||amount>b)fail(400,'Periksa nominal dan saldo rekening.');
 const date=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Jakarta'});
 const id='FPAR-'+date.replaceAll('-','')+'-BTR-PKU-'+amount;
 const number='PD-'+crypto.randomUUID().slice(0,8).toUpperCase()+'/YG-Bnd/'+date.slice(5,7)+'/'+date.slice(0,4);
 const draft={id,date,number,amount,b:Math.round(b*100),p:Math.round(p*100),createdBy:user.email};
 // The registered form is itself the draft. Only backfill legacy unnumbered drafts.
 const persisted=await env.DB.prepare(`INSERT INTO finance_settings(setting_key,setting_value)
 SELECT ?,? WHERE NOT EXISTS(SELECT 1 FROM finance_settings WHERE setting_key GLOB 'fpar_draft:*' AND json_extract(setting_value,'$.number')=?)
 ON CONFLICT(setting_key) DO UPDATE SET setting_value=json_set(finance_settings.setting_value,'$.number',?)
 WHERE json_extract(finance_settings.setting_value,'$.number') IS NULL
 RETURNING setting_value`).bind(prefix+id,JSON.stringify(draft),number,number).first();
 const saved=persisted||await env.DB.prepare('SELECT setting_value FROM finance_settings WHERE setting_key=?').bind(prefix+id).first();
 const registered=JSON.parse(saved?.setting_value||'{}');
 if(!register.test(registered.number)||registered.id!==id||registered.amount!==amount)fail(409,'Periksa kembali nomor register.');
 return Response.json({id,number:registered.number},{headers:{'Cache-Control':'private, no-store'}});
}
