// In authenticated doPost after requireWebhookSecret_:
// if (payload.action === 'notifyUmReview') return jsonOutput_(notifyUmReview_(payload));
function notifyUmReview_(p) {
  const recipient = 'rienaprasiddha@yayasangambut.org';
  const id = String(p.requestId || '');
  const key = 'um-review:' + id;
  if (!/^[a-f0-9-]{36}$/.test(id) || p.notificationKey !== key || !['email','app'].includes(p.channel) || !Number.isSafeInteger(p.amount) || p.amount <= 0 || !/^[^\r\n]{1,120}$/.test(p.number || '')) return {ok:false};
  const marker = 'YG_UM_REVIEW_' + id.replace(/-/g,'');
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const props = PropertiesService.getScriptProperties();
    const done = status => ({ok:true,sent:status==='sent',skipped:status==='addressed',notificationKey:key});
    const prior = props.getProperty(marker);
    if (prior === 'sent' || prior === 'addressed') return done(prior);
    if (prior === 'sending') {
      if (!GmailApp.search('in:sent to:' + recipient + ' "' + marker + '"',0,5).some(t=>t.getMessages().some(m=>m.getPlainBody().includes(marker)))) return {ok:false,code:'uncertain'};
      props.setProperty(marker,'sent');
      return done('sent');
    }
    if (p.channel === 'email') {
      if (!/^[a-f0-9]{12,32}$/i.test(p.sourceEmailId || '')) return {ok:false,code:'missing_source'};
      const msg = GmailApp.getMessageById(p.sourceEmailId);
      if (!msg || msg.getId() !== p.sourceEmailId) return {ok:false,code:'missing_source'};
      const addresses = [msg.getTo(),msg.getCc()];
      if (!addresses.every(v=>typeof v==='string') || !addresses.join('').trim()) return {ok:false,code:'missing_headers'};
      const targets = addresses.join(',').replace(/"(?:\\.|[^"\\])*"/g,'').toLowerCase().match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/g) || [];
      if (!targets.length) return {ok:false,code:'missing_headers'};
      if (targets.includes(recipient)) {
        props.setProperty(marker,'addressed');
        return done('addressed');
      }
    }
    const body = ['Yth. Bu Riena,','Mohon periksa pengajuan UM ' + p.number + ' di YG Finance.', 'Nominal UM: Rp' + String(p.amount).replace(/\B(?=(\d{3})+(?!\d))/g,'.'), 'Tautan pemeriksaan: https://finance.yayasangambut.org/finance/advances?id=' + id, 'Referensi notifikasi: ' + marker].join('\n\n');
    props.setProperty(marker,'sending');
    GmailApp.sendEmail(recipient,'[YG Finance] Mohon pemeriksaan UM - ' + p.number,body,{name:'YG Finance',cc:'mulyadi@yayasangambut.org'});
    props.setProperty(marker,'sent');
    return done('sent');
  } finally { lock.releaseLock(); }
}
