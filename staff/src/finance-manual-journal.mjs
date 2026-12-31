import {bankIdentity} from './finance-monthly-sources.mjs';
import {financeProject, readIntegratedFinance} from './finance-integration.mjs';

const prefix = 'journal_manual:';
const accounts = [
  '1102 · Bank',
  '1121 · Piutang lain-lain',
  '1141 · Beban dibayar di muka',
  '117 · Uang muka kegiatan',
  '2121 · Beban yang masih harus dibayar',
  '2131 · Pendapatan diterima di muka',
  '4111 · Hibah / donasi tanpa pembatasan',
  '4211 · Hibah / donasi dengan pembatasan',
  '4311 · Pendapatan bunga bank',
  '511 · Beban gaji',
  '5201 · Beban kegiatan program',
  '522 · Beban jasa profesional',
  '6101 · Biaya administrasi bank',
  'Deposit pajak',
  'Utang PPh 21',
  'Utang penggantian biaya',
];
const evidence = [['payment', 'Bukti pembayaran'], ['return', 'SPT'], ['receipt', 'BPE']];
const headers = {'Cache-Control': 'private, no-store'};

const bank = '1102 · Bank';
const historyKey = 'finance_bank_history_v1';
function eligible(rows, used) {
  const seen = new Set(), blocked = new Set(used);
  for (const row of rows) {
    const id = bankIdentity(row.id);
    if (seen.has(id)) blocked.add(id);
    seen.add(id);
  }
  return rows.filter(r => {
    const id = bankIdentity(r.id);
    return id && !blocked.has(id) && !r.dateIssue && r.date?.startsWith(id.slice(0,4)+'-') &&
      ((r.credit > 0 && r.debit === 0) || (r.debit > 0 && r.credit === 0)) &&
      Number.isSafeInteger(r.credit+r.debit) && (r.credit+r.debit)%100===0;
  });
}

export function manualJournalForm(projects, escape, rows=[], used=[]) {
  const choices = eligible(rows, used).map(r => {
    const id = bankIdentity(r.id);
    const label = [id, r.date, financeProject(r.project), r.credit ? 'Masuk' : 'Keluar',
      'Rp '+((r.credit+r.debit)/100).toLocaleString('id-ID'), r.description].join(' · ');
    return '<option value="'+id+'">'+escape(label)+'</option>';
  }).join('');
  const options = values => values.map(value => '<option>' + escape(value) + '</option>').join('');
  return adjustmentForm(projects,escape)+`<details><summary>Input jurnal manual</summary>
<form class="filter" method="post" action="/finance/journal/manual">
  <label>ID mutasi Mandiri<select name="bankId" style="max-width:100%"><option value="">Tanpa tautan mutasi</option>${choices}</select></label>
  <p>Untuk mutasi masuk, pilih Bank di debit. Untuk mutasi keluar, pilih Bank di kredit. Samakan tanggal, proyek dan nominal dengan mutasi.</p>
  <label>Tanggal transaksi<input required type="date" name="date"></label>
  <label>Proyek atau pos<select required name="project"><option value="">Pilih proyek atau pos</option>${options(projects)}</select></label>
  <label>Uraian<input required name="description" maxlength="220"></label>
  <label>Referensi unik<input required name="reference" maxlength="100"></label>
  <label>Akun debit<select required name="debit"><option value="">Pilih akun debit</option>${options(accounts)}</select></label>
  <label>Akun kredit<select required name="credit"><option value="">Pilih akun kredit</option>${options(accounts)}</select></label>
  <label>Jumlah debit dan kredit (Rp)<input required name="amount" type="number" min="1" max="9999999999999" step="1"></label>
  ${evidence.map(([key, label]) => `<label>Tautan ${label}<input type="url" name="${key}" maxlength="1500"></label>`).join('')}
  <button type="submit">Bukukan jurnal manual</button>
</form></details>`;
}

export async function readManualJournals(env) {
  const {results = []} = await env.DB.prepare(
    "SELECT setting_value FROM finance_settings WHERE setting_key GLOB 'journal_manual:*'"
  ).all();
  return results.map(({setting_value}) => JSON.parse(setting_value));
}

export async function postManualJournal(req, env, email,verifyCore) {
  const error = (message, status) => new Response(message, {status, headers});
  if (req.method !== 'POST') return error('Metode tidak didukung.', 405);
  if (!email || req.headers.get('Origin') !== new URL(req.url).origin) return error('Akses ditolak.', 403);

  const form = await req.formData().catch(() => null);
  if (!form) return error('Formulir jurnal tidak valid.', 400);
  const field = name => String(form.get(name) ?? '').trim();
  if(field('mode')==='adjustment')return postAdjustment(env,email,form,field,verifyCore);
  const date = field('date');
  const parsed = new Date(date + 'T00:00:00Z');
  const project = field('project');
  const stage = field('description');
  const reference = field('reference');
  const debit = field('debit');
  const credit = field('credit');
  if(project==='AK_CORE_2025'&&credit.startsWith('117 '))return error('Gunakan jurnal penyesuaian nonbank untuk penyelesaian Core Fund 2025.',409);
  const rupiah = field('amount');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsed.getTime()) ||
      parsed.toISOString().slice(0, 10) !== date || !stage || stage.length > 220 ||
      !reference || reference.length > 100 || !/^[1-9]\d{0,12}$/.test(rupiah) ||
      !accounts.includes(debit) || !accounts.includes(credit) || debit === credit) {
    return error('Lengkapi tanggal, uraian, referensi dan jumlah, serta pilih akun debit dan kredit yang berbeda.', 400);
  }
  const reports = [];
  for (const [key, label] of evidence) {
    const value = field(key);
    if (!value) continue;
    const url = URL.parse(value);
    if (value.length > 1500 || url?.protocol !== 'https:' || url.username || url.password) {
      return error('Tautan bukti harus berupa URL HTTPS yang valid.', 400);
    }
    reports.push({number: label, url: url.href});
  }
  const data = await readIntegratedFinance(env, undefined, {reconcileAdvances: false});
  if (!data.projects.some(item => item.id === project)) return error('Proyek atau pos tidak ditemukan.', 400);

  const key = prefix + reference.normalize('NFKC').toUpperCase();
  const entry = {date, project, stage, reference, debit, credit, amount: Number(rupiah) * 100, reports};
  const source = 'JV-M-' + crypto.randomUUID();
  const bankId = field('bankId');
  let target = key;
  if(!bankId && [debit,credit].includes('1102 · Bank'))return error('Pilih mutasi Mandiri untuk jurnal bank agar tidak dibukukan dua kali.',409);
  const args = [key];
  let guard = "NOT EXISTS (SELECT 1 FROM finance_settings WHERE setting_key GLOB 'journal_bank_posting:*' AND json_extract(setting_value,'$.manualKey')=?)";
  if (bankId) {
    const get = async k => (await env.DB.prepare('SELECT setting_value FROM finance_settings WHERE setting_key=?').bind(k).first())?.setting_value;
    const raw = await get(historyKey);
    const staff = JSON.parse(await get('journal_staff_repayments_2026_18_25') || '{}');
    const row = eligible(JSON.parse(raw || '{}').rows || [], (staff.rows || []).map(r=>bankIdentity(r.id)))
      .find(r=>bankIdentity(r.id)===bankId);
    if (!row || !bankId.startsWith(date.slice(0,4)+':') || row.date!==date || financeProject(row.project)!==project ||
        (row.credit ? debit : credit)!==bank || row.credit+row.debit!==entry.amount)
      return error('Periksa ID mutasi, tanggal, proyek, arah kas dan jumlah. Mutasi terbagi harus direkonsiliasi terpisah.',409);
    target = 'journal_bank_posting:'+bankId;
    Object.assign(entry,{kind:'manual-bank',manualKey:key,bankId,bankReference:row.reference || ''});
    guard += ` AND EXISTS (SELECT 1 FROM finance_settings WHERE setting_key=? AND setting_value=?)
      AND NOT EXISTS (SELECT 1 FROM finance_settings WHERE setting_key=?)
      AND NOT EXISTS (SELECT 1 FROM finance_settings WHERE setting_key GLOB 'journal_bank_note:*'
        AND json_extract(setting_value,'$.bankId')=? AND (json_type(setting_value,'$.parts')='array'
        OR json_extract(setting_value,'$.text') LIKE 'Setoran PJUM gabungan | %'))
      AND NOT EXISTS (SELECT 1 FROM finance_settings WHERE setting_key GLOB 'journal_manual:*'
        AND json_extract(setting_value,'$.date')=? AND json_extract(setting_value,'$.amount')=?
        AND json_extract(setting_value,?)='1102 · Bank')`;
    args.push(historyKey,raw,key,bankId,date,entry.amount,row.credit?'$.debit':'$.credit');
  }
  const insert = await env.DB.prepare(
    'INSERT INTO finance_settings (setting_key, setting_value) SELECT ?, ? WHERE '+guard+' ON CONFLICT(setting_key) DO NOTHING'
  ).bind(target, JSON.stringify({...entry, source, posted: true, postedAt: new Date().toISOString(), postedBy: email}), ...args).run();
  if (!insert.meta.changes) {
    const saved = await env.DB.prepare('SELECT setting_value FROM finance_settings WHERE setting_key=?').bind(target).first();
    if (!saved) return error('Mutasi atau referensi sudah digunakan, memiliki alokasi, atau register berubah. Periksa kembali jurnal.',409);
    const old = JSON.parse(saved.setting_value);
    if (!!old.bankId !== !!bankId || Object.keys(entry).some(name => JSON.stringify(entry[name]) !== JSON.stringify(old[name]))) {
      return error('Referensi sudah dipakai di jurnal lain. Periksa jurnal yang sudah dibukukan.', 409);
    }
    return redirect(old.source);
  }
  return redirect(source);
}

function redirect(source) {
  return new Response(null, {status: 303, headers: {
    ...headers, Location: '/finance/journal?view=jurnal&status=posted#' + encodeURIComponent(source),
  }});
}

const nonBank = [...accounts.filter(a=>a!==bank),
  '1201 · Aset tetap — biaya perolehan','1209 · Akumulasi penyusutan',
  '3101 · Aset neto tanpa pembatasan'];
const limit = 8;

function adjustmentForm(projects,escape) {
  const options=values=>values.map(v=>'<option>'+escape(v)+'</option>').join('');
  const lines=Array.from({length:limit},(_,i)=>`<fieldset style="min-width:0"><legend>Baris ${i+1}</legend>
    <label>Akun<select style="max-width:100%" name="a${i}"><option value="">Pilih akun</option>${options(nonBank)}</select></label>
    <label>Debit (Rp)<input type="number" min="1" step="1" name="d${i}"></label>
    <label>Kredit (Rp)<input type="number" min="1" step="1" name="c${i}"></label></fieldset>`).join('');
  return `<details><summary>Jurnal penyesuaian nonbank · sederhana atau majemuk</summary>
    <p>Gunakan satu referensi untuk satu dokumen. Isi satu sisi per baris dalam rupiah penuh. Kosongkan baris yang tidak dipakai.</p>
    <form method="post" action="/finance/journal/manual" class="filter">
    <input type="hidden" name="mode" value="adjustment">
    <label>Tanggal penyesuaian<input required type="date" name="date"></label>
    <label>Proyek<select required name="project"><option value="">Pilih proyek</option>${options(projects)}</select></label>
    <label>Nomor dokumen unik<input required name="reference" maxlength="80"></label>
    <label>Uraian dan dasar periode koreksi<input required name="description" maxlength="200"></label>
    <label>Tautan dokumen pendukung<input type="url" required name="payment" maxlength="1500"></label>
    ${lines}<button type="submit">Periksa jurnal tanpa membukukan</button></form></details>`;
}

// Match debits to credits once. Existing ledgers consume paired amounts in sen.
export function pairAdjustment(lines) {
  const dr=[],cr=[],seen=new Set();
  let debit=0,credit=0;
  for(const {account,d,c} of lines) {
    if(!account&&!d&&!c)continue;
    if(!nonBank.includes(account)||seen.has(account)||!!d===!!c||!/^[1-9]\d{0,12}$/.test(d||c))return null;
    seen.add(account);
    const amount=Number(d||c)*100;
    if(d){dr.push({account,amount});debit+=amount}
    else{cr.push({account,amount});credit+=amount}
  }
  if(!debit||debit!==credit||!Number.isSafeInteger(debit))return null;
  const pairs=[];
  while(dr.length&&cr.length){
    const a=dr[0],b=cr[0],amount=Math.min(a.amount,b.amount);
    pairs.push({debit:a.account,credit:b.account,amount});
    if(!(a.amount-=amount))dr.shift();
    if(!(b.amount-=amount))cr.shift();
  }
  return {pairs,total:debit};
}

async function postAdjustment(env,email,form,field,verifyCore) {
  const reject=(message,status=400)=>new Response(message,{status,headers});
  if(email.toLowerCase()!=='mulyadi@yayasangambut.org')return reject('Hanya Direktur.',403);
  for(const name of new Set(form.keys())){
    if(!/^(mode|date|project|reference|description|payment|review|confirm|[adc][0-7])$/.test(name)||form.getAll(name).length!==1)return reject('Format atau jumlah baris tidak sesuai.');
  }
  const date=field('date'),project=field('project'),reference=field('reference').normalize('NFKC').replace(/\s+/g,' ').toUpperCase();
  const stage=field('description'),url=URL.parse(field('payment'));
  const now=new Date(),today=new Date(now.getTime()+7*3600000).toISOString().slice(0,10);
  if(field('bankId')||field('debit')||field('credit')||!reference||reference.length>80||!stage||stage.length>200||
    !url||url.protocol!=='https:'||url.username||url.password||url.href.length>1500||
    !/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||
    date>today||date.slice(0,4)<'2026')return reject('Periksa tanggal periode aktif, referensi, uraian dan bukti HTTPS. Mutasi bank tidak diperbolehkan.');
  const lines=Array.from({length:limit},(_,i)=>({account:field('a'+i),d:field('d'+i),c:field('c'+i)}));
  const result=pairAdjustment(lines);
  if(!result)return reject('Debit dan kredit harus seimbang. Gunakan akun berbeda, satu sisi per baris, tanpa akun bank.');
  const {pairs,total}=result;
  const data=await readIntegratedFinance(env,undefined,{reconcileAdvances:false});
  if(!data.projects.some(p=>p.id===project))return reject('Proyek tidak ditemukan.');
  const year=date.slice(0,4);
  const openingKey='journal_opening_active:'+year;
  const hist=await env.DB.prepare('SELECT setting_value FROM finance_settings WHERE setting_key=?').bind(historyKey).first();
  const active=JSON.parse(hist?.setting_value||'null');
  if(String(active?.to||active?.closing?.asOf).slice(0,4)!==year)return reject('Gunakan tahun register aktif.',409);
  const opening=await env.DB.prepare('SELECT setting_value FROM finance_settings WHERE setting_key=?').bind(openingKey).first();
  if(!opening?.setting_value||String(JSON.parse(opening.setting_value).year)!==year)return reject('Saldo awal tahun belum aktif.',409);
  const core=project==='AK_CORE_2025'&&pairs.some(x=>x.credit.startsWith('117 '));
  if(core&&(total!==9999977000||pairs.some(x=>!x.credit.startsWith('117 '))||
    !pairs.some(x=>x.debit.startsWith('1201 ')&&x.amount===4305905000)||pairs.some(x=>!['1201','3101','5201','511','2121'].includes(x.debit.split(' ')[0]))))return reject('Periksa total PJUM dan nilai aset Core Fund. Penyelesaian parsial ditolak.',409);
  const canonical=JSON.stringify({date,project,reference,stage,url:url.href,pairs});
  const digest=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),v=>v.toString(16).padStart(2,'0')).join('');
  const token=await digest(canonical+opening.setting_value);
  if(!field('confirm')){
    const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
    const rp=v=>'Rp'+(v/100).toLocaleString('id-ID');
    const hidden=[...form].filter(([k])=>/^(mode|date|project|reference|description|payment|[adc][0-7])$/.test(k)).map(([k,v])=>`<input type="hidden" name="${k}" value="${esc(v)}">`).join('');
    return new Response(`<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Periksa jurnal nonbank</title>
    <main style="max-width:52rem;margin:auto;font:16px/1.6 system-ui;overflow-wrap:anywhere"><h1>Periksa jurnal nonbank</h1><b>Belum dibukukan</b>
    <p>${date} · ${esc(project)} · ${esc(reference)}</p><p>${esc(stage)}</p><a href="${esc(url.href)}" target="_blank" rel="noreferrer">Periksa bukti</a>
    <table style="width:100%;text-align:left"><tr><th>Akun</th><th>Debit</th><th>Kredit</th></tr>
    ${lines.filter(l=>l.account).map(l=>`<tr><td>${esc(l.account)}</td><td>${l.d?rp(Number(l.d)*100):'—'}</td><td>${l.c?rp(Number(l.c)*100):'—'}</td></tr>`).join('')}
    <tr><th>Total</th><th>${rp(total)}</th><th>${rp(total)}</th></tr></table>
    <p>Perubahan saldo bank Rp0.</p>
    ${core?'<p><strong>Core Fund 2025</strong> · Periksa dasar periode biaya dan penyusutan pada bukti koreksi. Jurnal ini hanya menyelesaikan UM. Pengakuan pendapatan dan penyusutan tidak dibukukan otomatis.</p>':''}<form method="post" action="/finance/journal/manual">${hidden}
    <label><input type="checkbox" required name="review" value="yes"> Saya sudah memeriksa periode, klasifikasi, bukti dan kemungkinan duplikasi.</label>
    <p><button name="confirm" value="${token}">Bukukan jurnal nonbank</button></p></form><a href="/finance/journal?view=jurnal">Batal dan kembali</a></main></html>`,{headers:{...headers,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"}});
  }
  if(field('confirm')!==token||field('review')!=='yes')return reject('Periksa ulang pratinjau.',409);
  if(core&&(year!=='2026'||!verifyCore||!await verifyCore(env)))return reject('Saldo akun 117 atau jurnal Core Fund berubah. Periksa kembali rekonsiliasi.',409);
  const group='JV-ADJ-'+crypto.randomUUID();
  const signature=await digest(JSON.stringify([year,project,lines.filter(x=>x.account).sort((a,b)=>a.account.localeCompare(b.account)),url.origin+url.pathname+url.search]));
  const records=pairs.map((pair,i)=>({date,project,reference,stage:'['+(i+1)+'/'+pairs.length+'] '+stage,...pair,source:group+'-'+(i+1),group,signature,
    kind:'adjustment',posted:true,postedBy:email,postedAt:now.toISOString(),reports:[{number:'Bukti penyesuaian',url:url.href}]}));
  // One INSERT statement, materialised guard and unique first key prevent partial or repeated groups.
  const sql=`WITH ok AS MATERIALIZED (
    SELECT 1 WHERE EXISTS(SELECT 1 FROM finance_settings WHERE setting_key=? AND setting_value=?)
    AND NOT EXISTS(SELECT 1 FROM finance_settings WHERE setting_key GLOB 'journal_manual:*'
      AND (setting_key=? OR json_extract(setting_value,'$.signature')=? OR
        (?=1 AND json_extract(setting_value,'$.project')='AK_CORE_2025' AND json_extract(setting_value,'$.credit') LIKE '117 %')))
    AND NOT EXISTS(SELECT 1 FROM finance_settings WHERE setting_key GLOB 'journal_bank_posting:*' AND json_extract(setting_value,'$.manualKey')=?))
    INSERT INTO finance_settings(setting_key,setting_value)
    SELECT CASE WHEN x.key=0 THEN ? ELSE 'journal_manual:'||json_extract(x.value,'$.source') END,x.value FROM ok,json_each(?) x`;
  const key=prefix+reference;
  const saved=await env.DB.prepare(sql).bind(openingKey,opening.setting_value,key,signature,Number(core),key,key,JSON.stringify(records)).run();
  if(saved.meta.changes!==records.length)return reject('Referensi atau bukti sudah dibukukan, atau saldo awal berubah. Periksa buku besar.',409);
  return redirect(records[0].source);
}
