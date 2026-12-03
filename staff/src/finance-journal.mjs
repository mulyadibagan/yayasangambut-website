import {readIntegratedFinance} from './finance-integration.mjs';

const bank = 'Bank';
const advance = 'Uang muka kegiatan';
const payable = 'Utang penggantian biaya';
const expense = 'Realisasi kegiatan (akun perlu dipetakan)';
const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);
const idr = new Intl.NumberFormat('id-ID', {style: 'currency', currency: 'IDR'});

export function journalPreview(project) {
  const entries = [];
  const issues = [];
  for (const request of project.requests) {
    if (!request.paid) continue;

    const approvedReports = request.reports.filter(report => report.approved);
    const sources = approvedReports.map(report => report.number).join(', ');
    if (request.refund > request.amount - Math.min(request.amount, request.approved) ||
        request.reimbursement > Math.max(0, request.approved - request.amount)) {
      issues.push(request.number);
      continue;
    }

    const add = (stage, debit, credit, amount, source = request.number) => {
      if (amount > 0) entries.push({stage, debit, credit, amount, source, advance: request.number});
    };
    const appliedAdvance = Math.min(request.amount, request.approved);
    add('Pencairan UM', advance, bank, request.amount);
    add('Realisasi PJUM', expense, advance, appliedAdvance, sources);
    add('Selisih lebih PJUM', expense, payable, request.approved - appliedAdvance, sources);
    add('Setoran kembali terverifikasi', bank, advance, request.refund, sources || request.number);
    add('Penggantian biaya terverifikasi', payable, bank, request.reimbursement, sources || request.number);
  }
  return {entries, issues};
}

export async function financeJournalRoute(req, env) {
  const headers = {'Cache-Control': 'private, no-store'};
  if (req.method !== 'GET') {
    return new Response('Metode tidak didukung.', {status: 405, headers: {...headers, Allow: 'GET'}});
  }

  const data = await readIntegratedFinance(env);
  const projectId = new URL(req.url).searchParams.get('project') || 'PENABULU';
  const project = data.projects.find(item => item.id === projectId);
  if (!project) return new Response('Proyek tidak ditemukan.', {status: 404, headers});

  const {entries, issues} = journalPreview(project);
  const projectSources = new Set(project.requests.flatMap(request => [
    request.id, ...request.reports.map(report => report.id),
  ]));
  const warnings = data.warnings.filter(warning => projectSources.has(warning.id));
  const options = data.projects.map(item =>
    `<option value="${escape(item.id)}"${item === project ? ' selected' : ''}>${escape(item.id)}</option>`).join('');
  const rows = entries.map(entry => `<tr>
    <td>${escape(entry.advance)}</td><td>${escape(entry.source)}</td><td>${escape(entry.stage)}</td>
    <td>${escape(entry.debit)}</td><td>${escape(entry.credit)}</td><td>${idr.format(entry.amount / 100)}</td>
  </tr>`).join('');
  const reconciliationRows = project.requests.filter(request => request.paid).map(request => {
    const balance = request.amount - Math.min(request.amount, request.approved) - request.refund;
    const id = escape(request.number);
    const amounts = [request.amount, request.approved, request.refund, balance];
    return `<tr><th scope="row">${id}</th>${amounts.map(amount => `<td>${idr.format(amount / 100)}</td>`).join('')}</tr>`;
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
<title>Pratinjau Jurnal UM dan PJUM · YG Finance</title>
<style>
body{font:16px system-ui,sans-serif;color:#20322c;background:#f4f7f5;margin:0}main{max-width:1200px;margin:auto;padding:2rem 1rem}
a{color:#156147}section,form{margin:1rem 0}label{margin-right:.5rem}select,button{font:inherit;padding:.4rem}
.table-wrap{overflow:auto}table{width:100%;border-collapse:collapse;background:white}th,td{padding:.7rem;border-bottom:1px solid #d9e4dd;text-align:left}td:last-child{white-space:nowrap}
dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:1rem}dl div{background:white;padding:1rem}dd{margin:.4rem 0 0;font-weight:650}
</style></head><body><main>
<a href="/finance">Kembali ke YG Finance</a>
<h1>Pratinjau Jurnal UM dan PJUM</h1>
<p>Periksa pasangan debit dan kredit sebelum menetapkan kode akun dan tanggal pencatatan. Pratinjau dibentuk dari pencairan UM, persetujuan PJUM, dan penyelesaian yang terverifikasi.</p>
<form method="get"><label for="project">Proyek</label><select name="project" id="project">${options}</select> <button>Tampilkan</button></form>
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
<section><h2>Usulan jurnal</h2>
<div class="table-wrap"><table><thead><tr><th>UM</th><th>Dokumen sumber</th><th>Tahap</th><th>Debit</th><th>Kredit</th><th>Nominal per sisi</th></tr></thead>
<tbody>${rows || '<tr><td colspan="6">Belum ada usulan jurnal untuk proyek ini.</td></tr>'}</tbody></table></div>
</section></main></body></html>`, {headers: {...headers, 'Content-Type': 'text/html; charset=utf-8'}});
}
