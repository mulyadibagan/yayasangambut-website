/** Dispatch sendExpenseClaimUpdate here from doPost after requireWebhookSecret_. */
function sendExpenseClaimUpdate_(payload) {
  const id = String(payload.requestId || '');
  const decision = payload.decision;
  const key = 'kpb:' + id + ':' + decision;
  const emailPattern = /^[a-z0-9._%+-]+@yayasangambut\.org$/;
  const recipient = decision === 'submit' ? 'rienaprasiddha@yayasangambut.org' : String(payload.recipient || '');
  const actor = String(payload.actor || '');
  const number = String(payload.number || '');
  const note = String(payload.note || '');
  const amount = Number(payload.amount);
  if (!/^[1-9]\d{0,15}$/.test(id) || !['submit', 'review', 'return', 'approve'].includes(decision) ||
      (decision === 'approve' && (recipient !== 'rienaprasiddha@yayasangambut.org' || actor !== 'mulyadi@yayasangambut.org')) ||
      payload.notificationKey !== key || !emailPattern.test(recipient) || !emailPattern.test(actor) ||
      !/^(KPB|Arsip) [1-9]\d{0,15}$/.test(number) || !Number.isSafeInteger(amount) ||
      amount <= 0 || amount > 10000000000 || note.length > 1000 || (decision === 'return' && !note)) {
    return {ok:false,sent:false,code:'invalid'};
  }

  const marker = 'YG_KPB_' + id + '_' + decision;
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
    const subject = '[YG Finance] ' + number + (approved ? ' disetujui — mohon proses pencairan' : submitted ? ' diajukan — mohon pemeriksaan' : returned ? ' dikembalikan' : ' sudah diperiksa — menunggu persetujuan');
    const body = [
      recipient === 'rienaprasiddha@yayasangambut.org' ? 'Yth. Bu Riena,' : '',
      number + (approved ? ' telah disetujui oleh ' : submitted ? ' diajukan oleh ' : returned ? ' dikembalikan oleh ' : ' sudah diperiksa oleh ') + actor + '.',
      'Nominal klaim: Rp' + String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, '.'),
      approved ? 'Mohon proses pencairan setelah memeriksa status klaim dan mutasi Mandiri. Jika sudah dibayar, cukup catat bukti pembayarannya di YG Finance.' : submitted ? 'Status: Menunggu pemeriksaan.' : returned ? 'Alasan pengembalian: ' + note : 'Status: Menunggu persetujuan.',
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
