import {officialClaimSQL,syncClaims,claimCopy,claimName} from './report-archive.mjs';
import {advanceAccess, advanceFinance} from './advances.mjs';
import {reviewMessageId,sendExpenseClaimEmails} from './pjum-review-email.mjs';
import {financeOwner} from './finance-access.mjs';
import {fail, now} from './core.mjs';
import {readAdvanceWorkbook} from './pjum-excel.mjs';
import {PDFDocument} from 'pdf-lib';

const path = '/finance/advances/claims';
const maxFileSize = 5 * 1024 * 1024;
const attachmentTypes = {
  workbook: {label: 'Excel klaim', extension: '.xlsx', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'},
  receipts: {label: 'PDF kuitansi', extension: '.pdf', mime: 'application/pdf'}
};
const statuses = {
  submitted: 'Menunggu pemeriksaan',
  reviewed: 'Menunggu persetujuan',
  approved: 'Menunggu pembayaran',
  paid: 'Dibayar',
  returned: 'Dikembalikan',
  withdrawn: 'Ditarik'
};
const currency = new Intl.NumberFormat('id-ID', {style: 'currency', currency: 'IDR', maximumFractionDigits: 0});
const official=officialClaimSQL('yg_expense_claims');
const claimLabel = row => row.claim_number === null ? `Arsip ${row.id}` : `KPB ${row.official}`;
const jakartaDate = new Intl.DateTimeFormat('sv-SE', {timeZone: 'Asia/Jakarta'});
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);
const query = (env, sql, ...args) => env.DB.prepare(sql).bind(...args);

function field(form, name, limit, required = true) {
  const raw = form.get(name);
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (value.length > limit || (required && !value)) fail(400, 'Lengkapi isian klaim sesuai batas yang tersedia.');
  return value;
}

function pastDate(value) {
  if (!/^20\d\d-\d\d-\d\d$/.test(value) || !Number.isFinite(Date.parse(value))
      || new Date(value).toISOString().slice(0, 10) !== value || value > jakartaDate.format(new Date())) {
    fail(400, 'Gunakan tanggal pembayaran yang valid dan sudah terjadi.');
  }
  return value;
}

function driveLink(form, name, required = true) {
  const value = field(form, name, 1000, required);
  if (!value) return null;
  let url;
  try { url = new URL(value); } catch { fail(400, 'Gunakan tautan dokumen Google Drive yang valid.'); }
  if (url.origin !== 'https://drive.google.com' || url.username || url.password) {
    fail(400, 'Gunakan tautan dokumen Google Drive yang valid.');
  }
  return url.href;
}

function attachmentFields() {
  return Object.entries(attachmentTypes).map(([kind, {label, extension}]) =>
    `<label>${label}<input name="${kind}" type="file" accept="${extension}" required></label>`).join('');
}

async function claimAttachments(env, form, save, types = attachmentTypes) {
  const files = {};
  for (const [kind, {label, extension, mime}] of Object.entries(types)) {
    const file = form.get(kind);
    if (!(file instanceof File) || !file.size || !file.name.toLowerCase().endsWith(extension)) {
      fail(400, `Unggah ${label} dalam format ${extension}.`);
    }
    if (file.size > maxFileSize) fail(413, `${label} maksimal 5 MB.`);
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (kind === 'workbook') {
      const {sheets, readSheet} = readAdvanceWorkbook(bytes);
      if (!sheets.length || !readSheet(sheets[0]).size) fail(400, 'Excel klaim kosong atau tidak valid.');
    } else {
      if (new TextDecoder().decode(bytes.slice(0, 5)) !== '%PDF-') fail(400, 'PDF kuitansi tidak valid.');
      let pages = 0;
      try { pages = (await PDFDocument.load(bytes, {updateMetadata: false})).getPageCount(); } catch {}
      if (!pages) fail(400, 'PDF kuitansi tidak dapat dibaca atau tidak memiliki halaman.');
    }
    const filename = file.name.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 180);
    files[kind] = {bytes, filename, mime, ...(kind==='workbook'?{archiveV1:true}:{}), key: `expense-claims/${crypto.randomUUID()}${extension}`};
  }
  if (!env.MEDIA) fail(503, 'Penyimpanan lampiran belum tersedia.');
  const stored = [];
  try {
    for (const [kind, {bytes, ...file}] of Object.entries(files)) {
      await env.MEDIA.put(file.key, bytes, {httpMetadata: {contentType: file.mime}});
      stored.push(file.key);
      files[kind] = file;
    }
    return await save(JSON.stringify(files));
  } catch (error) {
    await Promise.allSettled(stored.map(key => env.MEDIA.delete(key)));
    throw error;
  }
}

async function addLegacyAttachments(env, user, form, id) {
  const email = user.email.toLowerCase();
  const eligible = await query(env, `SELECT id FROM yg_expense_claims
    WHERE id=? AND applicant_email=? AND status='submitted' AND attachments IS NULL`, id, email).first();
  if (!eligible) fail(409, 'Lampiran hanya dapat ditambahkan oleh pengaju saat klaim menunggu pemeriksaan.');
  await claimAttachments(env, form, async attachments => {
    const result = await query(env, `UPDATE yg_expense_claims SET attachments=?
      WHERE id=? AND applicant_email=? AND status='submitted' AND attachments IS NULL`, attachments, id, email).run();
    if (!result.meta.changes) fail(409, 'Klaim telah berubah. Muat ulang sebelum menambahkan lampiran.');
  });
}

async function createClaim(env, user, form) {
  const amount = Number(field(form, 'amount', 11));
  if (!Number.isSafeInteger(amount) || amount < 1 || amount > 10_000_000_000) {
    fail(400, 'Nominal klaim harus rupiah bulat antara Rp1 dan Rp10 miliar.');
  }
  const source=reviewMessageId(field(form,'source_email_id',500,false));
  if(source===null)fail(400,'Periksa ID pesan Gmail KPB asli.');
  if(source&&!financeOwner(user))fail(403,'Hanya Direktur dapat menautkan arsip Gmail.');
  const sender=field(form,'source_sender',150,false).toLowerCase();
  const name=field(form,'source_name',150,false);
  if((sender||name)&&(!source||!name||!/^[-a-z0-9._]+@yayasangambut\.org$/.test(sender)||sender==='rienaprasiddha@yayasangambut.org'))fail(400,'Periksa pesan, nama dan alamat pengaju. Klaim Finance diajukan dari akun Finance.');
  const values = [sender||user.email.toLowerCase(), name||user.name||user.email, field(form, 'title', 200),
    field(form, 'allocation', 160), pastDate(field(form, 'expense_date', 10)), amount,
    field(form, 'expense_reference', 160), now()];
  return claimAttachments(env, form, async attachments => {
    const create = query(env, `INSERT INTO yg_expense_claims
      (applicant_email, applicant_name, title, allocation, expense_date, amount, expense_reference,
       evidence_url, submitted_at, attachments, claim_number)
      SELECT ?, ?, ?, ?, ?, ?, ?, '', ?, ?,
        (SELECT COALESCE(MAX(claim_number), 0) + 1 FROM yg_expense_claims)
      WHERE ?='' OR NOT EXISTS (SELECT 1 FROM yg_expense_claim_emails WHERE json_extract(payload,'$.sourceEmailId')=?)
      ON CONFLICT DO NOTHING`, ...values, JSON.stringify({...JSON.parse(attachments),annual:true}),source,source);
    const reviewer = advanceFinance(user) ? env.ADMIN_EMAIL || 'mulyadi@yayasangambut.org' : 'rienaprasiddha@yayasangambut.org';
    const queue = query(env, `INSERT INTO yg_expense_claim_emails (id, request_id, payload, next_attempt_at)
      SELECT 'kpb:' || id || ':submit', id, json_object(
        'action', ?, 'notificationKey', 'kpb:' || id || ':submit',
        ${source?"'sourceEmailId', ?, 'kind','KPB','channel','email','recordedBy', ?,":''}
        'requestId', id, 'recipient', ?, 'number', 'KPB ' || (${official}), 'filename','KPB_'||replace((${official}),'/','_')||'.xlsx',
        'amount', amount, 'actor', applicant_email, 'decision', 'submit'), submitted_at
      FROM yg_expense_claims WHERE id=last_insert_rowid() AND changes()>0`,source?'notifyEmailReview':'sendExpenseClaimUpdate',...(source?[source,user.email]:[]),reviewer);
    const [result] = await env.DB.batch([create, queue]);
    if (!result.meta.changes) fail(409, source?'Pesan atau referensi KPB sudah terdaftar.':'Referensi pembayaran pribadi ini sudah tercatat pada klaim aktif Anda.');
    return result.meta.last_row_id;
  });
}

function availableActions(row, user) {
  const finance = advanceFinance(user);
  const director = financeOwner(user);
  const own = row.applicant_email === user.email.toLowerCase();
  const actions = [];
  if (row.status === 'submitted' && own) actions.push('withdraw');
  if (row.status === 'submitted' && finance && !own) actions.push('review', 'return');
  if (row.status === 'submitted' && director && !own && row.applicant_email === 'rienaprasiddha@yayasangambut.org') {
    actions.push('review', 'return');
  }
  if (row.status === 'reviewed' && director) actions.push('approve', 'return');
  if (row.status === 'approved' && (finance || director)) actions.push('pay');
  return actions;
}

function canRevise(row, user, files) {
  return row.status === 'withdrawn' && row.claim_number > 0 &&
    row.applicant_email === user.email.toLowerCase() && !row.payment_date &&
    !row.reviewed_at && !row.approved_at && files.workbook?.key && files.receipts?.key;
}

function revisionForms(row, user, files) {
  if (!canRevise(row,user,files)) return '';
  const revision = files.revision;
  const version = escape(revision?.version || row.closed_at);
  const url = path + '/' + row.id;
  return `<section aria-label="Revisi klaim"><h3>Edit dan Ajukan Ulang ${claimLabel(row)}</h3>
    <p>Nomor, nominal dan PDF kuitansi tetap. Menyimpan Excel tidak mengirim email.</p>
    ${revision ? `<p><strong>Revisi tersimpan · belum diajukan</strong> · <a href="${url}/files/revision">Unduh Excel revisi ${claimLabel(row)}</a></p>` : ''}
    <form method="post" enctype="multipart/form-data" action="${url}">
      <input type="hidden" name="action" value="saveRevision">
      <input type="hidden" name="version" value="${version}">
      <label>Excel revisi (.xlsx, maksimal 5 MB)<input name="workbook" type="file" required accept=".xlsx"></label>
      <button type="submit">Simpan revisi tanpa mengirim</button>
    </form>
    ${revision ? `<details><summary>Ajukan ulang ${claimLabel(row)}</summary>
      <form method="post" action="${url}">
      <input type="hidden" name="action" value="resubmit">
      <input type="hidden" name="version" value="${version}">
      <label><input type="checkbox" name="confirm" value="yes" required> Saya sudah memeriksa Excel dan setuju mengirim email pemeriksaan.</label>
      <button type="submit">Kirim ulang untuk pemeriksaan</button></form></details>` : ''}
  </section>`;
}

async function reviseClaim(env,user,form,row,ctx) {
  const files = JSON.parse(row.attachments || '{}');
  if (!canRevise(row,user,files)) fail(403,'Klaim ini tidak dapat direvisi.');
  const previous = files.revision;
  if (!form.get('version') || form.get('version') !== (previous?.version || row.closed_at))
    fail(409,'Versi berubah. Muat ulang rincian klaim.');
  const email = row.applicant_email, at = now(), id = row.id;
  const guard = `WHERE id=? AND status='withdrawn' AND applicant_email=? AND attachments=? AND closed_at=?
    AND payment_date IS NULL AND reviewed_at IS NULL AND approved_at IS NULL`;
  const args = [id,email,row.attachments,row.closed_at];
  files.firstSubmittedAt ||= row.submitted_at;
  files.officialNumber = row.official;
  const history = files.revisionHistory ||= [];
  if (form.get('action') === 'saveRevision') {
    const upload = form.get('workbook');
    if (!(upload instanceof File) || upload.size>maxFileSize || !upload.size) fail(400,'Periksa Excel revisi.');
    const bytes = new Uint8Array(await upload.arrayBuffer());
    const book = readAdvanceWorkbook(bytes,true);
    if (!book.sheets.length) fail(400,'Excel kosong.');
    const cells = book.readSheet(book.sheets[0]);
    const total = [...cells].find(([,value])=>/^TOTAL (KLAIM|REALISASI|DIBAYAR)/i.test(String(value).trim()));
    if (!total || !['I','J'].some(col=>Number(cells.get(col+total[0].replace(/\D/g,'')))===row.amount))
      fail(400,'Total Excel harus sama dengan nominal klaim. Hitung ulang dan simpan Excel.');
    const number = String(cells.get('C11') || '') + ' ' + String(cells.get('B9') || '');
    const stated = number.match(/KPB\s*(\d+(?:\s*\/\s*\d{4})?)/i);
    if (stated && stated[1].replace(/\s/g,'')!==String(row.official)) fail(409,'Nomor KPB berbeda.');
    claimCopy(bytes,row.official);
    const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).join('.');
    if (previous?.digest===digest) fail(409,'Excel yang sama sudah tersimpan.');
    return claimAttachments(env,form,async raw=>{
      const workbook = JSON.parse(raw).workbook;
      files.revision = {workbook, digest, version:crypto.randomUUID(), at};
      history.push({event:'Revisi Excel disimpan', actor:email, at, workbook:workbook.key});
      const result = await query(env,'UPDATE yg_expense_claims SET attachments=? '+guard,JSON.stringify(files),...args).run();
      if (!result.meta.changes) fail(409,'Revisi sudah berubah.');
    },{workbook:attachmentTypes.workbook});
  }
  if (!previous || form.get('confirm')!=='yes') fail(400,'Periksa dan konfirmasi pengajuan ulang.');
  const key = 'kpb:'+id+':submit:'+previous.version;
  const recipient = advanceFinance(user) ? env.ADMIN_EMAIL || 'mulyadi@yayasangambut.org' : 'rienaprasiddha@yayasangambut.org';
  const payload = {action:'sendExpenseClaimUpdate',notificationKey:key,requestId:id,recipient,
    number:claimLabel(row),filename:claimName(row.official),amount:row.amount,actor:email,decision:'submit'};
  history.push({event:'Pengajuan sebelumnya',actor:email,at:row.submitted_at,workbook:files.workbook.key},
    {event:'Ditarik',actor:row.closed_by,at:row.closed_at});
  files.workbook = {...previous.workbook, revisionId:previous.version, priorKey:files.workbook.key};
  delete files.revision;
  const [res] = await env.DB.batch([
    query(env,`UPDATE OR IGNORE yg_expense_claims SET attachments=?,status='submitted',submitted_at=?,closed_by=NULL,closed_at=NULL `+guard+
      ` AND NOT EXISTS (SELECT 1 FROM yg_expense_claims other WHERE other.id<>? AND other.status NOT IN ('withdrawn','returned')
        AND other.applicant_email=? AND other.amount=? AND other.expense_date=? AND other.allocation=?)`,
      JSON.stringify(files),at,...args,id,email,row.amount,row.expense_date,row.allocation),
    query(env,'INSERT INTO yg_expense_claim_emails(id,request_id,payload,next_attempt_at) SELECT ?,?,?,? WHERE changes()>0',key,id,JSON.stringify(payload),at)
  ]);
  if (!res.meta.changes) fail(409,'Klaim sudah berubah atau ada klaim aktif yang sama.');
  if(ctx) {
    ctx.waitUntil(sendExpenseClaimEmails(env,id));

  }
}

async function changeClaim(env, user, form, id, ctx) {
  const email = user.email.toLowerCase();
  const row = await query(env, 'SELECT *, '+official+' AS official FROM yg_expense_claims WHERE id=?', id).first();
  if (!row || (row.applicant_email !== email && !advanceFinance(user) && !financeOwner(user))) {
    fail(404, 'Klaim tidak ditemukan.');
  }
  const action = form.get('action');
  if (action === 'saveRevision' || action === 'resubmit') return reviseClaim(env,user,form,row,ctx);
  if (!availableActions(row, user).includes(action)) fail(409, 'Tindakan ini tidak tersedia untuk status klaim saat ini.');
  const at = now();
  let update;
  switch (action) {
    case 'review':
      update = ["status='reviewed', reviewed_by=?, reviewed_at=?", email, at];
      break;
    case 'approve':
      update = ["status='approved', approved_by=?, approved_at=?", email, at];
      break;
    case 'return':
      update = ["status='returned', closed_by=?, closed_at=?, return_reason=?", email, at, field(form, 'reason', 1000)];
      break;
    case 'withdraw':
      update = ["status='withdrawn', closed_by=?, closed_at=?", email, at];
      break;
    case 'pay': {
      const paid = pastDate(field(form, 'payment_date', 10));
      if (paid < row.expense_date) fail(400, 'Tanggal penggantian mendahului pembayaran pribadi.');
      const proof = form.get('payment');
      const other = field(form, 'partner', 15, false);
      const account=field(form,'payment_account',3,false);
      if(account==='PKU'&&other)fail(409,'Gunakan satu bukti per KPB Pekanbaru untuk pencocokan mutasi.');
      const {paymentRef}=await import('./pku-ledger.mjs');
      const paidRef=paymentRef(account,field(form,'payment_reference',other||proof?.size?130:160));
      if (other || proof?.size) {
        if (field(form, 'payment_url', 1000, false)) fail(400, 'Pilih PDF atau tautan saja.');
        const ref = paidRef;
        if (other && !/^[1-9][0-9]*$/.test(other)) fail(400, "Nomor klaim tidak valid.");
        const pair = other && await query(env, "SELECT *, "+official+" AS official FROM yg_expense_claims WHERE id=? AND status='approved' AND applicant_email=?",
          Number(other), row.applicant_email).first();
        if (other && (!pair || pair.id === id || paid < pair.expense_date ||
            Number(field(form, 'combined_total', 15)) !== row.amount + pair.amount)) {
          fail(409, 'Periksa kembali penerima, tanggal, status dan total gabungan.');
        }
        const second = pair ? pair.id : id;
        const count = pair ? 2 : 1;
        // One statement guards both rows. Keep the original reference unique on the primary row.
        return claimAttachments(env, form, async raw => {
          const file = JSON.parse(raw).payment;
          const saved = await query(env, `UPDATE yg_expense_claims SET status='paid', closed_by=?, closed_at=?,
            payment_date=?, payment_reference=CASE WHEN id=? THEN ? ELSE ? END,
            payment_url=? || id || '/files/payment',
            attachments=json_set(coalesce(attachments,'{}'),'$.payment',json(?))
            WHERE id IN (?,?) AND status='approved' AND
            (SELECT count(*) FROM yg_expense_claims WHERE id IN (?,?) AND status='approved'
              AND applicant_email=? AND expense_date<=?)=?
            AND NOT EXISTS(SELECT 1 FROM yg_expense_claims WHERE status='paid' AND payment_date=?
              AND payment_reference IN (?,?))`,
            email, at, paid, id, ref, ref+' / KPB '+pair?.official, path+'/',
            JSON.stringify({...file, reference:ref, claims:pair?[id,second]:[id]}),
            id, second, id, second, row.applicant_email, paid, count,
            paid, ref, pair ? ref+' / KPB '+pair.official : ref).run();
          if (![count, 2 * count].includes(saved.meta.changes)) fail(409, 'Status berubah atau resi sudah tercatat.');
        }, {payment: {...attachmentTypes.receipts, label:'Bukti pencairan'}});
      }
      update = ["status='paid', closed_by=?, closed_at=?, payment_date=?, payment_reference=?, payment_url=?",
        email, at, paid, paidRef, driveLink(form, 'payment_url')];
      break;
    }
  }
  const [columns, ...values] = update;
  const write = query(env, `UPDATE OR IGNORE yg_expense_claims SET ${columns} WHERE id=? AND status=?`,
    ...values, id, row.status);
  const notify = action === 'approve' || action === 'review' || action === 'return';
  let result;
  if (notify) {
    const payload = {
      action: 'sendExpenseClaimUpdate',
      notificationKey: `kpb:${id}:${action}`,
      requestId: id,
      recipient: action === 'approve' ? 'rienaprasiddha@yayasangambut.org' : action === 'review' ? env.ADMIN_EMAIL || 'mulyadi@yayasangambut.org' : row.applicant_email,
      number: claimLabel(row),
      amount: row.amount,
      actor: email,
      decision: action,
      note: action === 'return' ? values.at(-1) : ''
    };
    [result] = await env.DB.batch([write, query(env, `INSERT INTO yg_expense_claim_emails
      (id, request_id, payload, next_attempt_at) SELECT ?, ?, ?, ? WHERE changes()>0`,
      payload.notificationKey, id, JSON.stringify(payload), at)]);
  } else {
    result = await write.run();
  }
  if (!result.meta.changes) fail(409, 'Status klaim sudah berubah atau referensi transfer penggantian sudah digunakan.');
  if (notify && ctx) ctx.waitUntil(sendExpenseClaimEmails(env, id));

}

function actionForms(row, user, rows) {
  const labels = {review: 'Selesai diperiksa', approve: 'Setujui klaim', return: 'Kembalikan klaim',
    withdraw: 'Tarik klaim', pay: 'Catat pembayaran'};
  return availableActions(row, user).map(action => {
    const fields = action === 'return'
      ? '<label>Alasan pengembalian<textarea name="reason" maxlength="1000" required></textarea></label>'
      : action === 'pay'
        ? `<p>Catat transfer yang sudah dilakukan sebesar ${currency.format(row.amount)}.</p>
          <label>Rekening pencairan KPB<select name="payment_account"><option value="BTR">Mandiri Bintaro · 8440</option><option value="PKU">Mandiri Pekanbaru Nangka · 9894</option></select></label><div class="grid"><label>Tanggal transfer<input name="payment_date" type="date" required></label>
          <label>Referensi transfer Yayasan<input name="payment_reference" maxlength="160" required></label></div>
          <label>Bukti pencairan PDF (maks. 5 MB)<input type="file" name="payment" accept=".pdf"></label>
          <label>Atau tautan Drive untuk satu klaim<input name="payment_url" type="url" maxlength="1000"></label>
          <label>Gabungkan dengan klaim penerima yang sama (wajib PDF)<select name="partner">
          <option value="">Hanya klaim ini</option>
          ${rows.filter(r=>r.status==='approved' && r.id!==row.id && r.applicant_email===row.applicant_email)
            .map(r=>`<option value="${r.id}">${claimLabel(r)} · ${escape(r.title)} · Total ${currency.format(row.amount+r.amount)}</option>`).join('')}
          </select></label><label>Total pada resi jika digabung (Rp)<input type="number" name="combined_total" min="1"></label>`
        : '';
    return `<form method="post" enctype="multipart/form-data" action="${path}/${row.id}">
      <input type="hidden" name="action" value="${action}">${fields}
      <button type="submit"${action === 'return' || action === 'withdraw' ? ' class="secondary"' : ''}>${labels[action]}</button>
    </form>`;
  }).join('');
}

function claimDetail(row, user, rows) {
  if (!row) return '<p>Pilih nomor klaim untuk melihat rincian.</p>';
  const steps = [
    ['Diajukan', row.applicant_email, row.submitted_at],
    ['Diperiksa', row.reviewed_by, row.reviewed_at],
    ['Disetujui', row.approved_by, row.approved_at],
    [statuses[row.status], row.closed_by, row.closed_at]
  ].filter(([, actor]) => actor);
  const time = new Intl.DateTimeFormat('id-ID', {timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short'});
  const attachments = JSON.parse(row.attachments || '{}');
  const hasAttachments = Boolean(attachments.workbook && attachments.receipts);
  const canAttach = !row.attachments && row.status === 'submitted' && row.applicant_email === user.email.toLowerCase();
  const reviewing = availableActions(row, user).includes('review');
  const actions = '<div class="actions">' + actionForms(row, user, rows) + '</div>';
  const aprilDayunEvidence = row.id === 3 && row.claim_number === 2 && row.status === 'paid' &&
    row.amount === 27_334_000 && row.payment_date === '2026-12-21' &&
    row.payment_reference === '2612211642964005036';
  return `<h2>Klaim ${claimLabel(row)} · ${escape(row.title)}</h2>
    ${attachments.workbook && !attachments.workbook.revisionId && row.official!==row.claim_number && !attachments.annual && row.claim_number ? '<p>Nomor sebelumnya: KPB '+row.claim_number+'</p>':''}
    <p>${escape(row.applicant_name)} · ${escape(row.allocation)} · ${statuses[row.status]}</p>
    <p>Pembayaran pribadi ${row.expense_date} · ${reviewing && hasAttachments ? '' : escape(row.expense_reference) + ' · '}<strong>${currency.format(row.amount)}</strong></p>
    <ul>${Object.entries(attachmentTypes).filter(([kind]) => attachments[kind]).map(([kind, {label}]) =>
      `<li><a href="${path}/${row.id}/files/${kind}${kind==='workbook'&&row.primaryExcel?'?primary=1':''}">${label} · ${escape(kind==='workbook'&&attachments[kind].archiveV1&&row.claim_number?claimName(row.official):attachments[kind].filename)}</a></li>`).join('')}
    ${!hasAttachments && row.evidence_url ? `<li><a href="${escape(row.evidence_url)}" rel="noreferrer">Bukti pembayaran pribadi</a></li>` : ''}
    ${!hasAttachments && row.supporting_url ? `<li><a href="${escape(row.supporting_url)}" rel="noreferrer">Dokumen pendukung</a></li>` : ''}
    ${row.payment_url ? `<li><a href="${escape(row.payment_url)}" rel="noreferrer">Bukti transfer Yayasan</a> ·
      ${row.payment_date} · ${escape(row.payment_reference)}</li>` : ''}
    ${aprilDayunEvidence ? `
      <li><a href="/finance/journal?view=rekonsiliasi-bank&amp;mutasi=semua&amp;catatan=2026%3A159#mutasi-2026:159">Mutasi Mandiri 2026:159 · cek 699042</a></li>` : ''}</ul>
    ${row.return_reason ? `<p>Alasan pengembalian: ${escape(row.return_reason)}</p>` : ''}
    ${canAttach ? `<form method="post" enctype="multipart/form-data" action="${path}/${row.id}">
      <input type="hidden" name="action" value="attach">
      <div class="grid">${attachmentFields()}</div>
      <p>Unggah Excel klaim dan satu PDF sesuai urutan nomor kuitansi. Maksimal 5 MB per file.</p>
      <button type="submit">Tambahkan lampiran</button></form>` : ''}
    ${reviewing && hasAttachments ? '<p>Mohon cocokkan rincian dan nominal di Excel dengan kuitansi.</p>' + actions +
      '<details><summary>Referensi asli pengaju</summary><p>' + escape(row.expense_reference) + '</p></details>' : ''}
    ${revisionForms(row,user,attachments)}
    ${(attachments.revisionHistory||[]).map(item=>'<p>'+escape(item.event)+' · '+escape(item.actor)+' · '+time.format(new Date(item.at))+' WIB</p>').join('')}
    <h3>Riwayat</h3><ol>${steps.map(([label, actor, date]) =>
      `<li>${label} · ${escape(actor)} · ${time.format(new Date(date))} WIB</li>`).join('')}</ol>
    ${reviewing && hasAttachments ? '' : actions}`;
}

function page(rows, selected, user) {
  // Reuse the exact permission-filtered list; the selected detail is not a second claim.
  const cards = ['submitted','reviewed','approved','paid'].map(state=>{
    const group=rows.filter(row=>row.status===state);
    return `<article data-stage="${state}"><span>${statuses[state]}</span><strong>${currency.format(group.reduce((total,row)=>total+Number(row.amount),0))}</strong><small>${group.length} klaim</small></article>`;
  }).join('');
  return `<!doctype html><html lang="id"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Penggantian Biaya · YG Finance</title><link rel="stylesheet" href="/advances.css"></head><body>
    <header><a class="brand" href="/finance">YG Finance</a><nav><a href="/finance/advances">UM &amp; PJUM</a></nav></header>
    <main><h1>Penggantian Biaya</h1>${financeOwner(user)?'<p><a href="?signed=current">Sinkronkan Excel utama · PJUM dan KPB 01/2027</a></p>':''}<p>Ajukan penggantian atas biaya Yayasan yang sudah dibayar pribadi tanpa uang muka.</p>
    <section class="yg-stages" aria-label="Tahapan klaim KPB">${cards}</section>\n    <details class="panel"><summary>Ajukan klaim baru</summary>
    <form method="post" enctype="multipart/form-data" action="${path}">
      <div class="grid"><label>Keperluan<input name="title" maxlength="200" required></label>
      <label>Proyek atau pos biaya<input name="allocation" maxlength="160" required></label>
      <label>Tanggal pembayaran pribadi<input name="expense_date" type="date" required></label>
      <label>Nominal yang diklaim (Rp)<input name="amount" type="number" min="1" max="10000000000" required></label>
      <label>Nomor bukti atau referensi pembayaran<input name="expense_reference" maxlength="160" required></label>
      ${attachmentFields()}</div>
      ${financeOwner(user)?`<details><summary>KPB dari email</summary><p>Masukkan ID pesan Gmail asli. Kosongkan nama dan email jika Anda sendiri pengajunya. Bu Riena hanya diberi notifikasi jika belum tercantum di To atau CC.</p>
      <label>ID pesan Gmail atau tautan pesan dengan ID heksadesimal<input name="source_email_id" maxlength="500"></label>
      <label>Nama pengaju lain<input name="source_name" maxlength="150"></label>
      <label>Email pengaju lain<input type="email" name="source_sender" maxlength="150"></label></details>`:''}
      <p>Unggah Excel klaim dan satu PDF sesuai urutan nomor kuitansi. Maksimal 5 MB per file.</p><button type="submit">Kirim klaim</button>
    </form></details>
    <h2>Daftar klaim</h2>
    <div class="panel scroll"><table><thead><tr><th>Nomor</th><th>Keperluan</th><th>Pengaju</th><th>Nominal</th><th>Status</th></tr></thead>
    <tbody>${rows.length ? rows.map(row => `<tr><td><a href="${path}/${row.id}#rincian">${claimLabel(row)}</a></td>
    <td>${escape(row.title)}</td><td>${escape(row.applicant_name)}</td><td>${currency.format(row.amount)}</td>
    <td><span class="yg-stage" data-stage="${escape(row.status)}">${statuses[row.status]}</span></td></tr>`).join('') : '<tr><td colspan="5">Belum ada klaim.</td></tr>'}</tbody></table></div>
    <section class="panel" id="rincian" aria-label="Rincian klaim">${claimDetail(selected, user, rows)}</section>
    </main></body></html>`;
}

export async function expenseClaimsRoute(req, env, user, readLimited, ctx) {
  if (!advanceAccess(user)) fail(403, 'Anda tidak memiliki akses ke penggantian biaya.');
  const pathname = new URL(req.url).pathname;
  if(pathname===path&&new URL(req.url).searchParams.get('signed')==='current'){
    if(!financeOwner(user))fail(403,'Hanya Direktur.');
    const {currentCopies}=await import('./excel-signatures.mjs');
    return currentCopies(req,env,user);
  }
  const suffix = pathname.slice(path.length);
  const match = suffix.match(/^\/([1-9]\d*)(?:\/files\/(workbook|receipts|payment|revision))?$/);
  const id = suffix === '' ? null : Number(match?.[1]);
  if (suffix && !Number.isSafeInteger(id)) fail(404, 'Klaim tidak ditemukan.');
  const kind = match?.[2];
  const staff = advanceFinance(user) || financeOwner(user);
  const email = user.email.toLowerCase();
  const visibility = staff ? '' : ' WHERE applicant_email=?';
  const bindings = staff ? [] : [email];
  const readClaim = () => query(env, 'SELECT *, '+official+' AS official FROM yg_expense_claims' + visibility
    + (staff ? ' WHERE id=?' : ' AND id=?'), ...bindings, id).first();
  if (kind) {
    if (req.method !== 'GET') fail(405, 'Metode tidak didukung.');
    const row = await readClaim();
    const files = JSON.parse(row?.attachments || '{}');
    const file = kind==='revision' ? (row && canRevise(row,user,files) && files.revision?.workbook) : row && files[kind];
    const object = file && await env.MEDIA?.get(file.key);
    if (!object) fail(404, 'Lampiran tidak ditemukan.');
    if(kind==='workbook'&&!new URL(req.url).searchParams.has('original')){
      const {excelCopy}=await import('./excel-signatures.mjs');
      const signed=await excelCopy(env,'KPB',id,file.key, new URL(req.url).searchParams.get('primary')==='1').catch(()=>null);
      if(signed)return signed;
    }
    if((kind==='workbook'||kind==='revision')&&file.archiveV1&&row.claim_number){
      const bytes=new Uint8Array(await object.arrayBuffer());
      try{return new Response(claimCopy(bytes,row.official),{headers:{'Content-Type':file.mime,'Content-Disposition':'attachment; filename="'+claimName(row.official)+'"','Cache-Control':'private, no-store'}});}
      catch{return new Response(bytes,{headers:{'Content-Type':file.mime,'Content-Disposition':'attachment','Cache-Control':'private, no-store'}});}
    }
    return new Response(object.body, {headers: {
      'Content-Type': kind === 'payment' ? 'application/pdf' : attachmentTypes[kind==='revision'?'workbook':kind].mime,
      'Content-Disposition': "attachment; filename*=UTF-8''" +
        encodeURIComponent(file.filename).replace(/'/g, '%27'),
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff'
    }});
  }
  if (req.method === 'POST') {
    if (req.headers.get('Origin') !== env.APP_ORIGIN) fail(403, 'Asal permintaan tidak valid.');
    const contentType = req.headers.get('Content-Type') || '';
    const multipart = /^multipart\/form-data;/i.test(contentType);
    const bytes = await readLimited(req, multipart ? 2 * maxFileSize + 20000 : 20000);
    let form;
    if (multipart) {
      try { form = await new Response(bytes, {headers: {'Content-Type': contentType}}).formData(); }
      catch { fail(400, 'Unggahan lampiran tidak valid.'); }
    } else {
      form = new URLSearchParams(new TextDecoder().decode(bytes));
    }
    const savedId = id === null ? await createClaim(env, user, form) : id;
    if (id === null && ctx) ctx.waitUntil(sendExpenseClaimEmails(env, savedId));
    if (id !== null) {
      if (form.get('action') === 'attach') await addLegacyAttachments(env, user, form, id);
      else await changeClaim(env, user, form, id, ctx);
    }
    if(ctx&&env.FINANCE_DRIVE_FOLDER_ID&&(id===null||['resubmit','review','approve'].includes(form.get('action'))))
      ctx.waitUntil(syncClaims(env,savedId).then(()=>import('./excel-signatures.mjs')).then(m=>m.saveSigned(env,'KPB',savedId)).catch(()=>console.warn('Periksa arsip TTD KPB',savedId)));
    if(ctx&&form.get('action')==='attach')ctx.waitUntil(syncClaims(env,savedId).catch(()=>console.warn('Retry arsip KPB',savedId)));
    return new Response(null, {status: 303, headers: {Location: `${path}/${savedId}#rincian`}});
  }
  if (req.method !== 'GET') fail(405, 'Metode tidak didukung.');
  const {results} = await query(env, 'SELECT id, claim_number, '+official+' AS official, title, applicant_name, applicant_email, amount, status FROM yg_expense_claims'
    + visibility + ' ORDER BY id DESC', ...bindings).all();
  let selected;
  if (id !== null) {
    selected = await readClaim();
    if (!selected) fail(404, 'Klaim tidak ditemukan.');
    if(env.FINANCE_DRIVE_FOLDER_ID)selected.primaryExcel=true;
  }
  return new Response(page(results, selected, user), {headers: {
    'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store',
    'Referrer-Policy': 'same-origin'
  }});
}

