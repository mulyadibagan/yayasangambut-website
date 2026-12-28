// Insert inside authenticated doPost after requireWebhookSecret_.
if (payload.action === 'sendPayrollSubmission') {
  const id = String(payload.requestId), event = String(payload.event), period = String(payload.period);
  if (![id,event].every(v => /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v)) || !/^20[0-9]{2}-(0[1-9]|1[012])$/.test(period)) throw Error('Invalid payroll submission');
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const props = PropertiesService.getScriptProperties(), k = 'paySubmit:' + event;
    const marker = 'YGSUB' + event.replace(/-/g,'');
    const to = 'mulyadi@yayasangambut.org';
    if (props.getProperty(k) === 'sent' || GmailApp.search('in:sent to:' + to + ' "' + marker + '"',0,1).length) {
      props.setProperty(k,'sent');
      return jsonOutput_({submissionSent:true,event:event});
    }
    if (props.getProperty(k)) return jsonOutput_({submissionSent:false});
    props.setProperty(k,'pending');
    GmailApp.sendEmail(to, '[YG Finance] Pengajuan gaji ' + period + ' menunggu persetujuan', 'Yth. Pak Mulyadi,\n\nFinance telah mengajukan gaji periode ' + period + '. Silakan periksa rincian dan hasil cetak sebelum mengambil keputusan.\n\nhttps://finance.yayasangambut.org/finance/payroll?id=' + id + '\n\nReferensi ' + marker, {name:'YG Finance'});
    props.setProperty(k,'sent');
    return jsonOutput_({submissionSent:true,event:event});
  } finally { lock.releaseLock(); }
}
