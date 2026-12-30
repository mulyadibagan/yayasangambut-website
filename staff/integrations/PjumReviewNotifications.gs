/** Call from the existing authenticated doPost for actions sendPjumReview , sendPjumSubmission and sendUmApproval. */
function sendPjumReview_(payload) {
  const submission = payload.action === 'sendPjumSubmission';
  const approval = payload.action === 'sendUmApproval';
  const recipient = String(approval || submission ? 'rienaprasiddha@yayasangambut.org' : payload.recipient || '').trim().toLowerCase();
  const key = String(payload.notificationKey || '');
  const requestId = String(payload.requestId || '');
  const number = String(approval ? requestId : payload.number || '');
  const note = String(payload.note || '');
  if (!/^[a-z0-9._%+-]+@yayasangambut\.org$/.test(recipient) ||
      !(approval ? /^um:[a-f0-9-]{36}$/ : /^pjum:[a-f0-9-]{36}$/).test(key) || !/^[a-f0-9-]{36}$/.test(requestId) ||
      !number || number.length > 120 || /[\r\n]/.test(number) || note.length > 4000) {
    return {ok:false,sent:false,code:'invalid'};
  }
  const marker = (approval ? 'YG_UM_' : 'YG_PJUM_') + key.split(':')[1].replace(/-/g, '');
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const properties = PropertiesService.getScriptProperties();
    const prior = properties.getProperty(marker);
    if (prior === 'sent') return {ok:true,sent:true,notificationKey:key};
    if (prior === 'sending') {
      const emails = GmailApp.search('in:sent to:' + recipient + ' "' + marker + '"', 0, 5);
      if (!emails.some(thread => thread.getMessages().some(message => message.getPlainBody().includes(marker)))) {
        return {ok:false,sent:false,code:'uncertain'};
      }
      properties.setProperty(marker, 'sent');
      return {ok:true,sent:true,notificationKey:key};
    }
    const rupiah = value => 'Rp' + String(value).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    const amount = Number.isSafeInteger(payload.amount) && payload.amount >= 0 ? payload.amount : null;
    const advance = Number.isSafeInteger(payload.advanceAmount) && payload.advanceAmount >= 0 ? payload.advanceAmount : null;
    const difference = advance !== null && amount !== null ? advance - amount : null;
    const body = [
      recipient === 'rienaprasiddha@yayasangambut.org' ? 'Yth. Bu Riena,' : '',
      submission ? 'PJUM ' + number + ' telah diajukan. Mohon periksa laporan dan bukti pendukung di YG Finance.' : approval ? 'Direktur telah menyetujui pengajuan uang muka. Bu Riena dapat memproses pencairannya di YG Finance.' : 'PJUM ' + number + ' sudah diperiksa oleh Finance.',
      approval && amount !== null ? 'Nominal UM: ' + rupiah(amount) : '',
      submission && advance !== null ? 'Nominal UM: ' + rupiah(advance) : '',
      submission && amount !== null ? 'Realisasi PJUM: ' + rupiah(amount) : '',
      submission && difference !== null ? (difference < 0 ? 'Kekurangan: ' : 'Sisa UM: ') + rupiah(Math.abs(difference)) : '',
      note ? 'Catatan pemeriksaan: ' + note : '',
      'Tautan pemeriksaan: https://finance.yayasangambut.org/finance/advances?id=' + requestId + (submission ? '&view=review' : ''),
      'Referensi notifikasi: ' + marker
    ].filter(Boolean).join('\n\n');
    properties.setProperty(marker, 'sending');
    GmailApp.sendEmail(recipient, submission ? '[YG Finance] Mohon pemeriksaan PJUM - ' + number : approval ? '[YG Finance] UM disetujui — siap diproses' : '[YG Finance] PJUM diperiksa - ' + number, body, submission ? {name:'YG Finance',cc:'mulyadi@yayasangambut.org'} : {name:'YG Finance'});
    properties.setProperty(marker, 'sent');
    return {ok:true,sent:true,notificationKey:key};
  } finally { lock.releaseLock(); }
}

