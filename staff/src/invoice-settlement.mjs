const registerKey = 'finance_bank_history_v1';
const postingPrefix = 'journal_bank_posting:';
const receivable = 'Piutang usaha';
const prepaidTax = 'Pajak dibayar di muka · PPh 23';

export function settlementLines(record) {
  const common = {posted:true, project:record.project, advance:record.invoice,
    url:'/finance/invoices', bankReference:record.bankReference};
  const settlement = { ...common, date:record.date, credit:receivable };
  return [
    {...common, date:record.invoiceDate, source:'JV-TAG-'+record.invoiceId, stage:'Tagihan termin di muka',
      debit:receivable, credit:'2131 · Pendapatan diterima di muka', amount:record.gross},
    {...settlement, source:'JV-BANK-'+record.invoiceId, stage:'Pelunasan invoice', bankId:record.bankId,
      debit:'1102 · Bank', amount:record.net},
    {...settlement, source:'JV-PPH23-'+record.invoiceId, date:record.taxDate, stage:'Pemotongan PPh 23', debit:prepaidTax,
      amount:record.tax, reports:[{number:record.proof,url:record.proofUrl}]}
  ];
}

export async function postInvoiceSettlement(req, env, email) {
  const headers = {'Cache-Control':'private, no-store'};
  const error = (message,status) => new Response(message,{status,headers});
  if (req.method !== 'POST') return error('Metode tidak didukung.',405);
  if (!email || req.headers.get('Origin') !== new URL(req.url).origin) return error('Akses ditolak.',403);
  if (!req.headers.get('Content-Type')?.startsWith('application/x-www-form-urlencoded')) return error('Formulir tidak valid.',400);
  const form = new URLSearchParams(await req.text());
  const field = key => (form.get(key) || '').trim();
  const invoice = await env.DB.prepare("SELECT id,number,data,total,version FROM yg_invoices WHERE number=? AND status='issued'").bind(field('invoice')).first();
  if (!invoice) return error('Invoice final tidak ditemukan.',409);
  const data = JSON.parse(invoice.data);
  if (/^108[0-9]{6}9894$/.test(data.account)) return error('Invoice Pekanbaru Nangka tidak dapat dipasangkan ke mutasi Bintaro.',409);
  const proof = field('proof').toUpperCase(), proofUrl = URL.parse(field('proofUrl'));
  const taxDate = field('taxDate'), project = field('project');
  if ((data.currency ?? 'IDR') !== 'IDR' || data.withholding || data.vat || !/^\d+$/.test(field('tax')) ||
      !/^[A-Z0-9]{6,30}$/.test(proof) || !/^20\d\d-\d\d-\d\d$/.test(taxDate) ||
      !Number.isFinite(Date.parse(taxDate)) || new Date(taxDate).toISOString().slice(0,10)!==taxDate ||
      proofUrl?.origin !== 'https://drive.google.com' || !/^\/file\/d\/[\w-]+\/view$/.test(proofUrl.pathname) ||
      !project || project.length>100 || field('basis')!=='advance') return error('Periksa invoice, dasar tagihan dan bukti potong.',400);
  const raw = (await env.DB.prepare('SELECT setting_value FROM finance_settings WHERE setting_key=?').bind(registerKey).first())?.setting_value;
  const rows = raw ? JSON.parse(raw).rows : [];
  const identity = id => /^20\d{2}:\d+(?::\d+)?$/.test(id) ? id.split(':').slice(0,2).join(':') : null;
  const bankId = field('bankId'), bankKey = identity(bankId);
  const matches = bankKey ? rows.filter(row=>identity(row.id)===bankKey) : [];
  const bank = matches[0], tax = Number(field('tax'))*100, gross = invoice.total*100;
  if (matches.length!==1 || bank.id!==bankId || bank.dateIssue || !bank.date || bank.debit!==0 ||
      !(bank.credit>0) || !Number.isSafeInteger(tax) || tax<=0 || bank.credit+tax!==gross ||
      data.date>bank.date || taxDate<data.date || taxDate>bank.date) return error('Mutasi, tanggal atau nominal tidak cocok.',409);
  const key = postingPrefix+bankKey;
  const record = {kind:'invoice-settlement',invoiceId:invoice.id,invoice:invoice.number,invoiceDate:data.date,
    project,proof,proofUrl:proofUrl.href,taxDate,bankId,bankReference:bank.reference || '',date:bank.date,
    gross,net:bank.credit,tax,postedBy:email,postedAt:new Date().toISOString()};
  const result = await env.DB.prepare(`
    INSERT INTO finance_settings(setting_key,setting_value)
    SELECT ?,? WHERE EXISTS(SELECT 1 FROM finance_settings WHERE setting_key=? AND setting_value=?)
    AND EXISTS(SELECT 1 FROM yg_invoices WHERE id=? AND version=? AND status='issued')
    AND NOT EXISTS(SELECT 1 FROM finance_settings WHERE setting_key GLOB 'journal_bank_posting:*'
      AND (json_extract(setting_value,'$.invoiceId')=? OR json_extract(setting_value,'$.proof')=?))
    AND NOT EXISTS(SELECT 1 FROM finance_settings s,json_each(s.setting_value,'$.rows') r
      WHERE s.setting_key='journal_staff_repayments_2026_18_25' AND
      (json_extract(r.value,'$.id')=? OR json_extract(r.value,'$.id') GLOB ?))
    ON CONFLICT(setting_key) DO NOTHING`).bind(key,JSON.stringify(record),registerKey,raw,invoice.id,invoice.version,
      invoice.id,proof,bankKey,bankKey+':*').run();
  if (!result.meta.changes) return error('Invoice, bukti potong atau mutasi sudah digunakan, atau sumber telah berubah.',409);
  return new Response(null,{status:303,headers:{...headers,Location:'/finance/journal?view=jurnal&status=posted'}});
}

export function settlementPanel(records, year, canPost, escape, money, statements) {
  const credits = records.filter(row=>row.taxDate.slice(0,4)===year);
  const total = credits.reduce((sum,row)=>sum+row.tax,0);
  return `<section><h2>Kredit PPh 23 untuk PPh Badan ${escape(year)}</h2>
    <p>Total kredit dari pelunasan invoice: ${money(total)}</p>
    <ul>${credits.map(row=>`<li>${escape(row.invoice)} · ${escape(row.taxDate)} · <a href="${escape(row.proofUrl)}">${escape(row.proof)}</a> · ${money(row.tax)}</li>`).join('')}</ul>
    ${canPost ? `<details><summary>Bukukan pelunasan termin di muka</summary>
      <form method="post" action="/finance/journal/invoice-settlement"><label>Nomor invoice final <input required name="invoice"></label>
      <label>Proyek <input required name="project"></label><label>Mutasi masuk <select required name="bankId"><option value="">Pilih penerimaan bank</option>${statements.filter(row=>row.credit>0 && !row.debit && !row.dateIssue).map(row=>`<option value="${escape(row.id)}">${escape(row.date)} · ${escape(row.description)} · ${money(row.credit)}</option>`).join('')}</select></label>
      <label>Nomor bukti potong <input required name="proof"></label><label>Tanggal bukti potong <input type="date" required name="taxDate"></label>
      <label>PPh 23 (Rp) <input type="number" min="1" step="1" required name="tax"></label>
      <label>Tautan bukti di Drive <input type="url" required name="proofUrl"></label>
      <label><input type="checkbox" required name="basis" value="advance">Termin di muka. Piutang, penerimaan, dan potongan ini belum dijurnal.</label>
      <button>Bukukan tagihan dan pelunasan</button></form></details>` : ''}</section>`;
}
