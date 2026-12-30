import {receiptIndex} from './pd-receipt.mjs';
import {revision,canSign,pdRows} from './fpar-review.mjs';
import {escape,terbilang,formPDStyle} from './payroll-print.mjs';
import {fail} from './core.mjs';
import {financeDashboardAccess} from './finance-access.mjs';
import {invoiceBankDefaults} from './invoice-bank.mjs';

// Resolve only the registered transfer. Never substitute a changed invoice default
// or modify the signed JSON. Pin both original accounts independently.
export async function registeredAccounts(env,d,user){
 if(!financeDashboardAccess(user)||d.id!=='FPAR-20261229-BTR-PKU-200000000'||
    d.number!=='PD-112B37A2/YG-Bnd/12/2026'||d.amount!==200000000)return null;
 const [bank,rows]=await Promise.all([
  invoiceBankDefaults(env),
  env.DB.prepare(`SELECT DISTINCT json_extract(setting_value,'$.businessAccount') AS account
   FROM finance_settings WHERE setting_key GLOB 'journal_manual:*'
   AND json_extract(setting_value,'$.businessAccount') IS NOT NULL`).all()
 ]);
 async function matches(input,pin){
  const digits=String(input??'').replace(/[ .-]/g,'');
  if(!/^\d{13}$/.test(digits))return '';
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(digits));
  return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')===pin?digits:'';
 }
 const source=await matches(bank.account,'f5e05ee10353eb79f6bd6a19fd9bbc3d6a09ec723f1303aeebcfbcf2f344d2b4');
 for(const row of rows.results){
  const target=await matches(row.account,'e2067ce6bd433b1823f5ae0cec7347d8f1b9a8e0aad49debbd410d16710c0215');
  if(source&&target)return {source,target};
 }
 fail(409,'Rekening belum cocok dengan data pemindahbukuan. Periksa kembali sebelum transfer.');
}
const prefix='fpar_draft:';
const valid=/^FPAR-\d{8}-BTR-PKU-[1-9]\d{0,11}$/;
const register=/^PD-[A-F0-9]{8}\/YG-Bnd\/(0[1-9]|1[0-2])\/20\d\d$/;
export function form(d,controls='',accounts=null){
 const stamp=s=>s?'<small>Ditandatangani secara elektronik<br>'+escape(s.by)+'<br>'+escape(new Date(s.at).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'}))+' WIB<br>Ref. '+escape(s.hash.slice(0,16))+'</small>':'';
 if(!valid.test(d.id)||!Number.isSafeInteger(d.amount)||d.amount<=0||d.amount>999999999999)fail(400,'Draf tidak valid.');
 const date=new Date(d.date+'T00:00:00Z').toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
 const number=register.test(d.number)?d.number:'Belum terdaftar';
 const words=(terbilang(d.amount).trim().replace(/\s+/g,' ')+' rupiah.').replace(/^./,c=>c.toUpperCase());
 return `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${number} · Form PD</title><style>${formPDStyle}
 .acct{display:block;font-size:14px;white-space:nowrap;font-variant-numeric:tabular-nums;margin:4px 0} @media screen and (max-width:640px){.paper{padding:14px;margin:0}.paper .lines,.lines tbody,.lines tr,.lines td,.lines tfoot{display:block!important;width:auto!important;text-align:left!important}.paper .lines thead,.lines td.number,.lines td:nth-child(2):not(.amount),.lines td:empty{display:none}.lines td.amount:before{content:"Rp "}.signatures{gap:10px!important}.identity td:first-child{width:30%}} .signatures{grid-template-columns:repeat(2,1fr);text-align:center;gap:56px}.signature-space{height:84px}.paper .lines td{vertical-align:middle}.date-line{margin-top:24px}.lines .sum{text-align:right} @media print{.paper{max-width:none}.signatures{break-inside:avoid}}
 </style></head><body><div class="toolbar"><a href="/finance/bank">Kembali ke mutasi</a>Gunakan Ctrl+P untuk mencetak atau menyimpan PDF.</div>
 ${controls}<article class="paper"><div class="heading"><img class="logo" src="/brand/yayasan-gambut-logo.png" alt="Yayasan Gambut"><div><b>YAYASAN GAMBUT</b><h1>Formulir Permintaan Dana</h1><p class="state">PEMINDAHBUKUAN ANTAR REKENING · ${d.completed?'TRANSFER TERVERIFIKASI':d.directorSign?'MENUNGGU TRANSFER':d.financeSign?'MENUNGGU TANDA TANGAN DIREKTUR':'MENUNGGU TANDA TANGAN'}</p></div></div>
 <table class="identity"><tbody>${[['No. Formulir',number],['Tanggal Dokumen',date],['Bendahara','Ir. Riena Rachmatillah P.'],['Jabatan','Bendahara / Finance Manager'],['Keperluan','Pemindahbukuan dana operasional Yayasan Gambut dari Mandiri Bintaro ke Mandiri Pekanbaru Nangka.']].map(([k,v])=>'<tr><td>'+k+'</td><td>: '+escape(v)+'</td></tr>').join('')}</tbody></table>
 <p><b>Rincian Permintaan:</b></p><table class="lines"><thead><tr><th class="number">No.</th><th class="code">Kode Anggaran</th><th>Rincian Keperluan</th><th class="amount">Perkiraan Biaya (Rp)</th><th class="remarks">Keterangan</th></tr></thead>
 <tbody><tr><td class="number">1</td><td>—</td><td>Sumber: Bank Mandiri Bintaro${accounts?'<strong class="acct">'+escape(accounts.source)+'</strong>':' •••• 8440<br>'}a.n. Yayasan Gambut</td><td class="amount">${d.amount.toLocaleString('id-ID')}</td><td>Tujuan: Bank Mandiri KCP Pekanbaru Nangka${accounts?'<strong class="acct">'+escape(accounts.target)+'</strong>':' •••• 9894<br>'}a.n. Yayasan Gambut</td></tr></tbody>
 <tfoot><tr><td colspan="3" class="sum">Total</td><td class="amount">${d.amount.toLocaleString('id-ID')}</td><td></td></tr></tfoot></table>
 <p class="words"><b>Dalam Huruf:</b> ${words}</p>
 <p class="small">Cocokkan nomor rekening lengkap dengan data bank sebelum transfer.</p>
 <div class="approval-block"><p class="date-line">Tangerang Selatan, ${date}</p><div class="signatures"><div>Bendahara,<div class="signature-space">${stamp(d.financeSign)}</div><b>Ir. Riena Rachmatillah P.</b><p>Finance Manager</p></div><div>Persetujuan rincian,<div class="signature-space">${stamp(d.directorSign)}</div><b>Mulyadi, S.P.</b><p>Direktur</p></div></div>
 <p class="small">${d.completed?'Transfer terverifikasi · '+escape(d.completed)+(d.receipt?' · <a href="'+escape(d.receipt)+'" target="_blank" rel="noopener noreferrer">Bukti transfer Mandiri</a>':''):'Belum dibukukan. Lampirkan bukti transfer dan cocokkan mutasi kedua rekening sebelum pembukuan.'}</p></div></article></body></html>`;
}
export async function drafts(env,id,owner=false,user=null){
 if(id){
  if(!valid.test(id))fail(400,'Referensi tidak valid.');
  const r=await env.DB.prepare('SELECT setting_value FROM finance_settings WHERE setting_key=?').bind(prefix+id).first();
  if(!r)fail(404,'Draf tidak ditemukan.');
  const d=JSON.parse(r.setting_value);
  const controls=canSign(d,user)&&register.test(d.number)?`<form method="post" action="/finance/bank/api?view=fpar-sign" class="toolbar" style="flex-wrap:wrap">
  <input type="hidden" name="id" value="${id}"><input type="hidden" name="number" value="${d.number}"><input type="hidden" name="revision" value="${await revision(r.setting_value)}">
  <label><input type="checkbox" name="agree" value="yes" required> Saya, ${escape(user.email)}, telah memeriksa ${d.number} dan setuju menandatangani pemindahbukuan Rp${d.amount.toLocaleString('id-ID')} dari Bintaro ke Pekanbaru secara elektronik.</label>
  <button type="submit">Tanda tangani sebagai ${owner?'Direktur':'Bendahara'}</button></form>`:'';
  if(d.directorSign)d.completed=(await pdRows(env)).find(r=>r.id===id)?.completed;
  if(d.completed){
   const match=[...(await receiptIndex(env)).values()].find(({e})=>e.pdId===id&&e.pdNumber===d.number&&e.amount===d.amount*100&&e.date===d.completed);
   if(match)d.receipt=match.url;
  }
  return new Response(form(d,controls,await registeredAccounts(env,d,user)),{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store'}});
 }
 const list=await env.DB.prepare("SELECT setting_key, json_extract(setting_value,'$.number') AS number, json_extract(setting_value,'$.signatureRequest.at') AS sent FROM finance_settings WHERE setting_key GLOB 'fpar_draft:*' ORDER BY setting_key DESC LIMIT 30").all();
 return Response.json(list.results.map(r=>({id:r.setting_key.slice(prefix.length),number:r.number,...(owner?{canSend:true}:{}),...(r.sent?{sent:r.sent}:{})})).filter(v=>valid.test(v.id)),{headers:{'Cache-Control':'private, no-store'}});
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
