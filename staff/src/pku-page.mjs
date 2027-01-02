import {refundPlans} from './pku-approved-refund.mjs';
import {receiptIndex} from './pd-receipt.mjs';
import {pdRows} from './fpar-review.mjs';
import {queueEvidence,ticket,verifiedFiles} from './bank-evidence.mjs';
import {fail,sha} from './core.mjs';
import {financeProject} from './finance-integration.mjs';
import {parseMandiriPaste,historyKey} from './finance-bank-import.mjs';
import {jpikId} from "./jpik-gci.mjs";
import {administrationFee,decemberBankItem,jpikReceipt,manualPairs,proposal,statementKey,appendRows} from './pku-ledger.mjs';
import {bookInputs} from './finance-journal.mjs';
import {today} from './payroll-data.mjs';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const money=n=>'Rp '+n.toLocaleString('id-ID',{maximumFractionDigits:2});
const path='/finance/journal/pekanbaru';
import {matchPkuRefunds,refundReports} from './pku-refunds.mjs';
export {matchPkuRefunds};
export async function pkuPage(req,env,user,owner){
 const post=req.method==='POST';
 if(!post&&req.method!=='GET')fail(405,'Metode tidak tersedia.');
 if(post&&(!owner||req.headers.get('Origin')!==env.APP_ORIGIN))fail(403,'Hanya Direktur dapat menyimpan.');
 const q=(sql,...args)=>env.DB.prepare(sql).bind(...args);
 const setting=async key=>(await q('SELECT setting_value FROM finance_settings WHERE setting_key=?',key).first())?.setting_value;
 const raw=await setting(statementKey),history=await setting(historyKey);
 if(!history)fail(409,'Register Bintaro belum tersedia.');
 const main=JSON.parse(history),state=JSON.parse(raw||'{"rows":[]}'),revision=await sha(raw||'');
 const form=post?await req.formData():null,action=form?.get('action');
 if(post&&revision!==form.get('revision'))fail(409,'Register berubah. Muat ulang.');
 const text=String(form?.get('statement')||'');
 const preview=action==='preview',existingCount=state.rows.length;
 if(preview||action==='import'){
  if(form.get('account')!=='9894')fail(400,'Konfirmasi empat angka terakhir rekening Pekanbaru.');

 }
 const rows=preview||action==='import'?appendRows(state.rows,parseMandiriPaste(text),today()):state.rows;
 const {entries,register}=await bookInputs(env,new URL(req.url));
 const payments=register.projects.flatMap(p=>p.requests.filter(r=>r.paid&&r.paymentReference?.startsWith('PKU:')).map(r=>({
  kind:'UM',id:r.id,number:r.number,date:r.paymentDate,ref:r.paymentReference,amount:r.amount,project:p.id,url:r.url})));
 for(const c of register.claims)if(c.status==='paid'&&c.payment_url&&c.payment_reference?.startsWith('PKU:'))payments.push({
  kind:'KPB',id:c.id,number:c.claim_number,date:c.payment_date,ref:c.payment_reference,amount:c.amount*100,
  project:financeProject(c.allocation.split('·')[0].trim()),url:'/finance/advances/claims/'+c.id+'#rincian',proof:c.payment_url});
 const buckets=new Map(main.closing.projects.map(p=>[financeProject(p.key),p.key]));buckets.set('YG','YG');buckets.set(jpikId,jpikId);
 const bank=main.rows.map(r=>({...r,project:financeProject(r.project)}));
 const ctx={bank,entries,payments,projects:buckets};
 const approvedPD=owner?(await pdRows(env)).filter(d=>d.approved&&d.signed&&!d.completed):[];
 const eligiblePD=p=>p?.internalTransfer&&p.debit?.startsWith('1102.02 ')?approvedPD.filter(d=>
  d.amount*100===p.amount&&p.date>=new Date(Date.parse(d.approved)+7*3600000).toISOString().slice(0,10)):[];
 const {plans,reasons}=owner&&!preview&&action!=='import'?await refundPlans(env,rows,entries,bank,register,buckets):{plans:new Map(),reasons:new Map()};
 const plan=async r=>plans.get(r)??administrationFee(r,entries,today())??decemberBankItem(r,entries)??(await jpikReceipt(r,entries))??proposal(r,ctx);
 if(post&&!preview){
  let entry=null;
  if(action==='import'){
   if(rows.length===state.rows.length)fail(409,'Tidak ada mutasi baru.');
   if(form.get('digest')!==await sha(text))fail(409,'Periksa ulang pratinjau.');
   const locked=(await q('SELECT month FROM yg_close').all()).results;
   if(rows.slice(state.rows.length).some(r=>locked.some(l=>l.month===r.date.slice(0,7))))fail(409,'Periode sudah ditutup.');
   state.rows=rows;
  }else if(action==='post'){
   const r=rows.find(r=>r.key===form.get('key'));
   const selected=form.get('pair');
   const p=r&&!r.source&&(selected?manualPairs(r,ctx).find(x=>x.bankId===selected):await plan(r));
   if(p?.internalTransfer&&form.get('confirmed')!=='yes')fail(400,'Konfirmasi kedua sisi transfer.');
   const pdId=form.get('pdId');
   const pd=eligiblePD(p).find(d=>d.id===pdId);
   if(pdId&&pdId!=='other'&&!pd)fail(409,'Form PD tidak sesuai atau sudah dipasangkan.');
   if(p&&await q('SELECT month FROM yg_close WHERE month=?',r.date.slice(0,7)).first())fail(409,'Periode sudah ditutup.');
   if(!p||form.get('digest')!==await sha(JSON.stringify(p)))fail(409,'Pasangan tidak sesuai atau sudah dibukukan.');
   if(p.kind==='pku-bank-statement'){
    const url=String(form.get('statementProof')||'').trim();
    if(await sha(url)!=='cb4b3c803bc9a75c08ba78ce41f7be66a7fb93a0b92807667856430876d88ab5')fail(409,'Gunakan tautan PDF rekening koran Pekanbaru Desember 2026 yang sudah diverifikasi.');
    r.project='YG';
    p.url=url;
    p.reports=[{number:'Rekening koran Pekanbaru · Desember 2026',url}];
   }
   if(p.claimId){
    const treatment=form.get('treatment');
    if(!['expense','liability'].includes(treatment))fail(400,'Periksa akun KPB.');
    if(treatment==='liability')p.debit='Utang penggantian biaya';
   }
   if(p.link)r.source=p.link;
   else{
    r.source='JV-PKU-'+(await sha(r.key)).slice(0,24);
    if(['pku-refund','pku-admin','pku-cash-return'].includes(p.kind))r.project=p.project;
    if(p.kind==='pku-admin'){
     p.url=path+'#'+r.source;
     p.reports=[{number:'Mutasi Pekanbaru · '+r.description,url:p.url}];
    }
    if(p.kind==='jpik-termin-1'){
     r.project=p.project;
     p.url=path+'#'+r.source;
    }
    entry={...p,source:r.source,postedBy:user.email,postedAt:new Date().toISOString(),cashKey:buckets.get(p.project)};
    if(pd){entry.pdId=pd.id;entry.pdNumber=pd.number;}
    if(p.internalTransfer)entry.reports=[{number:'Mutasi Pekanbaru',url:path+'#'+r.source}];
   }
  }else fail(400,'Aksi tidak tersedia.');
  state.actor=user.email;state.stamp=new Date().toISOString();
  const refund=entry?.kind==='pku-refund';
  const line=entry?.realization;
  if(refund)delete entry.realization;
  const receipt=entry?.kind==='pku-cash-return',fee=entry?.kind==='pku-admin';
  const checkCash=(receipt||fee)?` AND NOT EXISTS(SELECT 1 FROM yg_close WHERE month=?)
   AND NOT EXISTS(SELECT 1 FROM finance_settings WHERE setting_key GLOB 'journal_bank_posting:*' AND
    (json_extract(setting_value,'$.pkuKey')=? OR (json_extract(setting_value,'$.date')=? AND json_extract(setting_value,'$.amount')=? AND json_extract(setting_value,'${fee?'$.credit':'$.debit'}') LIKE '1102%')))`
   +(receipt?" AND EXISTS(SELECT 1 FROM yg_advance_requests WHERE id=? AND version=? AND status IN ('pjum_submitted','pjum_checked') AND COALESCE(settlement_reference,'')='')":""):'';
  const guard=refund?` AND EXISTS(SELECT 1 FROM yg_advance_requests WHERE id=? AND status='settlement' AND version=? AND COALESCE(settlement_reference,'')='')
   AND NOT EXISTS(SELECT 1 FROM yg_advance_requests WHERE settlement_reference=?)
   AND NOT EXISTS(SELECT 1 FROM yg_close WHERE month IN (?,?))
   AND NOT EXISTS(SELECT 1 FROM finance_settings WHERE setting_key GLOB 'journal_bank_posting:*' AND
     (json_extract(setting_value,'$.pkuKey')=? OR (json_extract(setting_value,'$.date')=? AND json_extract(setting_value,'$.amount')=? AND json_extract(setting_value,'$.debit') LIKE '1102%')))`:'';
  const args=refund?[entry.requestId,entry.version,entry.reference,entry.date.slice(0,7),line.date.slice(0,7),entry.pkuKey,entry.date,entry.amount]:[];
  if(receipt||fee)args.push(entry.date.slice(0,7),entry.pkuKey,entry.date,entry.amount);
  if(receipt)args.push(entry.requestId,entry.version);
  const ops=[q(`INSERT INTO finance_settings(setting_key,setting_value) SELECT ?,? WHERE
    COALESCE((SELECT setting_value FROM finance_settings WHERE setting_key=?),'')=? AND
    (SELECT setting_value FROM finance_settings WHERE setting_key=?)=?${guard}${checkCash}
    ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value`,
    statementKey,JSON.stringify(state),statementKey,raw||'',historyKey,history,...args)];
  if(entry)ops.push(q('INSERT INTO finance_settings(setting_key,setting_value) SELECT ?,? WHERE changes()=1',
    'journal_bank_posting:'+(entry.bankId||entry.source),JSON.stringify(entry)));
  if(refund){
   const event=crypto.randomUUID(),at=entry.postedAt;
   const posted={...line,posted:true,postedAt:at,postedBy:user.email};
   ops.push(q("INSERT INTO finance_settings(setting_key,setting_value) SELECT ?,? WHERE changes()=1",
      'journal_pjum_posting:'+line.requestId,JSON.stringify([posted])),
    q("UPDATE yg_advance_requests SET status='closed',settlement_reference=?,version=version+1,last_event=?,updated_at=? WHERE id=? AND version=? AND changes()=1",
      entry.reference,event,at,entry.requestId,entry.version),
    q("INSERT INTO yg_advance_events(id,request_id,actor_email,action,version,snapshot,created_at) SELECT ?,id,?,'settle',version,?,updated_at FROM yg_advance_requests WHERE id=? AND last_event=?",
      event,user.email,JSON.stringify({direction:'refund',source:'pku-refund',amount:entry.amount/100,date:entry.date,reference:entry.reference,journalId:entry.source,realization:line.source}),entry.requestId,event));
  }
  ops.push(q("INSERT INTO audit(actor,action,target,created_at) SELECT ?,?,?,CURRENT_TIMESTAMP WHERE changes()=1",
    user.id,'pku_'+action,entry?.source||form.get('key')||state.stamp));
  if(action==='import')ops.push(queueEvidence(env,rows.slice(existingCount).map(r=>ticket('PKU','PKU:'+r.key,r)),statementKey,JSON.stringify(state)));
  const saved=await env.DB.batch(ops);
  if(!saved[0].meta.changes)fail(409,'Register sudah berubah.');
  return new Response(null,{status:303,headers:{Location:path}});
 }
 const hidden=(k,v)=>'<input type="hidden" name="'+k+'" value="'+esc(v)+'">';
 const start='<form method="post">'+hidden('revision',revision);
 const proofs=await receiptIndex(env,entries);
 const automatic=await verifiedFiles(env,null,rows).catch(()=>new Map());
 const reports=await refundReports(env);
 const refunds=matchPkuRefunds(rows,reports,entries,bank);
 const list=await Promise.all(rows.map(async r=>{
  const p=!r.source&&await plan(r);
  const confirmPair=x=>(eligiblePD(x).length?'<label>Form PD untuk transfer ini<select name="pdId" required><option value="">Pilih setelah memeriksa bukti</option>'+eligiblePD(x).map(d=>'<option value="'+esc(d.id)+'">'+esc(d.number)+'</option>').join('')+'<option value="other">Transfer lain</option></select></label>':'')+'<label><input required type="checkbox" name="confirmed" value="yes"> Saya sudah memeriksa Bintaro '+esc(x.bankId)+' · '+esc(x.bankReference)+' · '+esc(x.bankDescription||'')+' dan Pekanbaru. Ini transfer internal.</label>';
  const pairs=!p&&!r.source&&owner&&!preview?await Promise.all(manualPairs(r,ctx).map(async x=>start+hidden('key',r.key)+hidden('pair',x.bankId)+hidden('digest',await sha(JSON.stringify(x)))+confirmPair(x)+'<button name="action" value="post">'+esc(x.stage)+' · pasangkan dan bukukan</button></form>')):[];
  const postedBank=entries.find(e=>e.kind==='pku-bank-statement'&&e.posted&&e.pkuKey===r.key&&e.source===r.source);
  const file=postedBank?.reports?.[0]?.url||automatic.get('PKU:'+r.key);
  const proof=proofs.get(r.source);
  const receipt=proof&&proof.e.pkuKey===r.key&&proof.e.date===r.date&&proof.e.amount===Math.round(r.credit*100)&&proof.e.reference===r.reference?
    '<br><a href="'+esc(proof.url)+'" target="_blank" rel="noopener noreferrer">Bukti transfer Mandiri</a>':'';
  const label=r.source?esc(r.source)+receipt+(file&&entries.some(e=>e.posted&&e.source===r.source&&e.date===r.date&&e.amount===Math.round((r.credit||r.debit)*100))?'<br><a href="'+esc(file)+'" target="_blank" rel="noopener noreferrer">Rekening koran · baris cocok</a>':''):p?esc(p.stage+' · '+p.project+(p.advance?' · '+p.advance:'')):esc(reasons.get(r)||refunds.get(r)||'Perlu verifikasi');
  return '<tr id="'+esc(r.source)+'"><td>'+esc(r.postedAt)+'</td><td>'+esc(r.description)+'<br>'+esc(r.reference)+'</td><td>'+money(r.debit)+'</td><td>'+money(r.credit)+'</td><td>'+money(r.balance)+'</td><td>'+label+pairs.join('')+
   (p&&owner&&!preview?start+hidden('key',r.key)+hidden('digest',await sha(JSON.stringify(p)))+(['pku-admin','pku-cash-return'].includes(p.kind)?'<p>Debit '+esc(p.debit)+' · Kredit '+esc(p.credit)+'</p>':'')+(p.kind==='pku-refund'?'<p>'+esc(p.reports[0].number)+' · '+esc(p.debit)+' → '+esc(p.credit)+' · realisasi '+money(p.realization.amount/100)+'</p>':'')+(p.kind==='pku-bank-statement'?'<p>Saving umum YG · Debit '+esc(p.debit)+' · Kredit '+esc(p.credit)+'</p><label>Tautan PDF rekening koran Pekanbaru<input name="statementProof" type="url" required></label>':'')+(p.internalTransfer?confirmPair(p):'')+(p.claimId?'<select name="treatment" required><option value="">Pilih akun debit KPB</option><option value="liability">Pelunasan utang penggantian biaya</option><option value="expense">Beban kegiatan program pertama kali</option></select>':'')+'<button name="action" value="post">'+(p.kind==='pku-cash-return'?'Bukukan pengembalian saja, PJUM tetap dalam pemeriksaan':p.kind==='pku-admin'?'Bukukan biaya admin ke Saving Umum YG':p.kind==='pku-refund'?'Bukukan pengembalian dan realisasi, tutup UM':p.link?'Tautkan tanpa jurnal baru':'Bukukan satu jurnal')+'</button></form>':'')+'</td></tr>';
 }));
 const year=Number(today().slice(0,4)),cut=year+'-01-01';
 const prior=rows.filter(r=>r.date<cut).at(-1);
 const next=rows.filter(r=>r.date>=cut);
 const delta=Math.round((Number(prior?.balance||0)+next.reduce((n,r)=>n+r.credit-r.debit,0)-Number(rows.at(-1)?.balance||0))*100);
 const carried=register.projects.flatMap(p=>p.requests).filter(u=>u.paid&&u.paymentDate&&u.paymentDate<cut&&u.outstanding>0);
 const book=entries.filter(e=>e.businessAccount||e.pkuKey).reduce((n,e)=>n+(e.debit.startsWith('1102.02 ')?e.amount:-e.amount),0)/100;
 return new Response(`<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Mandiri Pekanbaru · YG Finance</title>
 <style>body{font:16px/1.5 system-ui;color:#143e37;margin:4%}textarea{width:98%}td,th{padding:10px;text-align:left;border-bottom:1px solid #ccc}button{background:#125644;color:white;padding:10px;border:0;border-radius:6px;margin:6px 0}a{color:#15614c}</style>
 <a href="/finance/journal?view=rekonsiliasi-bank">← Rekonsiliasi Mandiri</a> · <a href="/finance/journal?view=buku-besar">Buku besar</a>
 <a href="/finance/bank">← Mutasi terpadu & lembar kas</a><h1>Mandiri Pekanbaru Nangka · 9894</h1>
 <p>1102.02 · Buku besar ${money(book)} · ${preview?'Pratinjau':'Register'} ${rows.length?money(rows.at(-1).balance):'belum tersedia'} · ${rows.filter(r=>!r.source).length} belum tertaut</p>
 ${owner&&!preview?`<details id="tahun" open><summary>Kontrol pergantian tahun · ${year-1} → ${year} WIB</summary>
 <p>Pekanbaru · Saldo terakhir sebelum Januari ${prior?money(prior.balance):'belum tersedia'} · Selisih urutan saldo ${prior&&next.length?money(delta/100):'menunggu mutasi'} · Selisih buku besar ${rows.length?money(Math.round((rows.at(-1).balance-book)*100)/100):'—'}</p>
 <p>UM tahun sebelumnya dengan saldo berjalan · ${carried.length} · ${money(carried.reduce((n,r)=>n+r.outstanding,0)/100)}. Periksa pengembalian yang masih menunggu persetujuan.</p>
 <a href="/finance/journal?view=buku-besar&dari=${year-1}-12-31&sampai=${year-1}-12-31">31 Desember</a> · <a href="/finance/journal?view=buku-besar&dari=${cut}&sampai=${cut}">1 Januari</a> · <a href="/finance/">Saving dan status proyek</a>
 <p>Periksa masa berlaku kontrak, perubahan gaji dan profil pajak ${year} sebelum pengajuan. Kontrol ini tidak membuat jurnal atau mengunci periode.</p></details>`:''}
 <p>Tempel enam kolom Mandiri berurutan dari setoran awal atau lanjutkan saldo terakhir. Mutasi baru diperiksa otomatis di <a href="/finance/bank#bukti">Lembar Kas</a>. Penyimpanan tidak membukukan jurnal. Untuk transfer internal, impor sisi Bintaro ke YG terlebih dahulu. Periksa kedua rekening dan referensi sebelum membukukan. Tidak ada pengiriman uang.</p>
 ${owner?(preview?start+hidden('account','9894')+hidden('digest',await sha(text))+'<textarea hidden name="statement">'+esc(text)+'</textarea><button name="action" value="import">Simpan '+(rows.length-state.rows.length)+' mutasi baru</button> <a href="'+path+'">Batal</a></form>':start+'<label>Empat angka terakhir rekening <input name="account" required maxlength="4" pattern="9894"></label><label>Mutasi Pekanbaru saja<textarea rows="5" required name="statement" placeholder="Tanggal dan jam | Uraian | Referensi | Debit | Kredit | Saldo"></textarea></label><button name="action" value="preview">Pratinjau</button></form>'):''}
 <div style="overflow:auto"><table><thead><tr><th>Tanggal</th><th>Uraian</th><th>Debit</th><th>Kredit</th><th>Saldo</th><th>Jurnal dan alokasi</th></tr></thead><tbody>${list.reverse().join('')}</tbody></table></div></html>`,
 {headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store'}});
}
