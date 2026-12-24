// Read-only projections in sen. Do not write back to balances or bank rows.
export function registerAdvances(projects, transfers, allocationId, posted = []) {
  const lines = [], saving = 'Dana internal · Saving Umum YG';
  const seen = new Set(posted.flatMap(e => [e.source, e.reference]));
  function add(key, date, change, tag) {
    if (!Number.isSafeInteger(change) || !change || !/^20\d\d-\d\d-\d\d$/.test(date)) return;
    const source = 'JV-INT-' + key + '-' + tag + '-' + date;
    if (seen.has(source)) return;
    seen.add(source);
    const account = 'Dana internal · ' + key;
    lines.push({source, reference:source, project:key, date, amount:Math.abs(change),
      posted:true, internalAdvance:true, debit:change > 0 ? saving : account,
      credit:change > 0 ? account : saving, url:'/finance/bank',
      stage:(change > 0 ? 'Talangan ' : 'Pengembalian talangan ') + key + ' · Saving Umum YG'});
  }
  // SPM's management allocation has already charged general savings.
  const moves = transfers.filter(t => t.id === allocationId);
  const refunds = transfers.filter(t => t.id === allocationId + ':repayment');
  const move = moves[0], refund = refunds[0];
  if (moves.length === 1 && move.from === 'SPMCLS' && move.to === 'STAFF' && move.advance > 0) {
    const amount = Math.round(move.advance * 100);
    add('SPMCLS', move.date, amount, 'MGT');
    if (refunds.length === 1 && refund.from === 'SPMCLS' && refund.to === 'YG' &&
        refund.bankId && refund.date >= move.date && refund.value === move.advance)
      add('SPMCLS', refund.date, -amount, 'MGT-RETURN');
  }
  for (const p of projects) {
    // APRIL has its own split ledger. Never infer dates for undated transfers.
    if (['APRIL','SPMCLS','YG','STAFF','STAFF_PENDING'].includes(p.key) ||
        !p.matched || p.internal || p.closeout || p.opening < 0) continue;
    const dates = new Map(), ids = new Set();
    for (const row of p.rows) {
      ids.add(row.id);
      dates.set(row.date, (dates.get(row.date) || 0) + row.amount);
    }
    if (ids.size !== p.rows.length || p.opening + [...dates.values()].reduce((a,b)=>a+b,0) !== p.balance) continue;
    let balance = p.opening;
    for (const date of [...dates.keys()].sort()) {
      const before = Math.max(0, -balance);
      balance += dates.get(date);
      add(p.key, date, Math.max(0, -balance) - before, 'CASH');
    }
  }
  return lines;
}
