import {readIntegratedFinance} from './finance-integration.mjs';

const bank = 'Bank';
const advance = 'Uang muka kegiatan';
const payable = 'Utang penggantian biaya';
const expense = 'Realisasi kegiatan (akun perlu dipetakan)';
const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);
const idr = new Intl.NumberFormat('id-ID', {style: 'currency', currency: 'IDR'});
const money = amount => idr.format(amount / 100);

function sourceLink(number, url, origin) {
  if (url) {
    const target = URL.parse(url, origin);
    if (target?.protocol === 'https:' || target?.origin === origin) {
      return `<a href="${escape(target.href)}">${escape(number)}</a>`;
    }
  }
  return escape(number);
}

export function accountLedger(entries) {
  const accounts = new Map();
  for (const entry of entries) {
    for (const side of ['debit', 'credit']) {
      const name = entry[side];
      if (!accounts.has(name)) accounts.set(name, {name, debit: 0, credit: 0, lines: []});
      const account = accounts.get(name);
      account[side] += entry.amount;
      const opposite = side === 'debit' ? 'credit' : 'debit';
      account.lines.push({entry, debit: side === 'debit' ? entry.amount : 0,
        credit: side === 'credit' ? entry.amount : 0, counterpart: entry[opposite]});
    }
  }
  return [...accounts.values()].sort((a, b) => a.name.localeCompare(b.name, 'id'));
}

export function journalPreview(project) {
  const entries = [];
  const issues = [];
  for (const request of project.requests) {
    if (!request.paid) continue;

    const approvedReports = request.reports.filter(report => report.approved);
    if (request.refund > request.amount - Math.min(request.amount, request.approved) ||
        request.reimbursement > Math.max(0, request.approved - request.amount)) {
      issues.push(request.number);
      continue;
    }

    const add = (stage, debit, credit, amount, reports = []) => {
      if (amount > 0) entries.push({stage, debit, credit, amount, reports,
        source: reports.map(report => report.number).join(', ') || request.number,
        advance: request.number, requestId: request.id});
    };
    const appliedAdvance = Math.min(request.amount, request.approved);
    add('Pencairan UM', advance, bank, request.amount);
    add('Realisasi PJUM', expense, advance, appliedAdvance, approvedReports);
    add('Selisih lebih PJUM', expense, payable, request.approved - appliedAdvance, approvedReports);
    add('Setoran kembali terverifikasi', bank, advance, request.refund, approvedReports);
    add('Penggantian biaya terverifikasi', payable, bank, request.reimbursement, approvedReports);
  }
  return {entries, issues};
}

export function submittedJournalEntries(requests) {
  return requests.filter(request => request.paid && request.underReview > 0).flatMap(request => {
    const reports = request.reports.filter(report => report.submitted && !report.approved);
    const remainingAdvance = Math.max(0, request.amount - request.approved - request.refund);
    const applied = Math.min(remainingAdvance, request.underReview);
    return [[advance, applied], [payable, request.underReview - applied]]
      .filter(([, amount]) => amount > 0)
      .map(([credit, amount]) => ({requestId: request.id, advance: request.number, reports, debit: expense, credit, amount}));
  });
}

export async function financeJournalRoute(req, env) {
  const headers = {'Cache-Control': 'private, no-store'};
  if (req.method !== 'GET') {
    return new Response('Metode tidak didukung.', {status: 405, headers: {...headers, Allow: 'GET'}});
  }

  const data = await readIntegratedFinance(env);
  const url = new URL(req.url);
  const projectId = url.searchParams.get('project') || data.projects.find(item => item.id === 'PENABULU')?.id || data.projects[0]?.id;
  const project = data.projects.find(item => item.id === projectId);
  if (!project) return new Response('Proyek tidak ditemukan.', {status: 404, headers});

  const requestId = url.searchParams.get('um');
  const selectedRequests = project.requests.filter(request => !requestId || request.id === requestId);
  if (requestId && !selectedRequests.length) return new Response('UM tidak ditemukan pada proyek ini.', {status: 404, headers});
  const requests = new Map(selectedRequests.map(request => [request.id, request]));
  const {entries, issues} = journalPreview({requests: selectedRequests});
  const projectSources = new Set(selectedRequests.flatMap(request => [
    request.id, ...request.reports.map(report => report.id),
  ]));
  const warnings = data.warnings.filter(warning => projectSources.has(warning.id));
  const options = data.projects.map(item =>
    `<option value="${escape(item.id)}"${item === project ? ' selected' : ''}>${escape(item.id)}</option>`).join('');
  const rows = entries.map(entry => `<tr>
    <td>${sourceLink(entry.advance, requests.get(entry.requestId).url, url.origin)}</td>
    <td>${entry.reports.length ? entry.reports.map(report => sourceLink(report.number, report.url, url.origin)).join(', ') : sourceLink(entry.advance, requests.get(entry.requestId).url, url.origin)}</td><td>${escape(entry.stage)}</td>
    <td>${escape(entry.debit)}</td><td>${escape(entry.credit)}</td><td>${idr.format(entry.amount / 100)}</td>
  </tr>`).join('');
  const ledger = accountLedger(entries).map(({name, debit, credit, lines}) => `<details>
    <summary>${escape(name)} · Debit ${money(debit)} · Kredit ${money(credit)}</summary>
    <div class="table-wrap"><table><thead><tr><th>UM</th><th>Tahap</th><th>Akun lawan</th><th>Debit</th><th>Kredit</th></tr></thead>
    <tbody>${lines.map(line => `<tr>
      <td><a href="?${escape(new URLSearchParams({project: projectId, um: line.entry.requestId}))}#jurnal">${escape(line.entry.advance)}</a></td>
      <td>${escape(line.entry.stage)}</td><td>${escape(line.counterpart)}</td><td>${money(line.debit)}</td><td>${money(line.credit)}</td>
    </tr>`).join('')}</tbody>
    <tfoot><tr><th scope="row" colspan="3">Total mutasi akun</th><td>${money(debit)}</td><td>${money(credit)}</td></tr></tfoot></table></div>
  </details>`).join('');
  const submitted = submittedJournalEntries(selectedRequests);
  const submittedTotal = submitted.reduce((sum, entry) => sum + entry.amount, 0);
  const submittedRows = submitted.map(entry => '<tr><th scope="row">' + escape(entry.advance) + '</th><td>' +
    entry.reports.map(report => sourceLink(report.number, report.url, url.origin)).join(', ') +
    '</td><td>' + escape(entry.debit) + '</td><td>' + escape(entry.credit) + '</td><td>' + money(entry.amount) + '</td></tr>').join('');
  const submittedAccounts = accountLedger(submitted).map(account => '<tr><th scope="row">' +
    escape(account.name) + '</th><td>' + money(account.debit) + '</td><td>' + money(account.credit) + '</td></tr>').join('');
  const journalTotal = entries.reduce((total, entry) => total + entry.amount, 0);
  const reconciliationRows = selectedRequests.filter(request => request.paid).map(request => {
    const balance = request.amount - Math.min(request.amount, request.approved) - request.refund;
    const id = escape(request.number);
    const amounts = [request.amount, request.approved, request.refund, balance];
    const detail = '?' + new URLSearchParams({project: projectId, um: request.id});
    return `<tr><th scope="row"><a href="${escape(detail)}">${id}</a></th>${amounts.map(amount => `<td>${idr.format(amount / 100)}</td>`).join('')}</tr>`;
  }).join('');
  const messages = [
    ...issues.map(number => `${number}: nominal penyelesaian perlu direkonsiliasi sebelum jurnal dapat disusun.`),
    ...warnings.map(warning => warning.reason),
  ];
  const summary = [
    ['Kas masuk pada register bank', project.cashIn],
    ['Kas keluar pada register bank', project.cashOut],
    ['Arus kas bersih pada register bank', project.netCash],
    ['Uang muka belum diselesaikan', project.outstanding],
    ['Penggantian biaya terutang', project.overrun],
  ];
  return new Response(`<!doctype html>
<html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Jurnal dan Buku Besar UM/PJUM · YG Finance</title>
<style>
body{font:16px system-ui,sans-serif;color:#20322c;background:#f4f7f5;margin:0}main{max-width:1200px;margin:auto;padding:2rem 1rem}
a{color:#156147}section,form{margin:1rem 0}label{margin-right:.5rem}select,button{font:inherit;padding:.4rem}
.table-wrap{overflow:auto}table{width:100%;border-collapse:collapse;background:white}th,td{padding:.7rem;border-bottom:1px solid #d9e4dd;text-align:left}td:last-child{white-space:nowrap}
details{margin:.5rem 0;background:white}summary{cursor:pointer;padding:.7rem}
dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:1rem}dl div{background:white;padding:1rem}dd{margin:.4rem 0 0;font-weight:650}
</style></head><body><main>
<a href="/finance">Kembali ke YG Finance</a>
<h1>Jurnal dan Buku Besar UM/PJUM</h1>
<p>Periksa pasangan debit dan kredit sebelum menetapkan kode akun dan tanggal pencatatan. Pratinjau dibentuk dari pencairan UM, persetujuan PJUM, dan penyelesaian yang terverifikasi.</p>
<nav aria-label="Laporan UM dan PJUM"><a href="#jurnal">Jurnal</a> · <a href="#buku-besar">Buku besar</a></nav>
<form method="get"><label for="project">Proyek</label><select name="project" id="project">${options}</select> <button>Tampilkan</button></form>
${requestId ? `<p>UM ${escape(selectedRequests[0].number)} · <a href="?${escape(new URLSearchParams({project: projectId}))}">Tampilkan seluruh UM proyek</a></p>` : ''}
<section><h2>Rekonsiliasi proyek</h2>
<p>${data.cashAvailable ? 'Arus kas dihitung dari mutasi teralokasi pada register bank. Saldo awal proyek diperlukan untuk menghitung saldo akhir.' : 'Register bank belum tersedia.'}</p>
<dl>${summary.filter((_, index) => data.cashAvailable || index >= 3).map(([label, amount]) =>
    `<div><dt>${label}</dt><dd>${idr.format(amount / 100)}</dd></div>`).join('')}</dl>
${messages.length ? `<h3>Perlu diperiksa</h3><ul>${messages.map(message => `<li>${escape(message)}</li>`).join('')}</ul>` : ''}
</section>
<section><h2>Penyelesaian uang muka per pengajuan</h2>
<div class="table-wrap"><table><thead><tr><th>UM</th><th>Pencairan</th><th>PJUM disetujui</th><th>Setoran terverifikasi</th><th>Sisa UM</th></tr></thead>
<tbody>${reconciliationRows || '<tr><td colspan="5">Belum ada pencairan UM.</td></tr>'}</tbody></table></div>
</section>
<section id="jurnal"><h2>Usulan jurnal</h2>
<div class="table-wrap"><table><thead><tr><th>UM</th><th>Dokumen terkait</th><th>Tahap</th><th>Debit</th><th>Kredit</th><th>Nominal per sisi</th></tr></thead>
<tbody>${rows || '<tr><td colspan="6">Belum ada usulan jurnal untuk proyek ini.</td></tr>'}</tbody></table></div>
<p>Total jurnal · Debit ${money(journalTotal)} · Kredit ${money(journalTotal)}</p>
${submitted.length ? `<h3>Draf jurnal PJUM menunggu persetujuan</h3><div class="table-wrap"><table><thead><tr><th>UM</th><th>PJUM terkait</th><th>Debit</th><th>Kredit</th><th>Nominal</th></tr></thead><tbody>${submittedRows}</tbody></table></div><p>Total nominal per sisi ${money(submittedTotal)}</p>` : ''}
</section>
<section id="buku-besar"><h2>Buku besar UM/PJUM</h2>
<p>Rincian mutasi berasal dari usulan jurnal dan memakai akun sementara. Saldo awal dan tanggal buku menunggu penetapan Finance.</p>
${ledger || '<p>Belum ada mutasi akun.</p>'}
${submitted.length ? `<h3>Mutasi draf menunggu persetujuan</h3><p>Mutasi draf belum masuk saldo buku besar.</p><div class="table-wrap"><table><thead><tr><th>Akun sementara</th><th>Debit</th><th>Kredit</th></tr></thead><tbody>${submittedAccounts}</tbody></table></div>` : ''}
</section></main></body></html>`, {headers: {...headers, 'Content-Type': 'text/html; charset=utf-8'}});
}
