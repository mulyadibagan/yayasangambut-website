/** Dispatch sendExpenseClaimUpdate here from doPost after requireWebhookSecret_. */
function sendExpenseClaimUpdate_(payload) {
  const id = String(payload.requestId || '');
  const decision = payload.decision;
  const base = 'kpb:' + id + ':' + decision;
  const revision = decision === 'submit' && String(payload.notificationKey || '').startsWith(base + ':')
    ? String(payload.notificationKey).slice(base.length + 1) : '';
  if (revision && !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(revision))
    return {ok:false,sent:false,code:'invalid'};
  const key = revision ? base + ':' + revision : base;
  const emailPattern = /^[a-z0-9._%+-]+@yayasangambut\.org$/;
  const recipient = decision === 'submit' ? 'rienaprasiddha@yayasangambut.org' : String(payload.recipient || '');
  const actor = String(payload.actor || '');
  const number = String(payload.number || '');
  const note = String(payload.note || '');
  const amount = Number(payload.amount);
  if (!/^[1-9]\d{0,15}$/.test(id) || !['submit', 'review', 'return', 'approve'].includes(decision) ||
      (decision === 'approve' && (recipient !== 'rienaprasiddha@yayasangambut.org' || actor !== 'mulyadi@yayasangambut.org')) ||
      payload.notificationKey !== key || !emailPattern.test(recipient) || !emailPattern.test(actor) ||
      !/^(?:(?:KPB|Arsip) [1-9]\d{0,15}|KPB (?:0[1-9]|[1-9]\d{1,15})\/20\d{2})$/.test(number) || !Number.isSafeInteger(amount) ||
      amount <= 0 || amount > 10000000000 || note.length > 1000 || (decision === 'return' && !note)) {
    return {ok:false,sent:false,code:'invalid'};
  }

  const marker = 'YG_KPB_' + id + '_' + decision + (revision ? '_' + revision : '');
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const properties = PropertiesService.getScriptProperties();
    const prior = properties.getProperty(marker);
    if (prior === 'sent') return {ok:true,sent:true,notificationKey:key};
    if (prior === 'sending') {
      const found = GmailApp.search('in:sent to:' + recipient + ' "' + marker + '"', 0, 5)
        .some(thread => thread.getMessages().some(message => message.getPlainBody().includes(marker)));
      if (!found) return {ok:false,sent:false,code:'uncertain'};
      properties.setProperty(marker, 'sent');
      return {ok:true,sent:true,notificationKey:key};
    }
    const approved = decision === 'approve';
    const submitted = decision === 'submit';
    const returned = decision === 'return';
    const review = submitted ? kpbReviewText_(payload, revision, number, amount, actor, id, marker) : null;
    const subject = review ? review.subject : '[YG Finance] ' + number + (approved ? ' disetujui — mohon proses pencairan' : revision ? ' diajukan ulang — mohon pemeriksaan' : submitted ? ' diajukan — mohon pemeriksaan' : returned ? ' dikembalikan' : ' sudah diperiksa — menunggu persetujuan');
    const body = review ? review.body : [
      recipient === 'rienaprasiddha@yayasangambut.org' ? 'Yth. Bu Riena,' : '',
      submitted ? '' : number + (approved ? ' telah disetujui oleh ' : revision ? ' diajukan ulang oleh ' : submitted ? ' diajukan oleh ' : returned ? ' dikembalikan oleh ' : ' sudah diperiksa oleh ') + actor + '.',
      (submitted ? 'Mohon periksa ' + number + ' senilai Rp' : 'Nominal klaim: Rp') + String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (submitted ? '.' : ''),
      approved ? 'Mohon proses pencairan setelah memeriksa status klaim dan mutasi Mandiri. Jika sudah dibayar, cukup catat bukti pembayarannya di YG Finance.' : submitted ? 'Jika rincian dan nominal di Excel sudah sesuai dengan kuitansi, silakan klik Selesai diperiksa.' : returned ? 'Alasan pengembalian: ' + note : 'Status: Menunggu persetujuan.',
      (approved ? 'Rincian pencairan: ' : 'Tautan pemeriksaan: ') + 'https://finance.yayasangambut.org/finance/advances/claims/' + id + '#rincian',
      'Referensi notifikasi: ' + marker
    ].filter(Boolean).join('\n\n');
    properties.setProperty(marker, 'sending');
    GmailApp.sendEmail(recipient, subject, body, submitted ? {name:'YG Finance',cc:'mulyadi@yayasangambut.org'} : {name:'YG Finance'});
    properties.setProperty(marker, 'sent');
    return {ok:true,sent:true,notificationKey:key};
  } finally {
    lock.releaseLock();
  }
}

function kpbReviewText_(p, revision, number, amount, actor, id, marker) {
  const clean = v => String(v || '').replace(/[\s\u0000-\u001f\u007f]+/g,' ').trim();
  const allocation = clean(p.allocation);
  const project = allocation.split(/\s*[·|]\s*/)[0].replace(/^(?:dana )?proyek\s*[:\-]?\s+/i,'').trim();
  const saving = /^(?:dana\s+)?saving\s+umum\b/i.test(project);
  const source = saving ? 'Saving Umum YG' : project;
  const subject = '[YG Finance] Pengajuan ' + (revision ? 'Ulang ' : '') + number + (source ? ' – ' + source : '');
  const cost = saving ? ' pada Saving Umum YG' : source ? ' pada anggaran ' + (/^(operasional|pos |dana |saving )/i.test(source) ? '' : 'proyek ') + source : '';
  const purpose = clean(p.purpose).replace(/\.+$/,'');
  const body = [
    'Yth. Bu Riena,',
    'Mohon periksa pengajuan ' + number + ' oleh ' + (clean(p.applicantName) || actor) + ' sebesar Rp' +
      String(amount).replace(/\B(?=(\d{3})+(?!\d))/g,'.') + (purpose ? ' untuk ' + purpose : '') +
      (cost ? ', yang dibebankan' + cost : '') + '.',
    'Mohon pastikan rincian pengeluaran dan nominal di Excel sesuai dengan kuitansi terlampir.',
    'Apabila sudah sesuai, silakan klik Selesai diperiksa. Pengajuan akan otomatis diteruskan kepada Direktur untuk mendapatkan persetujuan sebelum proses pembayaran.',
    'Buka dan Periksa KPB\nhttps://finance.yayasangambut.org/finance/advances/claims/' + id + '#rincian',
    'Terima kasih.',
    'Salam,\nYG Finance System\nYayasan Gambut',
    'Referensi notifikasi: ' + marker
  ].join('\n\n');
  return {subject, body};
}
