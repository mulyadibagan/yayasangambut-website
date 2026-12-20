// Route notifyEmailReview through authenticated doPost before the legacy send handlers.
function notifyEmailReview_(p) {
  const target = 'rienaprasiddha@yayasangambut.org';
  const claim = p.kind === 'KPB' && p.decision === 'submit' && p.notificationKey === 'kpb:' + p.requestId + ':submit';
  const report = p.kind === 'PJUM' && /^pjum:[a-f0-9-]{36}$/.test(p.notificationKey);
  if ((!claim && !report) || p.recipient !== target || !/^[a-f0-9]{12,32}$/i.test(p.sourceEmailId || '')) return {ok:false,code:'invalid_source'};
  const msg = GmailApp.getMessageById(p.sourceEmailId);
  if (!msg || msg.getId() !== p.sourceEmailId) return {ok:false,code:'missing_source'};
  const headers = [msg.getTo(),msg.getCc()];
  if (!headers.every(v=>typeof v==='string')) return {ok:false,code:'missing_headers'};
  const addresses = headers.join(',').replace(/"(?:\\.|[^"\\])*"/g,'').toLowerCase().match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/g) || [];
  if (!addresses.length) return {ok:false,code:'missing_headers'};
  if (addresses.includes(target)) return {ok:true,sent:false,skipped:true,notificationKey:p.notificationKey};
  // Preserve the existing delivery key, lock and sent marker on every attempt.
  if (claim) return sendExpenseClaimUpdate_(Object.assign({},p,{action:'sendExpenseClaimUpdate'}));
  return sendPjumReview_(Object.assign({},p,{action:'sendPjumSubmission'}));
}
