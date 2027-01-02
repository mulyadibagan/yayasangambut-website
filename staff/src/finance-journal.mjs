import {receiptIndex} from './pd-receipt.mjs';
import {reviewLinks} from './review-links.mjs';
import {registerAdvances} from './register-advances.mjs';
import {projectRegister} from './project-register.mjs';
import {spmAllocationId} from './finance-project-transfer.mjs';
import {dayunFunds} from './fund-advance.mjs';
import {verifiedFiles} from './bank-evidence.mjs';
import {archiveView} from './finance-archive-gl.mjs';
import {auditSheet,auditUrl} from './finance-pjum-review.mjs';
import {attachEmailEvidence} from './um-email-evidence.mjs';
import {donationDocumentsQuery,receiptEvidence} from './donation-bank-documents.mjs';
import {preciseOpening} from './opening-precision.mjs';
import {groupedPlan} from './finance-grouped-posting.mjs';
import {applyDocumentDates,splitRealizations} from './finance-document-dates.mjs';
import {bankNoteSignature,parseAllocation,allocationSignature} from './pjum-match.mjs';
import {projectEvidence,parseRestoration} from './restoration.mjs';
import {bankIdentity, monthlyPayrollPayments, payrollBankEntries, bankFeeEntries, pjumRecognition, pjumBankEntries} from './finance-monthly-sources.mjs';
import {manualJournalForm, readManualJournals} from './finance-manual-journal.mjs';
import {settlementLines,settlementPanel} from './invoice-settlement.mjs';
import {financeDashboardAccess,financeOwner} from './finance-access.mjs';
import {groupedRefundReview, financeProject, readIntegratedFinance} from './finance-integration.mjs';

const bank = 'Bank';
const advance = 'Uang muka kegiatan';
const payable = 'Utang penggantian biaya';
const expense = 'Realisasi kegiatan (akun perlu dipetakan)';
const accountLabel = name => name === expense ? 'Realisasi kegiatan' : name;
const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);
const idr = new Intl.NumberFormat('id-ID', {style: 'currency', currency: 'IDR',minimumFractionDigits:0,maximumFractionDigits:2});
const money = amount => idr.format(amount / 100);
const dateWib = new Intl.DateTimeFormat('sv-SE', {timeZone: 'Asia/Jakarta'});
function evidenceDate(value) {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? dateWib.format(date) : null;
}

function netMovement(debit, credit) {
  if (debit === credit) return money(0);
  return money(Math.abs(debit - credit)) + (debit > credit ? ' debit' : ' kredit');
}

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
    if (!request.paid || request.reports?.some(r=>r.auditShare)) continue;

    const approvedReports = request.reports.filter(report => report.approved);
    if (request.refund > request.amount - Math.min(request.amount, request.approved) ||
        request.reimbursement > Math.max(0, request.approved - request.amount)) {
      issues.push(request.number);
      continue;
    }

    const add = (stage, debit, credit, amount, reports = [], date, bankReference) => {
      if (amount > 0) entries.push({stage, debit, credit, amount, reports,
        source: reports.map(report => report.number).join(', ') || request.number,
        advance: request.number, requestId: request.id,
        ...(date ? {date} : {}), ...(bankReference ? {bankReference} : {})});
    };
    const appliedAdvance = Math.min(request.amount, request.approved);
    add('Pencairan UM', advance, bank, request.amount, [], evidenceDate(request.paymentDate), request.paymentReference);
    const approvalDates = approvedReports.map(report => evidenceDate(report.approvalDate));
    const approvalDate = approvalDates.every(date => date && date === approvalDates[0])
      ? approvalDates[0] : null;
    const parts=splitRealizations(request,approvedReports);
    if(parts){
      for(const {report,date} of parts)add('Realisasi PJUM',expense,advance,report.amount,[report],date);
    }else add('Realisasi PJUM', expense, advance, appliedAdvance, approvedReports, approvalDate);
    add('Selisih lebih PJUM', expense, payable, request.approved - appliedAdvance, approvedReports, approvalDate);
    for (const settlement of request.settlements ?? [
      {kind: 'refund', amount: request.refund}, {kind: 'reimbursement', amount: request.reimbursement},
    ]) {
      const reports = settlement.reportId
        ? request.reports.filter(report => report.id === settlement.reportId) : approvedReports;
      const isRefund = settlement.kind === 'refund';
      add(isRefund ? 'Setoran kembali terverifikasi' : 'Penggantian biaya terverifikasi',
        isRefund ? bank : payable, isRefund ? advance : bank,
        settlement.amount, reports, evidenceDate(settlement.date), settlement.reference);
    }
  }
  entries.sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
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

const staffRepaymentDates = new Map([
  ['2026-01-28', 18], ['2026-02-27', 19], ['2026-03-11', 20], ['2026-04-25', 21],
  ['2026-05-26', 22], ['2026-06-25', 23], ['2026-07-28', 24], ['2026-08-26', 25],
]);

function staffRepaymentDrafts(rows) {
  const byDate = new Map();
  for (const row of rows) {
    const stage = staffRepaymentDates.get(row.date);
    const recordedStage = String(row.description ?? '').match(/\bangsuran\s+(?:(?:ke|tahap)[\s-]*)?(\d+)\b/i);
    if (!stage || row.dateIssue || !row.id || row.debit !== 0 || row.credit !== 100_000_000 ||
        Number(recordedStage?.[1]) !== stage) continue;
    const candidates = byDate.get(row.date) ?? [];
    candidates.push(row);
    byDate.set(row.date, candidates);
  }
  return [...staffRepaymentDates.keys()].flatMap(date => {
    const candidates = byDate.get(date) ?? [];
    return candidates.length === 1 ? candidates : [];
  });
}

const staffPostingKey = 'journal_staff_repayments_2026_18_25';
const staffBankKey = 'finance_bank_history_v1';
const staffBankIds = [11, 28, 36, 44, 59, 74, 88, 104].map(index => '2026:' + index + ':0');

async function repaymentSetting(env, key) {
  return (await env.DB.prepare('SELECT setting_value FROM finance_settings WHERE setting_key=?').bind(key).first())?.setting_value ?? null;
}

function repaymentRows(raw) {
  return staffRepaymentDrafts(raw ? JSON.parse(raw).rows ?? [] : []);
}

function completeRepayments(rows) {
  return rows.length === staffBankIds.length && rows.every((row, i) => row.id === staffBankIds[i]);
}

export async function postStaffRepayments(req, env, email) {
  const headers = {'Cache-Control': 'private, no-store'};
  if (req.method !== 'POST') return new Response('Metode tidak didukung.', {status: 405, headers});
  if (!email || req.headers.get('Origin') !== new URL(req.url).origin) {
    return new Response('Akses ditolak.', {status: 403, headers});
  }
  const redirect = () => new Response(null, {status: 303, headers: {
    ...headers, Location: '/finance/journal?project=Piutang#pelunasan-piutang',
  }});
  if (await repaymentSetting(env, staffPostingKey)) return redirect();

  const raw = await repaymentSetting(env, staffBankKey);
  const rows = repaymentRows(raw);
  if (!completeRepayments(rows)) {
    return new Response('Delapan ID mutasi asal belum seluruhnya cocok.', {status: 409, headers});
  }
  const batch = {
    number: 'JV-2026-PIUTANG-STAF-18-25',
    postedAt: new Date().toISOString(),
    postedBy: email,
    rows: rows.map(({id, date, description, reference, credit}) => ({
      id, date, description, reference, credit, debitCode: '1102', creditCode: '1121',
    })),
  };
  await env.DB.prepare(
    'INSERT INTO finance_settings (setting_key, setting_value) ' +
    'SELECT ?, ? WHERE EXISTS (SELECT 1 FROM finance_settings WHERE setting_key=? AND setting_value=?) ' +
    'ON CONFLICT(setting_key) DO NOTHING'
  ).bind(staffPostingKey, JSON.stringify(batch), staffBankKey, raw).run();
  return await repaymentSetting(env, staffPostingKey) ? redirect()
    : new Response('Register bank berubah saat posting. Periksa kembali sebelum mencoba ulang.', {status: 409, headers});
}

async function renderStaffRepaymentDrafts(env, canPost) {
  const saved = await repaymentSetting(env, staffPostingKey);
  const posting = saved ? JSON.parse(saved) : null;
  const rows = posting?.rows ?? repaymentRows(await repaymentSetting(env, staffBankKey));
  const total = rows.reduce((sum, row) => sum + row.credit, 0);
  const status = posting
    ? '<dl class="journal-meta"><div><dt>Nomor jurnal</dt><dd>' + escape(posting.number) + '</dd></div>' +
      '<div><dt>Tanggal pembukuan</dt><dd>' + escape(dateWib.format(new Date(posting.postedAt))) + '</dd></div>' +
      '<div><dt>Status</dt><dd>Dibukukan</dd></div></dl>'
    : '<p class="note">' + rows.length + ' dari ' + staffRepaymentDates.size + ' angsuran cocok dengan mutasi bank.</p>';
  const postAction = !posting && canPost && completeRepayments(rows)
    ? '<form class="journal-action" method="post" action="/finance/journal/staff-repayments"><button type="submit">Bukukan 8 angsuran</button></form>' : '';
  return `<section id="pelunasan-piutang" aria-label="Jurnal pelunasan piutang staf">
<h2>${posting ? 'Jurnal pelunasan piutang staf' : 'Usulan jurnal pelunasan piutang staf'}</h2>
${status}
${rows.length ? `<div class="table-wrap" tabindex="0" role="region" aria-label="Rincian angsuran">
<table><thead><tr><th scope="col">Tanggal</th><th scope="col">Transaksi bank</th><th scope="col">Debit</th><th scope="col">Kredit</th><th scope="col">Nominal per sisi</th></tr></thead><tbody>
${rows.map(row => `<tr><td class="journal-date">${escape(row.date)}</td><td>${escape(row.description)}<br><small>Mutasi ${escape(row.id)} · Ref. ${escape(row.reference || '—')}</small></td><td>1102 · Bank</td><td>1121 · Piutang staf</td><td>${money(row.credit)}</td></tr>`).join('')}
</tbody><tfoot><tr><th scope="row" colspan="4">Total per sisi</th><td>${money(total)}</td></tr></tfoot></table></div>` : ''}
${postAction}
${posting ? `<h3 id="buku-besar-piutang">Buku besar</h3>
<div class="table-wrap" tabindex="0" role="region" aria-label="Buku besar pelunasan piutang staf"><table><thead><tr><th scope="col">Akun</th><th scope="col" class="amount">Debit</th><th scope="col" class="amount">Kredit</th></tr></thead><tbody>
<tr><th scope="row">1102 · Bank</th><td class="amount">${money(total)}</td><td>${money(0)}</td></tr>
<tr><th scope="row">1121 · Piutang staf</th><td class="amount">${money(0)}</td><td>${money(total)}</td></tr>
</tbody></table></div>` : ''}
<p class="journal-action"><a href="/finance">Buka Mutasi Rekening</a></p></section>`;
}

const umPostingPrefix = 'journal_bank_posting:';
const umOrigin = '/finance/journal?view=jurnal&status=posted';
const umStage = 'Pencairan UM';
const pjumPostingPrefix = 'journal_pjum_posting:';
const automaticActor = 'Sistem · Jurnal bulanan';

function matchedAdvance(request, statements) {
  const reference = String(request.paymentReference ?? '').trim();
  const ref = value => String(value ?? '').trim().replace(/^0+(?=\d)/,'');
  const date = evidenceDate(request.paymentDate);
  if (!request.paid || !date || !/^\d{6,}$/.test(reference)) return null;
  const found = statements.filter(row => bankIdentity(row.id) && !row.dateIssue && row.date === date &&
    (ref(row.reference) === ref(reference) ||
      Array.from(String(row.description ?? '').matchAll(/\b(?:CK|JM|SA)\s+(\d+)\b/gi), hit=>ref(hit[1])).includes(ref(reference))));
  if(found.length!==1||found[0].debit!==request.amount||found[0].credit!==0)return null;
  const row=found[0];
  const identity=bankIdentity(row.id);
  if(statements.some(other=>other!==row&&bankIdentity(other.id)===identity))return null;
  return {identity,date,reference,bankId:row.id};
}

async function postedBankEntries(env) {
  const result = await env.DB.prepare(
    "SELECT setting_value FROM finance_settings WHERE setting_key GLOB 'journal_bank_posting:*'"
  ).all();
  return result.results.map(row=>JSON.parse(row.setting_value));
}

async function saveVerifiedAdvance(env, bankRaw, project, request, match, actor) {
  const key = umPostingPrefix + match.identity;
  const id = request.id;
  const record={
    date:match.date, source:'JV-'+match.identity.replace(':','-UM-'), stage:umStage,
    project:project.id, requestId:id, advance:request.number, url:request.url,
    debit:'117 · Uang muka kegiatan', credit:'1102 · Bank', amount:request.amount,
    bankReference:match.reference, bankId:match.bankId, posted:true,
    postedAt:new Date().toISOString(), postedBy:actor,
  };
  const result = await env.DB.prepare(
    "INSERT INTO finance_settings (setting_key, setting_value) SELECT ?, ? "+
    "WHERE EXISTS (SELECT 1 FROM finance_settings WHERE setting_key=? AND setting_value=?) "+
    "AND NOT EXISTS (SELECT 1 FROM finance_settings WHERE setting_key GLOB ? AND json_extract(setting_value,'$.requestId')=? AND json_extract(setting_value,'$.stage')='Pencairan UM') "+
    "ON CONFLICT(setting_key) DO NOTHING"
  ).bind(key,JSON.stringify(record),staffBankKey,bankRaw,umPostingPrefix+'*',id).run();
  return result?.meta?.changes ? 1 : 0;
}

async function postedPjumEntries(env) {
  const {results} = await env.DB.prepare(
    "SELECT setting_value FROM finance_settings WHERE setting_key GLOB 'journal_pjum_posting:*'"
  ).all();
  return results.flatMap(row => JSON.parse(row.setting_value));
}

async function saveMonthlyPosting(env, bankRaw, key, value) {
  const result = await env.DB.prepare(
    'INSERT INTO finance_settings (setting_key, setting_value) SELECT ?, ? ' +
    'WHERE EXISTS (SELECT 1 FROM finance_settings WHERE setting_key=? AND setting_value=?) ' +
    'ON CONFLICT(setting_key) DO NOTHING'
  ).bind(key, JSON.stringify(value), staffBankKey, bankRaw).run();
  return result.meta.changes ? 1 : 0;
}

export async function postPriorMonthJournals(env, scheduledTime) {
  const [year, month] = dateWib.format(new Date(scheduledTime)).split('-').map(Number);
  const period = new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 7);
  const inPeriod = date => date?.startsWith(period + '-');
  const bankRaw = await repaymentSetting(env, staffBankKey);
  const statements = bankRaw ? JSON.parse(bankRaw).rows ?? [] : [];
  if (!bankRaw) return 0;

  const data = await readIntegratedFinance(env, undefined, {includeApprovalEvents:true});
  const legacyRaw = await repaymentSetting(env, staffPostingKey);
  const legacy = new Set((legacyRaw ? JSON.parse(legacyRaw).rows : []).map(row => bankIdentity(row.id)));
  const existingBank = await postedBankEntries(env);
  const advances = new Map(existingBank.filter(entry => entry.stage === umStage).map(entry => [entry.requestId, entry]));
  const recognized = new Map();
  for (const entry of await postedPjumEntries(env)) {
    const lines = recognized.get(entry.requestId) ?? [];
    lines.push(entry);
    recognized.set(entry.requestId, lines);
  }
  const monthlyManual = (await readManualJournals(env)).filter(entry => inPeriod(entry.date));
  const orders = data.projects.flatMap(project => project.requests.map(request => ({project, request})));
  const counts = new Map();
  for (const row of statements) {
    const id = bankIdentity(row.id);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const uniqueRows = new Map(statements.filter(row => inPeriod(row.date) && counts.get(bankIdentity(row.id)) === 1 && bankIdentity(row.id))
    .map(row => [bankIdentity(row.id), row]));
  const preliminary = [];
  const add = (entry, advance = null) => preliminary.push({entry, advance});
  for (const {project, request} of orders) {
    if (!inPeriod(evidenceDate(request.paymentDate))) continue;
    const match = matchedAdvance(request, statements);
    if (match) add({bankId:match.bankId}, {project, request, match});
  }

  for (const entry of payrollBankEntries(await monthlyPayrollPayments(env, period), uniqueRows)) add(entry);
  for (const entry of bankFeeEntries(uniqueRows)) add(entry);

  // Reserve any plausible PJUM settlement before posting a different interpretation of its bank row.
  for (const {project, request} of orders) {
    const report = request.reports.find(report => report.approved);
    if (!report) continue;
    const approval = evidenceDate(report.approvalDate);
    const lines = recognized.get(request.id) ?? pjumRecognition(project, request, approval, {date:'',amount:request.amount});
    for (const entry of pjumBankEntries(project, request, uniqueRows, lines)) {
      add(entry);
    }
  }
  const claims = new Map();
  for (const {entry} of preliminary) {
    const id = bankIdentity(entry.bankId);
    claims.set(id, (claims.get(id) ?? 0) + 1);
  }
  const bankClaims = new Set(existingBank.map(entry => bankIdentity(entry.bankId)));
  const available = entry => {
    const id = bankIdentity(entry.bankId);
    const row = uniqueRows.get(id);
    return row && claims.get(id) === 1 && !legacy.has(id) && !bankClaims.has(id) &&
      !monthlyManual.some(journal => journal.date === row.date && (row.debit
        ? journal.credit === '1102 · Bank' && journal.amount === row.debit
        : journal.debit === '1102 · Bank' && journal.amount === row.credit));
  };
  const posted = entry => ({...entry, posted:true, postedAt:new Date().toISOString(), postedBy:automaticActor});
  let count = 0;
  for (const {entry, advance} of preliminary) {
    if (!advance || !available(entry)) continue;
    const {project, request, match} = advance;
    const saved = await saveVerifiedAdvance(env, bankRaw, project, request, match, automaticActor);
    count += saved;
    if (saved) advances.set(request.id, {date:match.date, amount:request.amount});
  }
  for (const {project, request} of orders) {
    if (recognized.has(request.id) || !request.paid || journalPreview({requests:[request]}).issues.length) continue;
    // A workflow excess has to pass the approval, proof and bank checks together.
    if(request.approved>request.amount&&request.id.startsWith('UM-WORKFLOW-')&&
       (request.status==='settlement'||await env.DB.prepare("SELECT 1 FROM yg_advance_events WHERE request_id=? AND action='settle' AND json_extract(snapshot,'$.verifiedPostingV1')=1").bind(request.id.slice(12)).first()))continue;
    const approval = evidenceDate(request.reports.find(report => report.approved)?.approvalDate);
    if (!inPeriod(approval)) continue;
    const lines = pjumRecognition(project, request, approval, advances.get(request.id));
    if (!lines.length || lines.some(line => monthlyManual.some(entry => entry.date === line.date &&
      entry.project === line.project && entry.credit === line.credit && entry.amount === line.amount))) continue;
    const saved = await saveMonthlyPosting(env, bankRaw, pjumPostingPrefix + request.id, lines.map(posted));
    count += saved;
    if (saved) recognized.set(request.id, lines);
  }
  for (const {entry, advance} of preliminary) {
    if (advance || entry.needsReview || !available(entry)) continue;
    if (entry.kind === 'pjum-settlement' && !recognized.has(entry.requestId)) continue;
    count += await saveMonthlyPosting(env, bankRaw, umPostingPrefix + bankIdentity(entry.bankId), posted(entry));
  }
  return count;
}

export async function postVerifiedAdvance(req, env, email) {
  const headers={'Cache-Control':'private, no-store'};
  const reply=(message,status)=>new Response(message,{status,headers});
  if(req.method!=='POST')return reply('Metode tidak didukung.',405);
  if(!email||req.headers.get('Origin')!==new URL(req.url).origin)return reply('Akses ditolak.',403);
  if(!req.headers.get('Content-Type')?.startsWith('application/x-www-form-urlencoded'))return reply('Formulir pembukuan tidak valid.',400);
  const body=new URLSearchParams(await req.text());
  const id=body.get('um');
  const bankId=body.get('mutasi');
  if(!id||id.length>180||!bankIdentity(bankId))return reply('Rincian UM atau mutasi tidak valid.',400);
  const bankRaw=await repaymentSetting(env,staffBankKey);
  const data=await readIntegratedFinance(env);
  const project=data.projects.find(item=>item.requests.some(request=>request.id===id));
  const request=project?.requests.find(item=>item.id===id);
  const bankRows=bankRaw?JSON.parse(bankRaw).rows??[]:[];
  const match=request&&matchedAdvance(request,bankRows);
  if(!match||match.bankId!==bankId)return reply('Tanggal, referensi dan nominal UM perlu dicocokkan ulang.',409);
  const legacy=await repaymentSetting(env,staffPostingKey);
  if(legacy&&JSON.parse(legacy).rows.some(row=>bankIdentity(row.id)===match.identity))return reply('Mutasi sudah dibukukan.',409);
  const key = umPostingPrefix + match.identity;
  await saveVerifiedAdvance(env, bankRaw, project, request, match, email);
  const saved=await repaymentSetting(env,key);
  if(!saved||JSON.parse(saved).requestId!==id)return reply('Mutasi sudah digunakan atau register berubah. Periksa ulang.',409);
  return new Response(null,{status:303,headers:{...headers,Location:umOrigin}});
}

const openingAccountLabels = new Map([
  ['1102','Bank'], ['1121','Piutang lain-lain'], ['117','Uang muka kegiatan'],
  ['1201','Aset tetap — biaya perolehan'], ['1209','Akumulasi penyusutan'],
  ['2121','Beban yang masih harus dibayar'], ['2131','Pendapatan diterima di muka'],
  ['3101','Aset neto tanpa pembatasan'],
]);
const journalViews = [
  ['jurnal', 'Jurnal Umum', ''], ['buku-besar', 'Buku Besar', ''],
  ['rekonsiliasi-bank', 'Rekonsiliasi Mandiri', ''], ['saldo', 'Saldo Awal & Bagan Akun', '#saldo-awal'],
];
const journalNav = current => '<nav aria-label="Menu pembukuan"><a href="/finance/controls">Kontrol pembukuan</a>' + journalViews.map(([id, label, anchor]) =>
  `<a href="?view=${id}${anchor}"${(current === id || current === 'rekonsiliasi' && id === 'rekonsiliasi-bank') ? ' aria-current="page"' : ''}>${label}</a>`).join('') + '</nav>';

const bankNotePrefix = 'journal_bank_note:';
const bankNoteFilters = ['sampai', 'mutasi', 'cari', 'bulan', 'bukti'];


export async function bankReviewIndex(env,history,notes=undefined){
 if(notes===undefined)notes=await readBankNotes(env);
 const groups=new Map();
 for(const row of history.rows){
  const id=bankIdentity(row.id);
  if(!id||!id.startsWith(history.coverage.at(-1).year+':'))continue;
  if(!groups.has(id))groups.set(id,[]);
  groups.get(id).push(row);
 }
 return Object.fromEntries(Array.from(groups,([id,rows])=>{
  const signature=bankNoteSignature(rows);
  const records=notes.get(id)||[];
  const current=records.filter(n=>n.signature===signature).sort((a,b)=>b.at.localeCompare(a.at));
  if(!current.length)return [id,records.length?'Versi lama':'Tanpa catatan'];
  const open=/belum (?:dapat diperiksa|lengkap|ditemukan|tersedia|cocok|diterima)|perlu konfirmasi/i.test(current[0].text);
  return [id,open?'Tinjau catatan':'Ada catatan'];
 }));
}
export async function readBankNotes(env) {
  const {results} = await env.DB.prepare(
    "SELECT setting_value FROM finance_settings WHERE setting_key GLOB 'journal_bank_note:*' ORDER BY setting_key"
  ).all();
  const notes = new Map();
  for (const row of results) {
    const note = JSON.parse(row.setting_value);
    const history = notes.get(note.bankId) ?? [];
    history.push(note);
    notes.set(note.bankId, history);
  }
  return notes;
}

// Work in cents. A shared cheque and every linked installment form one posting unit.
export function archiveJournalPlan(projects,rows,existing,seed){
 const items=projects.flatMap(project=>project.requests.flatMap(request=>{
  const report=request.reports?.length===1&&request.reports[0];
  const proof=report?.autoApproval;
  return proof?.source==='archive_bank_match'&&proof.payments?.length?[{project,request,report,proof}]:[];
 }));
 const banks=new Set([seed]),members=new Set();
 let size;
 do{
  size=banks.size;
  for(const item of items)if(item.proof.payments.some(p=>banks.has(p.bank))){
   members.add(item);
   for(const p of item.proof.payments)banks.add(p.bank);
  }
 }while(size!==banks.size);
 if(!members.size)return [];
 const entries=[],refunds=new Set();
 for(const {project,request:r,report,proof} of members){
  const parts=proof.payments, date=parts[0].date;
  if(!r.paid||!report.approved||r.reimbursement||r.underReview||r.draft||r.approved+r.refund!==r.amount||
    parts.reduce((a,p)=>a+p.share*100,0)!==r.amount||parts.some(p=>p.key!==project.id||p.date!==date||p.actual*100!==r.approved||p.paid>date)||
    new Set(parts.map(p=>p.bank)).size!==parts.length||existing.some(x=>x.requestId===r.id||x.reports?.some(y=>y.id===report.id)))return [];
  const common={project:project.id,requestId:r.id,advance:r.number,url:r.url||report.url,reports:[report]};
  for(const p of parts){
   const b=rows.find(x=>bankIdentity(x.id)===p.bank);
   if(!b||b.date!==p.paid||b.dateIssue||!Number.isSafeInteger(p.share*100)||p.share<=0)return [];
   entries.push({...common,stage:umStage,date:b.date,bankId:p.bank,bankReference:b.reference,
    source:'JV-UM-'+p.bank+'-'+r.id,debit:'117 · Uang muka kegiatan',credit:'1102 · Bank',amount:p.share*100});
  }
  // Use the verified report date for expense recognition, never as a signature date.
  const lines=pjumRecognition(project,r,date,{date:parts.map(p=>p.paid).sort().at(-1),amount:r.amount});
  if(lines.length!==1||lines[0].amount!==r.approved)return [];
  entries.push({...lines[0],dateBasis:'Tanggal laporan PJUM arsip'});
  if(!r.refund)continue;
  const id=bankIdentity(proof.refund),matches=rows.filter(x=>bankIdentity(x.id)===id),b=matches[0];
  const settlement=r.settlements?.[0];
  if(!id||refunds.has(id)||matches.length!==1||b.id!==proof.refund||b.dateIssue||b.credit!==r.refund||b.debit!==0||
    financeProject(b.project)!==project.id||r.settlements.length!==1||settlement.kind!=='refund'||settlement.reportId!==report.id||
    settlement.date!==b.date||settlement.amount!==b.credit||settlement.reference!==b.reference)return [];
  refunds.add(id);
  entries.push({...common,kind:'pjum-settlement',stage:'Setoran kembali terverifikasi',date:b.date,bankId:id,
   bankReference:b.reference,source:'JV-PJUM-BANK-'+id,debit:'1102 · Bank',credit:'117 · Uang muka kegiatan',amount:b.credit});
 }
 for(const id of banks){
  const physical=rows.filter(b=>bankIdentity(b.id)===id);
  const lines=entries.filter(e=>e.bankId===id);
  if(!physical.length||physical.some(b=>b.credit||b.debit<=0||b.dateIssue||b.date!==physical[0].date))return [];
  for(const project of new Set([...physical.map(b=>financeProject(b.project)),...lines.map(l=>l.project)])){
   if(physical.filter(b=>financeProject(b.project)===project).reduce((n,b)=>n+b.debit,0)!==
      lines.filter(e=>e.project===project).reduce((n,e)=>n+e.amount,0))return [];
  }
  for(const e of lines)e.splitCount=lines.length;
 }
 for(const x of existing){
  const id=bankIdentity(x.bankId);
  if(banks.has(id)||refunds.has(id))return [];
  if(entries.some(e=>e.source===x.source||e.date===x.date&&(
    e.amount===x.amount&&(e.credit===x.credit||e.debit===x.debit)||
    e.bankId&&e.credit===x.credit&&entries.filter(l=>l.bankId===e.bankId).reduce((n,l)=>n+l.amount,0)===x.amount)))return [];
 }
 return entries.sort((a,b)=>a.date.localeCompare(b.date)||a.source.localeCompare(b.source));
}

// Record only cash movements. Expense recognition still requires a separate PJUM.
// Older restoration requests use the partner as their project. Keep this
// resolution local to split cash previews, never change PJUM eligibility.
function splitRequests(projects,project,parts){
 const fileId=url=>String(url||'').match(/^https:\/\/(?:docs|drive)\.google\.com\/(?:[^?#]*?\/d\/|open\?id=)([a-zA-Z0-9_-]+)/)?.[1];
 const restorationFiles=parts.flatMap(p=>p.evidence||[]).filter(e=>
   /^PUM_PJUM_Restorasi Fase 1 dan Fase 2 AK\.xlsx$/i.test(e.label?.trim()||'')&&
   /^https:\/\/docs\.google\.com\/spreadsheets\/d\//.test(e.url));
 const urls=[...new Set(restorationFiles.map(e=>e.url))];
 return projects.flatMap(g=>g.requests.flatMap(r=>{
  const legacy=project==='RESTO'&&(/^(Aliansi Kolibri|AK|RESTO|Restorasi (Ekosistem )?Hutan Imbo Putui)$/i.test(g.id)||/^UM-\d{4}-RESTORASI-\d+$/.test(r.id)&&!/^CORE|^AK_CORE/.test(g.id))&&
    /^Monitoring Restorasi Hutan Fase 1 dan Fase 2$/i.test(r.title?.trim()||'')&&urls.length===1;
  if(legacy&&r.paid&&r.paymentDate&&(!r.url||/^https:\/\/mail\.google\.com\//.test(r.url)||fileId(r.url)&&fileId(r.url)===fileId(urls[0])))
    return [{...r,url:urls[0],archiveProject:g.id}];
  if(financeProject(g.id)===project)return [r];
  return [];
 }));
}

// The approved claims and the verified statement are the basis of this compound posting.
const chequeId='2026:159';
const chequeDate='2026-12-21';
const chequeParts=[
 {project:'PENABULU',amount:4530000000,account:'117 · Uang muka kegiatan',stage:'UM 07 Penabulu Q3'},
 {project:'YG',amount:1091320000,account:'Utang penggantian biaya',stage:'Pelunasan KPB 1 PPh 21',claim:1},
 {project:'APRIL',amount:2733400000,account:'5201 · Beban kegiatan program',stage:'KPB 2 APRIL Dayun · realisasi pertama',claim:2},
];
export function cheque699042Plan(rows,existing,id){
 if(id!==chequeId)return [];
 const parts=rows.filter(r=>bankIdentity(r.id)===id);
 if(parts.length!==3||new Set(parts.map(r=>r.id)).size!==3||
    parts.some(r=>r.date!==chequeDate||r.dateIssue||r.credit!==0||!/cash withdrawal 699042/i.test(r.description||''))||
    !chequeParts.every(p=>parts.some(r=>financeProject(r.project)===p.project&&r.debit===p.amount))||
    existing.some(e=>bankIdentity(e.bankId)===id||
      (e.credit==='1102 · Bank'&&e.date===chequeDate&&
       (e.amount===8354720000||chequeParts.some(p=>e.amount===p.amount)))||
      (financeProject(e.project)==='APRIL'&&e.amount===2733400000&&
       ['5201 · Beban kegiatan program','Utang penggantian biaya','2121 · Beban yang masih harus dibayar'].includes(e.debit))))return [];
 return chequeParts.map(p=>({source:'JV-699042-'+p.project,stage:'Cek 699042 · '+p.stage,date:chequeDate,
  project:p.project,amount:p.amount,debit:p.account,credit:'1102 · Bank',bankId:id,splitCount:3,
  requestId:'check-699042-'+p.project,...(p.claim?{url:'/finance/advances/claims/'+(p.claim+1)+'#rincian'}:{})}));
}

export function splitAdvancePlan(projects,rows,existing,id,notes) {
 if(!id || bankIdentity(id)!==id || notes.get(id)?.some(n=>n.parts?.length))return [];
 const parts=rows.filter(r=>bankIdentity(r.id)===id);
 if(parts.length<2||new Set(parts.map(r=>r.id)).size!==parts.length||
    new Set(parts.map(r=>financeProject(r.project))).size!==parts.length)return [];
 const {date,reference}=parts[0];
 if(!date||!date.startsWith(id.slice(0,4)+'-')||!/^20\d\d-\d\d-\d\d$/.test(date)||
    !Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)return [];
 const total=parts.reduce((n,r)=>n+r.debit,0);
 if(!Number.isSafeInteger(total)||existing.some(e=>bankIdentity(e.bankId)===id||
   (e.date===date&&e.credit==='1102 · Bank'&&(total===e.amount||parts.some(r=>r.debit===e.amount)))))return [];
 const result=[];
 const ref=x=>String(x||'').trim().replace(/^0+(?=\d)/,'');
 const doc=x=>String(x||'').match(/^https:\/\/(?:docs|drive)\.google\.com\/(?:[^?#]*?\/d\/|open\?id=)([a-zA-Z0-9_-]+)/)?.[1];
 if(!parts.some(p=>/\bUM\b|uang muka/i.test(p.description||'')))return [];
 for(const p of parts){
  const project=financeProject(p.project);
  if(!p.project||p.dateIssue||p.date!==date||p.credit!==0||!Number.isSafeInteger(p.debit)||p.debit<=0||
     (!/\bUM\b|uang muka/i.test(p.description||'')&&(!ref(reference)||ref(p.reference)!==ref(reference))))return [];
  const docs=(p.evidence||[]).filter(e=>/\bP?UM(?:[^a-z]|$)/i.test(e.label||'')&&doc(e.url));
  const candidates=splitRequests(projects,project,parts).filter(r=>{
   if(!r.paid||r.amount!==p.debit)return false;
   const bankRef=ref(p.reference||reference),requestRef=ref(r.paymentReference);
   const sameRef=/^\d{6,}$/.test(bankRef)&&requestRef===bankRef;
   if(/^\d{6,}$/.test(requestRef)&&/^\d{6,}$/.test(bankRef)&&!sameRef)return false;
   return r.paymentDate?evidenceDate(r.paymentDate)===date:
    sameRef||docs.some(e=>doc(e.url)===doc(r.url));
  });
  if(candidates.length!==1)return [];
  const r={...candidates[0]};
  if((!r.url||/^https:\/\/mail\.google\.com\//.test(r.url))&&docs.length===1)r.url=docs[0].url;
  if(r.archiveProject&&evidenceDate(r.paymentDate)!==date)return [];
  if(!r.id||!r.number||!r.url||!/^https:\/\/(docs|drive)\.google\.com\/|^\/finance\//.test(r.url)||
     existing.some(e=>e.requestId===r.id&&e.stage===umStage)||result.some(e=>e.requestId===r.id))return [];
  result.push({source:'JV-UM-'+id+'-'+r.id,stage:umStage,project,requestId:r.id,advance:r.number,url:r.url,...(r.archiveProject?{archiveProject:r.archiveProject}:{}),
   date,bankId:id,bankReference:p.reference||reference||'',amount:p.debit,splitCount:parts.length,
   debit:'117 · Uang muka kegiatan',credit:'1102 · Bank'});
 }
 return result;
}

export async function writeArchiveJournal(env,plan,bankRaw,version,email){
 if(!plan.length)return false;
 const seen=new Set(),at=new Date().toISOString();
 const grouped=new Map(),batch=[];
 for(const e of plan){
  const posted={...e,posted:true,postedAt:at,postedBy:email,archiveBatch:true};
  const key=e.bankId?umPostingPrefix+e.bankId+(seen.has(e.bankId)?':part:'+e.requestId:''):pjumPostingPrefix+e.requestId;
  seen.add(e.bankId);
  if(e.bankId)batch.push([key,JSON.stringify(posted)]);
  else{
   if(!grouped.has(key))grouped.set(key,[]);
   const lines=grouped.get(key);
   if(lines.some(l=>l.source===posted.source))return false;
   lines.push(posted);
  }
 }
 for(const [key,lines] of grouped)batch.push([key,JSON.stringify(lines)]);
 // One SQLite statement. A key collision aborts the entire insert.
 const result=await env.DB.prepare(`INSERT INTO finance_settings(setting_key,setting_value)
 SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]') FROM json_each(?)
 WHERE (SELECT setting_value FROM finance_settings WHERE setting_key=?)=?
 AND (SELECT count(*) FROM finance_settings WHERE setting_key GLOB 'journal_*')=?`)
 .bind(JSON.stringify(batch),staffBankKey,bankRaw,version).run();
 return [batch.length,2*batch.length].includes(result.meta.changes);
}

// A verified bank return is not, on its own, evidence of a posted advance.
export function refundReview(projects,rows,existing,id){
 const physical=rows.filter(b=>bankIdentity(b.id)===id);
 if(!id||physical.length!==1)return null;
 const b=physical[0];
 if(b.dateIssue||!b.date||b.debit!==0||!Number.isSafeInteger(b.credit)||b.credit<=0)return null;
 const candidates=[],sameAmount=[],sameDay=[];
 const projectId=financeProject(b.project);
 for(const project of projects){
  if(project.id!==projectId)continue;
  for(const request of project.requests){
   for(const item of request.settlements??[]){
    if(item.kind!=='refund')continue;
    const day=evidenceDate(item.date);
    if(item.amount===b.credit)sameAmount.push(day);
    if(day===b.date)sameDay.push(item.amount);
    if(day===b.date&&item.amount===b.credit)candidates.push({project,request,item});
   }
  }
 }
 const hold=reason=>({reason,plan:[]});
 if(!candidates.length){
  if(!/sisa um|kelebihan um/i.test(b.description||''))return null;
  if(sameAmount.length)return hold('Nominal cocok. Tanggal PJUM (WIB): '+sameAmount.map(day=>day||'belum tercatat').join(', ')+'.');
  if(sameDay.length)return hold('Tanggal cocok. Nilai setoran PJUM: '+sameDay.map(money).join(', ')+'.');
  return hold('Belum ditemukan setoran PJUM pada proyek '+projectId+' untuk tanggal atau nominal ini.');
 }
 if(candidates.length!==1||rows.filter(x=>x.date===b.date&&x.credit===b.credit&&financeProject(x.project)===projectId).length!==1)
  return hold('Lebih dari satu kandidat mutasi atau PJUM.');
 const {project,request:r,item}=candidates[0];
 const used=(row,key)=>existing.some(e=>bankIdentity(e.bankId)===key||
  (e.date===row.date&&e.amount===(row.credit||row.debit)&&(row.credit?e.debit:e.credit)==='1102 · Bank'));
 if(used(b,id))return hold('Periksa jurnal bank yang sudah ada.');
 if(r.reports.length>1){
  const plan=groupedPlan(projects,project,r,rows,existing,id);
  return plan.length?{plan}:hold(r.dateCheck||groupedRefundReview(project,r,rows));
 }
 const report=r.reports.find(v=>v.id===item.reportId);
 if(!r.id||!r.paid||!report?.approved||!report.url||r.reports.length!==1||r.underReview||r.draft)
  return hold('Periksa pencairan UM, persetujuan dan dokumen PJUM.');
 if(r.settlements.length!==1||r.refund!==b.credit||r.amount!==r.approved+r.refund||r.reimbursement)
  return hold('Periksa alokasi. UM harus sama dengan realisasi ditambah setoran.');
 const own=existing.filter(e=>e.requestId===r.id);
 if(own.some(e=>e.project!==project.id||e.kind==='pjum-settlement'||e.stage==='Setoran kembali terverifikasi'))
  return hold('Periksa jurnal penyelesaian UM sebelumnya.');
 const advances=own.filter(e=>e.stage===umStage);
 const plan=[];
 let paid=advances[0];
 if(!paid){
  const m=matchedAdvance(r,rows);
  const debit=m&&rows.find(x=>x.id===m.bankId);
  if(!debit||financeProject(debit.project)!==project.id||used(debit,m.identity)||
     projects.flatMap(p=>p.requests).filter(x=>matchedAdvance(x,rows)?.identity===m.identity).length!==1)
   return hold('Tautkan jurnal pencairan UM ke mutasi asal.');
  paid={date:m.date,source:'JV-'+m.identity.replace(':','-UM-'),stage:umStage,project:project.id,
   requestId:r.id,advance:r.number,url:r.url,debit:'117 · Uang muka kegiatan',credit:'1102 · Bank',
   amount:r.amount,bankReference:m.reference,bankId:m.identity};
  plan.push(paid);
 }
 if(advances.length>1||!paid.date||paid.date>b.date||paid.amount!==r.amount||paid.debit!=='117 · Uang muka kegiatan'||(paid.credit!=='1102 · Bank'&&!(paid.pkuKey&&paid.credit.startsWith('1102.02 '))))
  return hold('Periksa tanggal dan nilai jurnal pencairan UM.');
 const prior=own.filter(e=>e.kind==='pjum'||e.stage==='Realisasi PJUM');
 const lines=pjumRecognition(project,r,evidenceDate(report.approvalDate)||prior[0]?.date,paid);
 if(lines.length!==1||lines[0].date>b.date)return hold('Periksa tanggal persetujuan dan realisasi PJUM.');
 const line=lines[0];
 if(prior.length){
  if(!advances.length||prior.length!==1||prior[0].reports?.[0]?.id!==report.id||
     ['date','amount','debit','credit'].some(k=>prior[0][k]!==line[k]))return hold('Jurnal PJUM berbeda dari laporan.');
 }else{
  if(existing.some(e=>e.reports?.some(v=>v.id===report.id)||(e.project===project.id&&e.credit===line.credit&&e.amount===line.amount&&e.date===line.date)))
   return hold('Periksa kemungkinan duplikasi realisasi PJUM.');
  plan.push(line);
 }
 // Use the same WIB day as journalPreview after confirming the original evidence.
 const normalized={...r,settlements:[{...item,date:evidenceDate(item.date)}]};
 const matched=pjumBankEntries(project,normalized,new Map([[id,b]]),lines);
 if(matched.length!==1||bankIdentity(matched[0].bankId)!==id)return hold('Cocokkan referensi bank dengan laporan pengembalian.');
 plan.push({...matched[0],bankId:id});
 return {plan};
}

// A prior-year residual can be settled without replaying its disbursement or expense.
// Only a full, unique, documented return against an active opening is eligible.
export function openingReturn(opening,rows,entries,notes,id){
 if(!opening?.approvedAt||!opening.id||!id||bankIdentity(id)!==id)return null;
 const bank=rows.filter(b=>bankIdentity(b.id)===id);
 if(bank.length!==1)return null;
 const b=bank[0],year=Number(opening.year),project=financeProject(b.project);
 if(!Number.isInteger(year)||!id.startsWith(year+':')||!b.date?.startsWith(year+'-')||b.dateIssue||
    !/^\d{4}-\d\d-\d\d$/.test(b.date)||!Number.isFinite(Date.parse(b.date))||new Date(b.date).toISOString().slice(0,10)!==b.date||
    b.debit!==0||!Number.isSafeInteger(b.credit)||b.credit<=0||!b.reference||b.reference==='-'||
    !/\bsisa UM\b/i.test(b.description)||!b.evidence?.some(e=>/^https:\/\/(docs|drive)\.google\.com\//.test(e.url))||
    !project||rows.filter(x=>x.date?.startsWith(year+'-')&&financeProject(x.project)===project&&x.credit===b.credit).length!==1)return null;
 const list=notes?.get(id)||[];
 if(list.some(n=>n.parts)||!list.some(n=>financeOwner({role:'admin',email:n.by})&&n.signature===bankNoteSignature(bank)&&
   /audit/i.test(n.text)&&/https:\/\/drive\.google\.com\/file\/d\//.test(n.text)))return null;
 const positions=opening.rows.filter(r=>r.date===year+'-01-01'&&r.code==='117'&&r.d*100===b.credit&&r.c===0);
 if(positions.length!==1)return null;
 const pos=positions[0],refs=pos.notes?.match(/\bUM-\d{4}-\d+\b/g)??[];
 if(refs.length!==1||!refs[0].startsWith('UM-'+(year-1)+'-')||opening.rows.filter(r=>r.code==='117'&&r.notes?.match(/\bUM-\d{4}-\d+\b/g)?.includes(refs[0])).length!==1||
    !pos.name.toUpperCase().split(/\s+/).includes(project.toUpperCase())||
    !/setoran/i.test(pos.notes)||!pos.notes.match(/\b\d{1,2} [A-Za-z]+ \d{4}\b/g)?.includes(new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(b.date))))return null;
 const requestId=refs[0];
 if(entries.some(e=>bankIdentity(e.bankId)===id||e.requestId===requestId||
   (e.amount===b.credit&&(e.credit==='117 · Uang muka kegiatan'||(e.date===b.date&&e.debit==='1102 · Bank')))))return null;
 return {kind:'opening-return',source:'JV-UM-AWAL-'+id,stage:'Pengembalian saldo awal · '+pos.name,
  openingId:opening.id,project,requestId,advance:requestId,date:b.date,amount:b.credit,bankReference:b.reference,bankId:id,
  debit:'1102 · Bank',credit:'117 · Uang muka kegiatan'};
}

export function archivedSalary(rows,existing,id){
 if(!id || bankIdentity(id)!==id)return null;
 const matches=rows.filter(r=>bankIdentity(r.id)===id);
 if(matches.length!==1)return null;
 const [r]=matches;
 if(!/^Gaji staf(?: · alokasi menunggu rincian)?$/.test(r.project)||r.dateIssue||
    !/^\d{4}-\d{2}-\d{2}$/.test(r.date)||!Number.isSafeInteger(r.debit)||r.debit<=0||r.credit!==0)return null;
 const period=r.date.slice(0,7);
 if(existing.some(e=>bankIdentity(e.bankId)===id||
    (e.date===r.date&&e.amount===r.debit&&e.credit==='1102 · Bank')||
    (e.date?.slice(0,7)===period&&e.debit==='511 · Beban gaji'&&e.credit==='1102 · Bank')))return null;
 return {kind:'salary-archive',source:'JV-GAJI-ARSIP-'+id,stage:'Gaji tim · '+period,
  date:r.date,amount:r.debit,project:r.project,bankReference:r.reference||'',bankId:id,
  debit:'511 · Beban gaji',credit:'1102 · Bank',advance:'Form gaji '+period};
}

export function salaryFormLink(value){
 try{
  const u=new URL(value);
  if(u.username||u.password)return '';
  // One canonical URL keeps the existing duplicate check effective across both hosts.
  if(u.origin==='https://staff.yayasangambut.org')u.hostname='finance.yayasangambut.org';
  if((u.origin==='https://finance.yayasangambut.org'&&/^\/finance\/payroll\/pdf\/[a-f0-9-]{36}$/.test(u.pathname))||
    (u.origin==='https://drive.google.com'&&/^\/file\/d\/[\w-]+(?:\/view)?$/.test(u.pathname))||
    (u.origin==='https://docs.google.com'&&/^\/spreadsheets\/d\/[\w-]+(?:\/edit)?$/.test(u.pathname)))return u.href;
 }catch{}
 return '';
}

async function postArchiveJournal(env,user,body,reply){
 if(!financeOwner(user))return reply('Akses ditolak.',403);
 const version=await env.DB.prepare("SELECT count(*) AS n FROM finance_settings WHERE setting_key GLOB 'journal_*'").first();
 const raw=await repaymentSetting(env,staffBankKey);
 const {projects}=await readIntegratedFinance(env,undefined,{reconcileAdvances:false,includeApprovalEvents:body.has('refundBank')});
 const {posted,postedCash,settlements}=await bankSources(env);
 const existing=[...posted,...postedCash,...settlements.flatMap(settlementLines),...await postedPjumEntries(env),...await readManualJournals(env)];
 let plan;
 if(body.has('salaryBank')){
  const id=body.get('salaryBank'), rows=JSON.parse(raw).rows;
  const entry=archivedSalary(rows,existing,id);
  const url=salaryFormLink(body.get('salaryForm'));
  if(!entry||!url||body.get('checkedSalary')!=='yes'||body.get('signature')!==bankNoteSignature(rows.filter(r=>bankIdentity(r.id)===id))||
    ((await readBankNotes(env)).get(id)||[]).some(n=>n.parts?.length)||
    existing.some(e=>e.kind==='salary-archive'&&salaryFormLink(e.url)?.split(/[?#]/)[0].replace(/\/(view|edit)$/,'')===url.split(/[?#]/)[0].replace(/\/(view|edit)$/,'')))
    return reply('Periksa mutasi, tautan form gaji dan kemungkinan jurnal ganda.',409);
  plan=[entry];
  if(JSON.stringify(plan)===body.get('preview')){
   entry.url=url;
   if(body.get('thr')==='yes')entry.stage+=' termasuk THR';
   if(!await writeArchiveJournal(env,plan,raw,version.n,user.email))return reply('Register berubah.',409);
   return new Response(null,{status:303,headers:{Location:'/finance/journal?view=rekonsiliasi-bank&mutasi=semua#mutasi-'+encodeURIComponent(id),'Cache-Control':'no-store'}});
  }
  return reply('Muat ulang pratinjau.',409);
 }
 if(body.has('cheque699042')){
  if(!raw||body.get('confirmed')!=='yes')return reply('Periksa rincian cek dan bukti pembayaran.',400);
  const {results}=await env.DB.prepare("SELECT claim_number,amount,status,payment_date FROM yg_expense_claims WHERE id IN (2,3)").all();
  if(results.length!==2||!chequeParts.filter(p=>p.claim).every(p=>results.some(r=>
   Number(r.claim_number)===p.claim&&r.amount*100===p.amount&&r.status==='paid'&&r.payment_date===chequeDate)))
   return reply('KPB 1 dan KPB 2 belum cocok dengan bukti bayar.',409);
  plan=cheque699042Plan(JSON.parse(raw).rows,existing,body.get('cheque699042'));
 }else if(body.has('splitAdvance')){
  if(body.get('confirmed')!=='yes')return reply('Periksa rincian pencairan.',400);
  plan=splitAdvancePlan(projects,JSON.parse(raw).rows,existing,body.get('splitAdvance'),await readBankNotes(env));
 }else if(body.has('refundBank')){
  const id=body.get('refundBank');
  const notes=await readBankNotes(env),rows=JSON.parse(raw).rows;
  applyDocumentDates(projects,rows,notes,dateWib.format(new Date()));
  plan=refundReview(projects,rows,existing,id)?.plan??[];
  if(!plan.length&&body.has('openingReturn')&&/^20\d{2}:\d+$/.test(id)){
   const opening=await repaymentSetting(env,'journal_opening_active:'+id.slice(0,4));
   const entry=openingReturn(JSON.parse(opening||'null'),rows,existing,notes,id);
   if(entry)plan=[entry];
  }
  if(plan.some(e=>e.bankId&&notes.get(e.bankId)?.some(n=>n.parts?.length)))return reply('Periksa alokasi arsip.',409);
 }else plan=archiveJournalPlan(projects,JSON.parse(raw).rows,existing,body.get('archiveBank'));
 if(!plan.length||JSON.stringify(plan)!==body.get('preview'))return reply('Data berubah atau sudah dibukukan. Muat ulang rekonsiliasi.',409);
 if(!await writeArchiveJournal(env,plan,raw,version.n,user.email))return reply('Register berubah. Muat ulang rekonsiliasi.',409);
 return new Response(null,{status:303,headers:{Location:umOrigin,'Cache-Control':'no-store'}});
}

export async function postBankNote(req, env, user) {
  const headers = {'Cache-Control':'private, no-store'};
  const reply = (message, status) => new Response(message, {status, headers});
  if (req.method !== 'POST') return reply('Metode tidak didukung.', 405);
  if (!financeDashboardAccess(user) || req.headers.get('Origin') !== new URL(req.url).origin) return reply('Akses ditolak.', 403);
  if (!req.headers.get('Content-Type')?.startsWith('application/x-www-form-urlencoded')) return reply('Formulir tidak valid.', 400);
  const body = new URLSearchParams(await req.text());
  if(body.has('cheque699042')||body.has('splitAdvance')||body.has('archiveBank')||body.has('salaryBank')||body.has('refundBank'))return postArchiveJournal(env,user,body,reply);
  const bankId = body.get('bankId');
  const token = body.get('token') ?? '';
  const text = body.get('note')?.trim();
  if (!bankId || bankIdentity(bankId) !== bankId || !/^[a-f0-9-]{36}$/.test(token) || !text || text.length > 1000) {
    return reply('Isi catatan pemeriksaan hingga 1.000 karakter.', 400);
  }
  const bankRaw = await repaymentSetting(env, staffBankKey);
  const rows = (bankRaw ? JSON.parse(bankRaw).rows ?? [] : []).filter(row => bankIdentity(row.id) === bankId);
  if (!rows.length || bankNoteSignature(rows) !== body.get('signature')) {
    return reply('Mutasi berubah atau sudah tidak tersedia. Muat ulang sebelum menyimpan catatan.', 409);
  }

  const key = bankNotePrefix + bankId + ':' + token;
  const note = {bankId, text, signature:body.get('signature'), at:new Date().toISOString(), by:user.email};
  if(body.get('allocate')==='yes'){
    if(!financeOwner(user))return reply('Hanya direktur dapat memverifikasi pembagian.',403);
    if(await repaymentSetting(env,umPostingPrefix+bankId))return reply('Mutasi sudah dijurnal. Periksa jurnal sebelum mengubah alokasi.',409);
    const parts=parseAllocation(text,rows,financeProject);
    if(!parts)return reply('Periksa format, tanggal, bukti dan jumlah pembagian setiap proyek.',400);
    note.parts=parts;
    note.evidence=allocationSignature(rows,parts,JSON.parse(bankRaw).rows);
  }
  await env.DB.prepare(
    'INSERT INTO finance_settings (setting_key, setting_value) SELECT ?, ? ' +
    'WHERE EXISTS (SELECT 1 FROM finance_settings WHERE setting_key=? AND setting_value=?) '+
    (note.parts?'AND NOT EXISTS (SELECT 1 FROM finance_settings WHERE setting_key=?) ':'')+
    'ON CONFLICT(setting_key) DO NOTHING'
  ).bind(key, JSON.stringify(note), staffBankKey, bankRaw,...(note.parts?[umPostingPrefix+bankId]:[])).run();
  const raw = await repaymentSetting(env, key);
  const saved = raw ? JSON.parse(raw) : null;
  if (!saved || saved.by !== note.by || saved.text !== note.text || saved.signature !== note.signature || saved.evidence !== note.evidence) {
    return reply('Catatan belum tersimpan. Muat ulang dan periksa mutasi.', 409);
  }
  const query = new URLSearchParams({view:'rekonsiliasi-bank',catatan:bankId});
  for (const name of bankNoteFilters) {
    const value = body.get(name);
    if (value) query.set(name, value.slice(0, 160));
  }
  return new Response(null, {status:303, headers:{...headers,
    Location:'/finance/journal?' + query + '#mutasi-' + encodeURIComponent(bankId)}});
}

// Resolve evidence at read time so attachments added after import are immediately available.
// Never turn a bank match into a new journal posting or cash movement.
export function bankDocumentIndex(rows,entries,url){
  const groups=new Map(),byEntry=new Map();
  for(const row of rows){
    const id=bankIdentity(row.id);
    if(!id)continue;
    if(!groups.has(id))groups.set(id,{rows:[],entries:[]});
    groups.get(id).rows.push(row);
  }
  const bank='1102 · Bank';
  for(const e of entries){
    if(e.posted && (e.debit===bank)!==(e.credit===bank))groups.get(bankIdentity(e.bankId))?.entries.push(e);
  }
  const projectKey=k=>financeProject(k);
  const amount=r=>r.credit-r.debit;
  const value=e=>e.debit===bank?e.amount:-e.amount;
  const sum=(list,fn)=>list.reduce((n,x)=>n+fn(x),0);
  const projects=new Map();
  for(const [id,g] of groups){
    const {rows:parts,entries:lines}=g;
    const date=parts[0].date;
    if(!date||parts.some(r=>r.dateIssue||r.date!==date||!Number.isSafeInteger(amount(r)))||
       new Set(parts.map(r=>r.id)).size!==parts.length)continue;
    const total=sum(parts,amount);
    if(!total||parts.some(r=>Math.sign(amount(r))!==Math.sign(total)))continue;
    const split=lines.length>1;
    const valid=lines.length&&lines.every(e=>e.date===date&&e.amount>0&&Number.isSafeInteger(e.amount)&&Math.sign(value(e))===Math.sign(total))&&
      sum(lines,value)===total&&(split?lines.every(e=>e.archiveBatch&&e.splitCount===lines.length&&e.requestId&&e.credit===bank&&
       (e.stage===umStage||id===chequeId&&e.stage?.startsWith('Cek 699042 · ')))&&new Set(lines.map(e=>e.requestId)).size===lines.length:!(lines[0].splitCount>1));
    const bankDocs=(allocations)=>{
      const docs=new Map();
      for(const part of allocations)for(const doc of part.evidence??[])addBankDocument(docs,doc,url);
      return docs;
    };
    if(valid)for(const e of lines){
      let selected=parts;
      if(split){
        const related=lines.filter(x=>projectKey(x.project)===projectKey(e.project));
        selected=parts.filter(r=>projectKey(r.project)===projectKey(e.project));
        if(sum(selected,amount)!==sum(related,value))selected=[];
        if(related.length>1)selected=selected.filter(r=>r.id===e.bankId&&amount(r)===value(e));
      }
      const docs=bankDocs(selected);
      addMatchedDocuments(docs,[e],url);
      byEntry.set(e,docs);
    }
    projects.set(id,(key,when,cents)=>{
      if(when!==date)return [];
      const single=parts.length===1&&total===cents&&(!parts[0].project||projectKey(parts[0].project)===projectKey(key));
      const selected=single?parts:parts.filter(r=>projectKey(r.project)===projectKey(key));
      if(sum(selected,amount)!==cents)return [];
      const docs=bankDocs(selected);
      if(valid){
        const related=lines.filter(e=>projectKey(e.project)===projectKey(key));
        if(sum(related,value)===cents)addMatchedDocuments(docs,related,url);
      }
      return Array.from(docs,([url,{label}])=>({url,label}));
    });
  }
  for(const e of entries)if(e.posted&&e.pkuKey&&(!e.internalTransfer||e.reports?.some(r=>r.number==="Bukti transfer Mandiri"))&&e.reports?.length){
    byEntry.set(e,new Map(e.reports.map(d=>[new URL(d.url,url.origin).href,{label:d.number}])));
  }
  return {byEntry,links:(id,key,date,cents)=>projects.get(id)?.(key,date,cents)??[]};
}

// Only attach an email UM to its own debit allocation, never to sibling claims.
export function attachEmailAdvanceEvidence(rows,advances){
  const links=new Map(),ambiguous=new Set();
  for(const a of advances){
    const doc=URL.parse(a.document);
    if(!doc||doc.protocol!=='https:'||doc.username||doc.password||
       !['drive.google.com','docs.google.com'].includes(doc.hostname)||!a.paid||!a.project||!a.number||!Number.isSafeInteger(a.total)||a.total<=0)continue;
    const matches=rows.filter(r=>{
      if(!bankIdentity(r.id)||r.dateIssue||r.date!==a.paid||r.credit!==0||r.debit!==a.total*100||
        financeProject(r.project)!==financeProject(a.project))return false;
      if(bankIdentity(r.id)===chequeId)return r.date===chequeDate&&financeProject(a.project)==='PENABULU'&&
        a.number.trim().toUpperCase()==='07/YG_PPR/12/26'&&r.debit===chequeParts[0].amount&&/cash withdrawal 699042/i.test(r.description||'');
      const ref=String(a.ref||'').trim();
      return /^\d{6,16}$/.test(ref)&&!/^0+$/.test(ref)&&
        (String(r.reference||'').trim()===ref||String(r.description||'').split(/\D+/).includes(ref));
    });
    if(matches.length!==1)continue;
    const row=matches[0];
    if(links.has(row))ambiguous.add(row);
    links.set(row,{url:doc.href,label:'Excel UM '+a.number,origin:'email'});
  }
  return rows.map(row=>{
    const doc=links.get(row);
    if(!doc||ambiguous.has(row)||row.evidence?.some(e=>e.url===doc.url))return row;
    return {...row,evidence:[...(row.evidence??[]),doc]};
  });
}

async function paidEmailAdvances(env){
  try{
    const result=await env.DB.prepare("SELECT total,paid_date AS paid,payment_reference AS ref,json_extract(payload,'$.project_id') AS project,json_extract(payload,'$.document_number') AS number,json_extract(payload,'$.emailIntake.document') AS document FROM yg_advance_requests WHERE paid_date IS NOT NULL AND status!='cancelled' AND json_extract(payload,'$.emailIntake.document') IS NOT NULL").all();
    return result.results??[];
  }catch(error){
    if(/no such (?:table: (?:main\.)?yg_advance_requests|column: (?:paid_date|payment_reference))\b/i.test(error.message))return [];
    throw error;
  }
}

export async function withBankEvidence(env,history,url){
  if(!history?.rows?.length)return history;
  history=await archiveView(history);
  const [archive,receipts,advances]=await Promise.all([
    repaymentSetting(env,'finance_restoration_v1'),
    (async()=>{
      try{return await env.DB.prepare(donationDocumentsQuery).all();}
      catch(error){
        if(/no such table: (?:main\.)?yg_donation(?:s|_files|_drive)\b/i.test(error.message))return {results:[]};
        throw error;
      }
    })(),
    history.rows.some(r=>r.debit>0&&/\d{6}/.test([r.reference,r.description].join(' ')))?paidEmailAdvances(env):[]
  ]);
  const restored=archive?projectEvidence(history,parseRestoration(archive)):history;
  const linked=new Map();
  for(const receipt of receipts.results??[]){
    linked.set(receipt.bankId,linked.has(receipt.bankId)?null:receipt);
  }
  return {...restored,rows:attachEmailAdvanceEvidence(restored.rows,advances).map(row=>{
    const receipt=linked.get(bankIdentity(row.id));
    if(!receipt||row.date!==receipt.date||row.debit||row.credit!==Math.round(receipt.amount*100))return row;
    const doc=receiptEvidence(receipt,new URL('/finance/donations/'+encodeURIComponent(receipt.id)+'/receipt',url.origin).href);
    return {...row,evidence:[...(row.evidence??[]).filter(e=>e.url!==doc.url&&e.label!==doc.label),doc]};
  })};
}

export async function projectEvidenceIndex(env,history,url){
  const [data,{entries}]=await Promise.all([withBankEvidence(env,history,url),postedJournalSources(env)]);
  return bankDocumentIndex(data.rows,entries,url);
}

export function addBankDocument(documents, evidence, url, journal=false) {
    if(!evidence.url)return;
    const target = URL.parse(evidence.url, url.origin);
    if (target?.protocol !== 'https:' || target.username || target.password) return;
    // Historical entries retain their original URL. Resolve only YG's two known Finance hosts.
    if(target.origin==='https://staff.yayasangambut.org' && url.origin==='https://finance.yayasangambut.org' &&
       target.pathname.startsWith('/finance/'))target.hostname=url.hostname;
    const internal = target.origin === url.origin && target.pathname.startsWith('/finance/');
    const mail=journal&&journalMailLink(target);
    if (!internal && !mail && !['drive.google.com', 'docs.google.com'].includes(target.hostname)) return;
    const origin = mail || evidence.origin === 'email' ? 'Email'
      : evidence.origin === 'system' || internal ? 'Finance WEBYG' : 'Arsip · asal belum tercatat';
    if(mail&&Array.from(documents.keys()).some(href=>{
      const other=URL.parse(href);
      return journalMailLink(other)&&other.hash.toLowerCase()===target.hash.toLowerCase();
    }))return;
    const current = documents.get(target.href);
    if (!current || current.origin === 'Arsip · asal belum tercatat') {
      documents.set(target.href, {label:evidence.label?.trim() || 'Buka bukti', origin});
    }
  }

export function addMatchedDocuments(documents, matches, url){
  for(const entry of matches){
    addBankDocument(documents,{url:entry.url??entry.request?.url,label:entry.advance||'Dokumen transaksi'},url,true);
    for(const report of entry.reports??[]){
      addBankDocument(documents,{url:report.url,label:report.number,origin:report.origin},url,true);
    }
  }
}

function bankReconciliation(history, opening, entries, projects, url, notes, summaryOnly=false, owner=false, issues=[], automatic=null) {
  const format = new Intl.NumberFormat('id-ID', {style: 'currency', currency: 'IDR', minimumFractionDigits: 2});
  const bankMoney = amount => format.format(amount / 100);
  const coverage = history?.coverage?.at(-1);
  if (!coverage) {
    return '<section><h2>Rekonsiliasi Mandiri</h2><p class="note">Register Mandiri belum tersedia.</p></section>';
  }

  const {year, from, to} = coverage;
  const requestedDate = url.searchParams.get('sampai') ?? '';
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(requestedDate)
    && Number.isFinite(Date.parse(requestedDate)) && new Date(requestedDate).toISOString().slice(0,10) === requestedDate
    && requestedDate >= from && requestedDate <= to;
  const cutoff = validDate ? requestedDate : to;
  const includeMatched = url.searchParams.get('mutasi') === 'semua';
  const yearRows = history.rows.filter(row => String(row.year) === String(year));
  const statementRows = yearRows.filter(row => cutoff === to || row.date && !row.dateIssue && row.date <= cutoff);
  const closing = cutoff === to ? coverage.ending : coverage.uncertainDates ? null
    : statementRows.reduce((total, row) => total + row.credit - row.debit, coverage.opening);
  const bankAccount = '1102 · Bank';
  const bankEntries = entries.filter(entry => [entry.debit, entry.credit].includes(bankAccount));
  const signedAmount = entry => entry.debit === bankAccount ? entry.amount : -entry.amount;
  opening=preciseOpening(opening);
  const openingRows = opening?.rows?.filter(row => row.code === '1102') ?? [];
  const bookBalance = cutoff && openingRows.length
    ? openingRows.reduce((total, row) => total + Math.round((row.d - row.c) * 100), 0)
      + bankEntries.filter(entry => entry.date?.startsWith(year + '-') && entry.date <= cutoff)
        .reduce((total, entry) => total + signedAmount(entry), 0)
    : null;

  const addDocument = (documents,evidence)=>addBankDocument(documents,evidence,url);

  const transactions = new Map();
  for (const row of statementRows) {
    const id = bankIdentity(row.id) ?? row.id;
    const transaction = transactions.get(id) ?? {...row, id, debit: 0, credit: 0, projects: new Set(), documents: new Map(), allocations: []};
    for (const evidence of row.evidence ?? []) addDocument(transaction.documents, evidence);
    transaction.allocations.push(row);
    transaction.debit += row.debit;
    transaction.credit += row.credit;
    if (row.project) transaction.projects.add(row.project);
    transactions.set(id, transaction);
  }
  const linked = new Map();
  for (const entry of bankEntries) {
    const id = bankIdentity(entry.bankId) ?? entry.bankId;
    if (!id) continue;
    const matches = linked.get(id) ?? [];
    matches.push(entry);
    linked.set(id, matches);
  }
  const rows = [...transactions.values()].reverse().map(row => {
    const matches = linked.get(row.id) ?? [];
    const entry = matches[0];
    const split=matches.length>1&&matches.every(e=>e.archiveBatch&&e.splitCount===matches.length&&(e.stage===umStage||row.id===chequeId&&e.stage.startsWith('Cek 699042 · '))&&e.credit===bankAccount)
      &&new Set(matches.map(e=>e.requestId)).size===matches.length;
    const matched = !row.dateIssue && row.date && (matches.length===1&&!(entry.splitCount>1)||split)
      && matches.every(e=>e.date===row.date)&&matches.reduce((n,e)=>n+signedAmount(e),0)===row.credit-row.debit;
    const status = matched ? 'Cocok dengan jurnal'
      : row.dateIssue || !row.date || matches.length ? 'Perlu verifikasi' : 'Belum tertaut ke jurnal';
    if (matched) addMatchedDocuments(row.documents,matches,url);
    const proof=matched&&automatic?.get(row.id);
    if(proof){
      const fileId=new URL(proof).searchParams.get('id');
      if(!Array.from(row.documents.keys()).some(h=>h.includes('/d/'+fileId+'/')||URL.parse(h)?.searchParams.get('id')===fileId))
        addBankDocument(row.documents,{url:proof,label:'Rekening koran · baris cocok otomatis'},url);
    }
    if(matched&&notes?.get(row.id)){
      const sig=bankNoteSignature(row.allocations);
      for(const n of notes.get(row.id)){
        const owner=financeOwner({role:'admin',email:n.by});
        if(n.signature!==sig||!n.at||!owner)continue;
        const {text,sheet}=reviewLinks(n,sig,owner);
        // Only a current, signed review can flag or close an administrative discrepancy.
        if(typeof summaryOnly==='function'&&/^Pembaruan verifikasi /i.test(text)){
          const issue=/selisih .*masih memerlukan/i.test(text)?'Selisih nilai kirim dan kredit bank':
            /kurs dan potongan .*belum dikonfirmasi/i.test(text)?'Kurs dan potongan transfer belum dikonfirmasi':
            /selisih administratif selesai\b/i.test(text)?'closed':null;
          if(issue&&(!row.adminAt||n.at>row.adminAt)){
            row.adminAt=n.at;
            row.adminIssue=issue==='closed'?null:issue;
          }
        }
        if(sheet&&!Array.from(row.documents.keys()).some(h=>URL.parse(h)?.pathname===URL.parse(sheet).pathname))
          addBankDocument(row.documents,{url:sheet,label:'Rincian pengembalian UM · '+n.at.slice(0,10)},url);
        if(!(/^(?:Referensi tambahan [^·]+ · |Cek \d{6} · UM |Pembaruan verifikasi .*Salinan final .*telah diperiksa\.|Telaah bukti 24 Des 2026 · )/i.test(text)))continue;
        if(text.startsWith('Telaah bukti 24 Des 2026 · ')){
          for(const [,mid] of text.matchAll(/https:\/\/mail\.google\.com\/mail\/u\/0\/#all\/([a-f0-9]{16})(?=$|\s)/g)){
            if(![...row.documents.keys()].some(h=>h.endsWith('/'+mid)))
              addBankDocument(row.documents,{url:'https://mail.google.com/mail/u/0/#all/'+mid,label:'Bukti dari email · '+n.at.slice(0,10)},url,true);
          }
        }
        for(const [,file] of String(n.text).matchAll(/https:\/\/drive\.google\.com\/file\/d\/([\w-]{20,100})\/view(?=$|[\s?#])/g)){
          const path='/file/d/'+file+'/view';
          if([...row.documents.keys()].some(h=>URL.parse(h)?.pathname===path))continue;
          addBankDocument(row.documents,{url:'https://drive.google.com'+path,label:'Dokumen catatan pemeriksaan · '+n.at.slice(0,10)},url);
        }
      }
    }
    return {...row, matched, status, matches};
  });
  const remaining = rows.filter(row => !row.matched);
  const unlinkedJournalCount = bankEntries.filter(entry => entry.date?.startsWith(year + '-') &&
    entry.date <= cutoff && !transactions.has(bankIdentity(entry.bankId) ?? entry.bankId)).length;
  const query = (url.searchParams.get('cari') ?? '').trim().slice(0, 160);
  const months = [...new Set(rows.filter(row => row.date && !row.dateIssue).map(row => row.date.slice(0, 7)))].sort().reverse();
  const selectedMonth = months.includes(url.searchParams.get('bulan')) ? url.searchParams.get('bulan') : '';
  const evidenceStatus = ['ada', 'belum'].includes(url.searchParams.get('bukti')) ? url.searchParams.get('bukti') : '';
  const keywords = query.toLocaleLowerCase('id-ID').split(/\s+/).filter(Boolean);
  const visible = (includeMatched ? rows : remaining).filter(row => {
    if (selectedMonth && (row.dateIssue || !row.date?.startsWith(selectedMonth + '-'))) return false;
    if (evidenceStatus && (row.documents.size > 0) !== (evidenceStatus === 'ada')) return false;
    const searchable = [row.date, row.id, row.reference, row.description, ...row.projects,
      ...row.allocations.flatMap(allocation => [allocation.reference, allocation.description]),
      ...row.matches.map(entry => entry.source), ...[...row.documents.values()].map(doc => doc.label)]
      .join(' ').toLocaleLowerCase('id-ID');
    return keywords.every(keyword => searchable.includes(keyword));
  });
  const requestsByProject = new Map(projects.map(project => [project.id, project.requests]));
  const allocationDetails = row => {
    if (row.allocations.length < 2) return '';
    const candidates = row.allocations.map(allocation => {
      if (!allocation.debit || allocation.credit) return [];
      return (requestsByProject.get(financeProject(allocation.project)) ?? [])
        .filter(request => matchedAdvance(request, [allocation]));
    });
    return `<details><summary>Rincian alokasi (${row.allocations.length})</summary><ul>${row.allocations.map((allocation, index) => {
      const [request] = candidates[index];
      const exclusive = request && candidates[index].length === 1 &&
        candidates.filter(group => group.some(candidate => candidate.id === request.id)).length === 1;
      const detail = exclusive
        ? ` · UM cocok ${sourceLink(request.number, request.url, url.origin)}
          ${request.reports.map(report => ` · ${sourceLink(report.number, report.url, url.origin)}`).join('')}`
        : allocation.debit ? ' · UM belum terkonfirmasi' : '';
      return `<li>${escape(allocation.project || 'Belum dialokasikan')} ·
        ${allocation.debit ? 'Kas keluar ' + bankMoney(allocation.debit) : 'Kas masuk ' + bankMoney(allocation.credit)}${detail}</li>`;
    }).join('')}</ul></details>`;
  };
  const difference = closing === null || bookBalance === null || coverage.uncertainDates
    ? null : closing - bookBalance;
  if(typeof summaryOnly==='function')summaryOnly(rows);
  if(summaryOnly)return {cutoff,closing,bookBalance,difference,unlinkedJournalCount,
    evidenceCounts:Object.fromEntries(rows.map(r=>[r.id,r.documents.size])),
    openingDifference:openingRows.length&&Number.isSafeInteger(coverage.opening)?coverage.opening-openingRows.reduce((n,r)=>n+Math.round((r.d-r.c)*100),0):null,
    openNet:remaining.reduce((n,r)=>n+r.credit-r.debit,0),
    count:rows.length,remaining:remaining.length,links:rows.map(r=>[r.id,r.status]),
    missingEvidence:remaining.filter(r=>!r.documents.size).length,
    months:months.map(month=>{
      const open=remaining.filter(r=>r.date?.startsWith(month+'-')&&!r.dateIssue);
      return {month,count:open.length,incoming:open.reduce((a,r)=>a+r.credit,0),outgoing:open.reduce((a,r)=>a+r.debit,0)};
    }).filter(m=>m.count)};
  const filters = {...(query && {cari:query}), ...(selectedMonth && {bulan:selectedMonth}), ...(evidenceStatus && {bukti:evidenceStatus})};
  const hidden = (name, value) => `<input type="hidden" name="${escape(name)}" value="${escape(value)}">`;
  const common = {view:'rekonsiliasi-bank', ...(cutoff && {sampai:cutoff})};
  const filterHref = (matched, keepFilters = true) => '?' + escape(new URLSearchParams({
    ...common, ...(matched && {mutasi:'semua'}), ...(keepFilters ? filters : {}),
  }));
  const historyRows=history.rows;
  const noteDetails = row => {
    if (!notes || bankIdentity(row.id) !== row.id) return '';
    const signature = bankNoteSignature(row.allocations);
    const history = [...(notes.get(row.id) ?? [])].sort((a,b) => b.at.localeCompare(a.at));
    const plan=owner&&!row.matched&&history.some(n=>n.parts?.length)?archiveJournalPlan(projects,statementRows,entries,row.id):[];
    const cheque=owner&&!row.matched?cheque699042Plan(historyRows,entries,row.id):[];
    const split=owner&&!row.matched&&!plan.length&&row.allocations.length>1
      ?splitAdvancePlan(projects,historyRows,entries,row.id,notes):[];
    let refund=owner&&!row.matched&&row.credit&&!plan.length?refundReview(projects,historyRows,entries,row.id):null;
    if(owner&&!row.matched&&row.credit&&!plan.length&&!refund?.plan?.length){
      const prior=openingReturn(opening,historyRows,entries,notes,row.id);
      if(prior)refund={plan:[prior]};
    }
    const blocked=refund?.plan.some(e=>e.bankId&&notes.get(e.bankId)?.some(n=>n.parts?.length)||e.date>cutoff);
    const salary=owner&&!row.matched&&!history.some(n=>n.parts?.length)?archivedSalary(statementRows,entries,row.id):null;
    const preview=plan.length?`<details><summary>Jurnal UM dan PJUM · ${plan.length} baris</summary>
      <p>Semua pencairan terkait dan pengembalian mengikuti tanggal bank. Beban program mengikuti tanggal laporan PJUM.</p>
      <ul>${plan.map(e=>`<li>${escape(e.date)} · ${escape(e.advance)} · ${escape(e.stage)} · ${escape(format.format(e.amount/100))}<br>Debit ${escape(e.debit)} · Kredit ${escape(e.credit)}</li>`).join('')}</ul>
      <form method="post" action="/finance/journal/bank-note">${hidden('archiveBank',row.id)}${hidden('preview',JSON.stringify(plan))}
      <button type="submit">Bukukan seluruh jurnal di atas</button></form></details>`:'';
    return `<details class="bank-notes" ${url.searchParams.get('catatan') === row.id ? ' open' : ''}><summary>Catatan pemeriksaan${history.length ? ' (' + history.length + ')' : ''}</summary>
      ${preview}
      ${owner&&!row.matched&&!plan.length&&!split.length&&row.allocations.length>1&&row.allocations.every(a=>a.debit>0)?`<details><summary>Periksa pencairan lintas proyek</summary><p>Belum dapat dibukukan. Periksa tanggal, bukti, referensi dan jurnal yang sudah ada.</p><ul>${row.allocations.map(a=>{
        const candidates=splitRequests(projects,financeProject(a.project),row.allocations).filter(r=>r.amount===a.debit);
        return '<li>'+escape(a.project)+' · '+bankMoney(a.debit)+' · '+(candidates.map(r=>escape([r.number,r.paid?'Dicairkan':'Belum dicairkan',r.paymentDate||'Tanggal kosong',r.paymentReference||'Tanpa referensi',r.url?'Dokumen tersedia':'Dokumen kosong'].join(' · '))).join('<br>')||'Tidak ada UM dengan nominal yang sama')+'</li>';
      }).join('')}</ul></details>`:''}
      ${cheque.length?`<details><summary>Jurnal gabungan cek 699042</summary>
      <ul>${cheque.map(e=>`<li>${escape(e.stage)} · Debit ${escape(e.debit)} · ${bankMoney(e.amount)}</li>`).join('')}</ul>
      <p>Kredit 1102 Bank · ${bankMoney(row.debit)} · satu mutasi ${escape(row.id)}</p>
      <form method="post" action="/finance/journal/bank-note">${hidden('cheque699042',row.id)}${hidden('preview',JSON.stringify(cheque))}
      <label><input type="checkbox" name="confirmed" value="yes" required> Bukti pembayaran dan akun jurnal sudah diperiksa</label>
      <button type="submit">Bukukan jurnal gabungan cek</button></form></details>`:''}
      ${split.length?`<details><summary>Pencairan UM lintas proyek</summary>
      <p>Debit 117 Uang muka kegiatan · Kredit 1102 Bank · ${bankMoney(row.debit)}. Status PJUM tetap.</p>
      <ul>${split.map(e=>`<li>${escape(e.date)} · ${escape(e.project)}${e.archiveProject?' (arsip '+escape(e.archiveProject)+')':''} · <a href="${escape(e.url)}" target="_blank" rel="noopener">${escape(e.advance)}</a> · ${bankMoney(e.amount)}</li>`).join('')}</ul>
      <form method="post" action="/finance/journal/bank-note">${hidden('splitAdvance',row.id)}${hidden('preview',JSON.stringify(split))}
      <label><input type="checkbox" name="confirmed" value="yes" required> Bukti pencairan sesuai dengan seluruh UM di atas</label>
      <button type="submit">Bukukan pencairan lintas proyek</button></form></details>`:''}
      ${refund?refund.reason||blocked?`<p>Pengembalian UM · ${escape(refund.reason||'Periksa alokasi arsip dan periode.')}</p>`:
      `<details><summary>Jurnal pengembalian UM · ${refund.plan.length} baris</summary>
      <ul>${refund.plan.map(e=>`<li>${escape(e.date)} · ${escape(e.reports?.[0]?.number||e.advance)} · ${escape(e.stage)} · ${bankMoney(e.amount)}<br>Debit ${escape(e.debit)} · Kredit ${escape(e.credit)}</li>`).join('')}</ul>
      <form method="post" action="/finance/journal/bank-note">${hidden('refundBank',row.id)}${refund.plan[0]?.kind==='opening-return'?hidden('openingReturn','yes'):''}${hidden('preview',JSON.stringify(refund.plan))}
      <button type="submit">Bukukan jurnal pengembalian di atas</button></form></details>`:''}
      ${salary?`<details><summary>Bukukan gaji arsip</summary>
      <form method="post" action="/finance/journal/bank-note">${hidden('salaryBank',row.id)}${hidden('signature',signature)}${hidden('preview',JSON.stringify([salary]))}
      <p>${escape(salary.date)} · ${bankMoney(salary.amount)} · Debit 511 Beban gaji · Kredit 1102 Bank</p>
      <label>Tautan form gaji kolektif (Drive atau YG Finance)<input type="url" required name="salaryForm"></label>
      <label><input type="checkbox" name="thr" value="yes"> Termasuk THR</label>
      <label><input type="checkbox" name="checkedSalary" value="yes" required> Saya sudah mencocokkan periode, nominal dan persetujuan form dengan mutasi.</label>
      <button type="submit">Bukukan jurnal gaji tanpa pembayaran baru</button></form></details>`:''}
      ${owner ? issues.filter(x=>x.bank===row.id).map(x=>`<p>Alokasi tertahan · ${escape(x.reason)}</p>`).join('') : ''}
      ${history.length ? '<ul>' + history.map(note => `<li><small>${escape(note.by)} · ${escape(dateWib.format(new Date(note.at)))}
      ${note.parts ? ' · Alokasi PJUM' : ''}${note.signature !== signature ? ' · Versi mutasi sebelumnya' : ''}</small><p>${escape(reviewLinks(note,signature,financeOwner({role:"admin",email:note.by})).text).replace(/https:\/\/(?:mail\.google\.com\/mail\/u\/0\/#all\/[a-f0-9]{16,30}|docs\.google\.com\/spreadsheets\/d\/[\w-]{20,100}\/edit)\b/gi,href=>`<a href="${href}" target="_blank" rel="noopener noreferrer">${href.startsWith('https://docs.')?'Buka rincian Drive':'Buka email sumber'}</a>`)}</p></li>`).join('') + '</ul>' : ''}
      <form class="filter" method="post" action="/finance/journal/bank-note">
        ${hidden('bankId', row.id)}${hidden('signature', signature)}${hidden('token', crypto.randomUUID())}
        ${Object.entries({...common, ...(includeMatched && {mutasi:'semua'}), ...filters})
          .filter(([name]) => bankNoteFilters.includes(name)).map(([name,value]) => hidden(name,value)).join('')}
        <label>Catatan baru<textarea name="note" required maxlength="1000" rows="2"></textarea></label>
        <button type="submit">Simpan catatan</button>
        ${owner && row.allocations.length===1 && row.allocations[0].debit>0 ? `<details><summary>Tanggal dokumen PJUM gabungan</summary>
        <p>Untuk usulan jurnal arsip yang sudah disetujui, isi baris pertama dengan format berikut.</p>
        <code>Tanggal dokumen PJUM | KODE PROYEK | ID UM</code>
        <p>Lanjutkan satu baris per laporan. Gunakan rupiah tanpa pemisah dan tautan Drive /edit atau /view tanpa parameter.</p>
        <code>ID PJUM | Rupiah | YYYY-MM-DD | Tautan</code>
        <p>Pilih Simpan catatan. Untuk membatalkan, simpan judul yang sama dengan baris kedua CABUT. Tidak mengubah status atau membukukan transaksi.</p></details>` : ''}
        ${owner && row.allocations.every(b=>b.debit>0) ? `<details><summary>Verifikasi alokasi PJUM arsip · ${escape(row.id)}</summary>
        <p>Isi catatan di atas satu baris per UM. Gunakan rupiah tanpa pemisah. Untuk pencairan bertahap, ulangi data laporan yang sama di setiap mutasi.</p>
        <p>Proyek | Nomor UM | Bagian pencairan | Total realisasi PJUM | Tanggal laporan YYYY-MM-DD | Tautan Drive laporan | ID pengembalian (tahun:nomor atau -)</p>
        <p>Alokasi menggantikan versi sebelumnya. Ketik CABUT untuk membatalkan alokasi mutasi ini. Jika seluruh bukti cocok, PJUM arsip otomatis disetujui tanpa penjurnalan.</p>
        <button type="submit" name="allocate" value="yes">Saya sudah memeriksa bukti dan mengonfirmasi alokasi atau pencabutan</button></details>` : ''}
      </form></details>`;
  };
  const monthLabel = new Intl.DateTimeFormat('id-ID', {month:'long', year:'numeric', timeZone:'UTC'});

  const business=entries.filter(e=>(e.businessAccount||e.pkuKey)&&e.posted&&(!validDate||e.date<=cutoff));
  const extra=business.reduce((sum,e)=>sum+(e.debit.startsWith('1102.02 ')?e.amount:-e.amount),0);
  const breakdown=business.length?`<section><h2>Kas yayasan · dua rekening Mandiri</h2>
   <p>Bintaro · 1102 · register hingga ${escape(cutoff)} · ${closing===null?'—':bankMoney(closing)}</p>
   <p>Pekanbaru Nangka · 1102.02 · Tabungan Bisnis ••••9894 · ${bankMoney(extra)} berdasarkan jurnal</p>
   <p>Total tercatat ${closing===null?'—':bankMoney(closing+extra)}. <a href="/finance/journal/pekanbaru">Impor dan cocokkan mutasi Pekanbaru · transfer internal</a></p>
   ${business.map(e=>`<p>${escape(e.date)} · ${escape(e.stage)} · ${bankMoney(e.debit.startsWith('1102.02 ')?e.amount:-e.amount)} · ${sourceLink('Bukti',e.reports?.[0]?.url||e.url,url.origin)}</p>`).join('')}
   </section>`:'';
  return breakdown+`<section><h2>Posisi kas Mandiri</h2>${opening?.precisionNote ? "<p>"+escape(opening.precisionNote)+"</p>" : ""}
    <p class="note">Cakupan tanggal transaksi register ${escape(from || '—')} sampai ${escape(to || '—')}.</p>
    <form class="filter" method="get">
      <input type="hidden" name="view" value="rekonsiliasi-bank">
      ${includeMatched ? hidden('mutasi','semua') : ''}
      ${Object.entries(filters).map(([name,value]) => hidden(name,value)).join('')}
      <label>Saldo per tanggal<input type="date" name="sampai" min="${escape(from)}" max="${escape(to)}" value="${escape(cutoff)}"></label>
      <button type="submit">Tampilkan</button>
    </form>
    ${requestedDate && !validDate ? '<p class="note">Tanggal di luar cakupan register atau tidak valid. Menampilkan tanggal terakhir.</p>' : ''}
    <dl class="bank-metrics">
      <div><dt>Saldo register Mandiri</dt><dd>${closing === null ? 'Belum tersedia' : bankMoney(closing)}</dd></div>
      <div><dt>Saldo Buku Besar · 1102</dt><dd>${bookBalance === null ? 'Belum tersedia' : bankMoney(bookBalance)}</dd></div>
      <div><dt>Selisih · register dikurangi Buku Besar</dt><dd>${difference === null ? 'Belum dapat dihitung' : bankMoney(difference)}</dd></div>
    </dl>
    ${bookBalance === null && !coverage.uncertainDates ? '<p class="note">Periksa saldo awal akun 1102 dan tanggal cakupan register untuk menghitung selisih.</p>' : ''}
    ${coverage.uncertainDates ? '<p class="note">Register memuat tanggal yang perlu diverifikasi. Gunakan rekening koran untuk memastikan tanggal saldo penutup.</p>' : ''}
    <p class="note">${unlinkedJournalCount} jurnal bank dalam cakupan perbandingan belum memiliki tautan ke mutasi pada daftar ini. Jurnal manual dapat termasuk dalam jumlah tersebut.</p>
  </section>
  <section><h2>Mutasi Mandiri</h2>
    <p class="note">${remaining.length} dari ${rows.length} mutasi perlu ditelusuri. Pencocokan memeriksa ID mutasi, tanggal, dan nominal kas.</p>
    <nav aria-label="Filter mutasi Mandiri">
      <a href="${filterHref(false)}"${includeMatched ? '' : ' aria-current="page"'}>Perlu ditelusuri</a>
      <a href="${filterHref(true)}"${includeMatched ? ' aria-current="page"' : ''}>Semua mutasi</a>
      <a href="?view=rekonsiliasi#ringkasan">Rekonsiliasi UM/PJUM per proyek</a>
    </nav>
    <form class="filter" method="get" role="search" aria-label="Cari dan filter mutasi">
      ${Object.entries(common).map(([name,value]) => hidden(name,value)).join('')}
      ${includeMatched ? hidden('mutasi','semua') : ''}
      <label>Cari mutasi<input type="search" name="cari" maxlength="160" value="${escape(query)}" placeholder="Referensi, uraian, atau proyek"></label>
      <label>Bulan mutasi<select name="bulan"><option value="">Semua bulan</option>${months.map(month =>
        `<option value="${escape(month)}"${month === selectedMonth ? ' selected' : ''}>${escape(monthLabel.format(new Date(month + '-01T00:00:00Z')))}</option>`).join('')}</select></label>
      <label>Bukti<select name="bukti"><option value="">Semua status bukti</option>
        <option value="ada"${evidenceStatus === 'ada' ? ' selected' : ''}>Bukti tertaut</option>
        <option value="belum"${evidenceStatus === 'belum' ? ' selected' : ''}>Bukti belum tertaut</option>
      </select></label>
      <button type="submit">Terapkan filter</button>
      ${Object.keys(filters).length ? `<a href="${filterHref(includeMatched,false)}">Hapus filter</a>` : ''}
    </form>
    <p class="note">Menampilkan ${visible.length} mutasi.</p>
    <div class="table-wrap" tabindex="0" role="region" aria-label="Daftar mutasi Mandiri">
      <table><thead><tr><th scope="col">Tanggal</th><th scope="col">Mutasi, proyek, dan bukti</th><th scope="col">Status jurnal</th><th scope="col" class="amount">Kas masuk</th><th scope="col" class="amount">Kas keluar</th></tr></thead>
      <tbody>${visible.map(row => `<tr id="mutasi-${escape(row.id)}">
        <td class="journal-date">${escape(row.dateIssue ? 'Perlu verifikasi' : row.date || '—')}</td>
        <th scope="row">${escape(row.description)}<small class="bank-reference">ID ${escape(row.id)} · Ref. ${escape(row.reference || '—')}${row.projects.size ? ' · ' + escape([...row.projects].join(', ')) : ''}</small>
          ${row.documents.size ? `<details><summary>Bukti tertaut (${row.documents.size})</summary><ul>${[...row.documents].map(([href,document]) =>
            `<li><a href="${escape(href)}">${escape(document.label)}</a> · ${escape(document.origin)}</li>`).join('')}</ul></details>` :
            '<small class="bank-reference">Bukti belum tertaut ke mutasi</small>'}${allocationDetails(row)}${noteDetails(row)}</th>
        <td><span class="bank-status">${row.status}</span>${row.matches.map(entry => `<small class="bank-reference"><a href="${entry.staffBatch ? '?project=Piutang#pelunasan-piutang' : '?view=jurnal&amp;status=posted#' + encodeURIComponent(entry.source)}">${escape(entry.source)}</a></small>`).join('')}</td>
        <td class="amount">${row.credit ? bankMoney(row.credit) : '—'}</td><td class="amount">${row.debit ? bankMoney(row.debit) : '—'}</td>
      </tr>`).join('') || '<tr><td colspan="5">Tidak ada mutasi pada filter ini.</td></tr>'}</tbody></table>
    </div>
  </section>`;
}

async function bankSources(env){
  const raw = await repaymentSetting(env, staffPostingKey);
  const posting = raw ? JSON.parse(raw) : null;
  const bankPostings = await postedBankEntries(env);
  const settlements = bankPostings.filter(row=>row.kind==="invoice-settlement");
  const postedCash = bankPostings.filter(row=>row.kind!=="invoice-settlement");
  const posted = (posting?.rows ?? []).map(row => ({
    date: row.date, stage: row.description, source: posting.number, project: 'Piutang',
    debit: row.debitCode + ' · Bank', credit: row.creditCode + ' · Piutang staf', amount: row.credit,
    bankReference: row.reference, bankId: row.id, posted: true, staffBatch: true,
  }));
  return {posted,postedCash,settlements};
}
export async function bookInputs(env,url){
  const history=JSON.parse(await repaymentSetting(env,staffBankKey)||'{"rows":[]}');
  const [{rows},{entries},register]=await Promise.all([withBankEvidence(env,history,url),postedJournalSources(env),
    readIntegratedFinance(env,undefined,{reconcileAdvances:false,includeApprovalEvents:true})]);
  const evidence=await env.DB.prepare("SELECT setting_key,setting_value FROM finance_settings WHERE setting_key GLOB 'um_report_evidence:*'").all();
  attachEmailEvidence(register.projects,evidence.results);
  register.opening=JSON.parse(await repaymentSetting(env,'journal_opening_active:'+(history.coverage?.at(-1)?.year||dateWib.format(new Date()).slice(0,4)))||'null');
  register.claims=(await env.DB.prepare("SELECT id,claim_number,allocation,amount,status,payment_reference,payment_date,payment_url FROM yg_expense_claims WHERE claim_number IS NOT NULL").all()).results;
  return {rows,entries,register,documents:bankDocumentIndex(rows,entries,url).byEntry,project:financeProject};
}
export async function postedJournalSources(env) {
  const [{posted,postedCash,settlements},pjum,manual]=await Promise.all([
    bankSources(env),postedPjumEntries(env),readManualJournals(env)
  ]);
  return {posted,postedCash,settlements,pjum,manual,entries:[...posted,...postedCash,...settlements.flatMap(settlementLines),...pjum,...manual]};
}
export async function bankSummary(env,history,snapshot,collect,sharedNotes){
  const year=history.coverage.at(-1)?.year;
  if(!year)throw Error('Periode Mandiri belum tersedia.');
  const [{entries},opening,notes]=await Promise.all([
    snapshot??postedJournalSources(env),
    repaymentSetting(env,'journal_opening_active:'+year),
    sharedNotes??readBankNotes(env).catch(()=>null)
  ]);
  // Match the reconciliation page's paid email evidence on the bank review path.
  // Only attach files to allocations. Never add entries or alter the imported history.
  if(typeof collect==='function'&&history.rows.some(r=>bankIdentity(r.id)===chequeId)){
    const paid=await paidEmailAdvances(env);
    const linked=attachEmailAdvanceEvidence(history.rows,paid);
    history={...history,rows:history.rows.map((r,i)=>bankIdentity(r.id)===chequeId?linked[i]:r)};
  }
  return bankReconciliation(history,opening?JSON.parse(opening):null,
    entries,[],new URL('https://finance.yayasangambut.org/finance/journal'),notes,collect||true,false,[],await verifiedFiles(env,history).catch(()=>null));
}
// Derive the analytical posting from the original transfer only.
export function arcCloseoutJournal(closing,existing=[]){
  const moves=new Map();
  const issue={entries:[],warning:'Periksa pemindahan ARC3 ke Saving Umum di Lembar Kas. Reklasifikasi belum dapat dicocokkan.'};
  for(const t of closing?.liveTransfers??[]){
    if(t.from!=='ARC3'||t.to!=='YG')continue;
    const amount=Math.round(t.value*100);
    if(typeof t.id!=='string'||!t.id.trim()||!/^\d{4}-\d{2}-\d{2}$/.test(t.date)||!Number.isFinite(t.value)||!Number.isSafeInteger(amount)||amount<=0)return issue;
    const saved=moves.get(t.id);
    if(saved&&(saved.amount!==amount||saved.date!==t.date))return issue;
    moves.set(t.id,{amount,date:t.date});
  }
  const project=closing?.projects?.find(p=>p.key==='ARC3');
  if(!moves.size&&!project?.closeoutToYG)return {entries:[]};
  if(moves.size!==1)return issue;
  const [[id,{amount,date}]]=[...moves];
  if(Math.round(project?.closeoutToYG*100)!==amount)return issue;
  const source='JV-INT-ARC3-'+id;
  if(existing.some(e=>e.source===source||e.reference===id||
    (e.amount===amount&&!e.bankId&&['ARC3','YG','Internal'].includes(e.project)&&/tutup buku|penutupan|saving umum/i.test(e.stage))))return issue;
  return {entries:[{source,date,amount,project:'ARC3',posted:true,internalCloseout:true,
    stage:'Tutup buku Aramco Phase 3 → Saving Umum YG · Reklasifikasi internal',
    debit:'Dana internal · ARC3',credit:'Dana internal · Saving Umum YG',
    advance:'Riwayat pemindahan di Lembar Kas',url:'/finance/bank',reference:id}]};
}

// Accept only direct Gmail message links on reconciled journal entries.
export function journalMailLink(target){
  return target?.origin==='https://mail.google.com'&&!target.username&&!target.password&&
    /^\/mail\/u\/(?:\d+\/)?$/.test(target.pathname)&&/^#all\/[0-9a-f]{12,32}$/i.test(target.hash)&&
    (!target.search||/^\?authuser=[\w.+%-]+$/i.test(target.search));
}

// Pair a legacy refund preview with exactly one posted bank receipt.
// Preserve ambiguous drafts for review and never mutate the source UM.
export function pendingRefunds(proposed,posted){
  const pairs=new Map();
  for(const draft of proposed){
    if(draft.stage!=='Setoran kembali terverifikasi'||!draft.date||!draft.project||draft.amount<=0)continue;
    const reports=(draft.reports??[]).map(r=>r.number?.trim().toUpperCase()).filter(n=>/^PJUM[-/]\d/.test(n));
    if(!reports.length)continue;
    const matches=posted.filter(e=>e.posted&&e.project===draft.project&&e.date===draft.date&&e.amount===draft.amount&&
      e.debit==='1102 · Bank'&&e.credit==='117 · Uang muka kegiatan'&&bankIdentity(e.bankId)&&
      (!draft.bankReference||draft.bankReference===e.bankReference)&&
      reports.some(n=>String(e.stage).toUpperCase().split(/[\s·,;()]+/).includes(n)));
    if(matches.length!==1)continue;
    const id=bankIdentity(matches[0].bankId);
    pairs.set(id,pairs.has(id)?null:draft);
  }
  const covered=new Set(pairs.values());
  return proposed.filter(d=>!covered.has(d));
}

const coreGroup='JV-CORE-2025-PJUM02';
const coreReturn='/finance/journal?view=jurnal&proyek=AK_CORE_2025&status=all#koreksi-core-2025';
const coreEndpoint='/finance/journal/core-package';
function corePairs(cost,ops,paid,prior){
  const a={117:'117 · Uang muka kegiatan',1201:'1201 · Aset tetap — biaya perolehan',1209:'1209 · Akumulasi penyusutan',
    2121:'2121 · Beban yang masih harus dibayar',2131:'2131 · Pendapatan diterima di muka',3101:'3101 · Aset neto tanpa pembatasan',
    4111:'4111 · Hibah / donasi tanpa pembatasan',expense:'Beban penyusutan'};
  return [
    ['A1','01-01',1201,117,cost,'Perolehan 9 inventaris'],
    ['A1','01-01',3101,117,85000000-cost,'Koreksi biaya 2025 atas UM awal'],
    ['A1','01-01',3101,2121,paid,'Kekurangan UM terutang akhir 2025'],
    ['A2','01-01',3101,1209,prior,'Penyusutan 2025'],
    ['B','01-31',2131,4111,100000000,'Pengakuan pendapatan Kaleka'],
    ['A3','02-03',2121,117,paid,'Reklasifikasi pelunasan UM'],
    ['A4','12-31','expense',1209,Math.round(cost/4),'Penyusutan 2026']
  ].map(([part,date,d,c,rp,title],i)=>({part,date:'2026-'+date,debit:a[d],credit:a[c],amount:rp*100,
    source:coreGroup+'-'+part+'-'+(i+1),group:coreGroup,reference:coreGroup+'-'+part,project:'AK_CORE_2025',
    stage:'Core Fund 2025 · '+part+' · '+title,kind:'adjustment'}));
}
const coreSnapshotSQL="SELECT count(*) AS n FROM finance_settings WHERE setting_key GLOB 'journal_*'";
export async function corePackageRoute(req,env,user,verify){
  const reply=(message,status=409)=>new Response(message,{status,headers:{'Cache-Control':'private, no-store'}});
  if(req.method!=='POST')return reply('Gunakan formulir jurnal.',405);
  if(!financeOwner(user)||req.headers.get('Origin')!==new URL(req.url).origin)return reply('Akses ditolak.',403);
  const f=await req.formData().catch(()=>null);
  if(!f||f.getAll('step').length!==1||!['preview','post'].includes(f.get('step')))return reply('Langkah tidak valid.',400);
  const n=(await env.DB.prepare(coreSnapshotSQL).first()).n;
  const key='journal_opening_active:2026',historyKey='finance_bank_history_v1';
  const [raw,hist,{entries}]=await Promise.all([repaymentSetting(env,key),repaymentSetting(env,historyKey),postedJournalSources(env)]);
  const opening=preciseOpening(JSON.parse(raw||'null'));
  const {ok,pairs,already}=corePlan(opening,entries);
  if(already)return reply('Paket sudah tercatat atau ada baris sebelumnya. Tidak ada perubahan.');
  if(!ok||!hist||!await verify(env))return reply('Periksa saldo 117, 2131, register UM dan kemungkinan duplikasi. Tidak ada perubahan.');
  const now=new Date(), deadline=Number(f.get('until')||0), preview=f.get('step')==='preview';
  const until=preview?now.getTime()+600000:deadline;
  const bytes=new TextEncoder().encode(JSON.stringify([user.email,until,n,raw,hist,pairs,entries.map(e=>[e.source,e.date,e.amount,e.debit,e.credit,e.project]).sort()]));
  const token=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  if(preview){
    const table=pairs.map(e=>'<tr><td>'+e.date+' · '+e.part+'</td><td>'+e.debit+'</td><td>'+e.credit+'</td><td>'+money(e.amount)+'</td></tr>').join('');
    return new Response('<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Periksa paket Core Fund 2025</title><style>main{max-width:60rem;margin:auto;font:16px/1.55 system-ui;color:#143c35}td,th{padding:.55rem;border-bottom:1px solid #cedbd7;text-align:left}label{display:block;margin:1rem 0}button{padding:.7rem}</style><main>'+
      '<h1>Core Fund 2025 · Belum dibukukan</h1><p>5 jurnal dalam 1 paket · 7 pasangan debit dan kredit · Perubahan bank Rp0</p>'+
      '<p>Selisih 117 saat diperiksa Rp99.999.770 · Proyeksi Rp0. Saldo awal 2131 Rp85 juta dan termin kedua Rp15 juta. Periksa bukti sebelum melanjutkan.</p>'+
      '<div style="overflow:auto"><table><tr><th>Tanggal</th><th>Debit</th><th>Kredit</th><th>Nilai per sisi</th></tr>'+table+'</table></div>'+
      '<p>Nilai seluruh pasangan per sisi '+money(pairs.reduce((s,e)=>s+e.amount,0))+'. A1 mencakup Rp49.500.000 personel khusus dan Rp7.440.720 operasional. Metode harian 25% dengan residu nol.</p>'+
      '<a href="'+coreReturn+'">Kembali tanpa membukukan</a><form method="post" action="'+coreEndpoint+'"><input type="hidden" name="step" value="post"><input type="hidden" name="until" value="'+until+'"><input type="hidden" name="token" value="'+token+'">'+
      '<label><input required type="checkbox" name="policy" value="yes"> Saya menetapkan koreksi retrospektif dan penyusutan harian untuk sembilan inventaris.</label>'+
      '<label><input required type="checkbox" name="review" value="yes"> Saya telah memeriksa bukti, berakhirnya pembatasan hibah dan risiko duplikasi, termasuk jurnal tanpa kode proyek.</label>'+
      '<label>Ketik BUKUKAN CORE 2025 untuk mengonfirmasi <input required autocomplete="off" name="confirm"></label><button>Bukukan seluruh paket</button></form></main></html>',
      {headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"}});
  }
  if(dateWib.format(now)<'2026-12-31'||until<=now.getTime()||until>now.getTime()+600000||f.get('token')!==token||
     f.get('policy')!=='yes'||f.get('review')!=='yes'||f.get('confirm')!=='BUKUKAN CORE 2025')return reply('Periksa tanggal, persetujuan dan pratinjau terbaru.');
  const records=pairs.map(e=>({...e,posted:true,postedBy:user.email,postedAt:now.toISOString(),policy:'Retrospektif · garis lurus harian 25% · residu nol',reviewed:true,
    reports:[{number:'Audit 2025',url:'https://drive.google.com/file/d/1eFUMSz3RlCZerS101_98FIDD3ncN-rBl/view'},{number:'PJUM 02',url:'https://docs.google.com/spreadsheets/d/1C628AugO19n3_s7P4Jnd5bW27r5r1UTU/edit'}]}));
  // One SQLite statement. Fixed keys and a materialized precondition guard concurrent submissions.
  const sql=`WITH ok AS MATERIALIZED (SELECT 1 WHERE
    (SELECT count(*) FROM finance_settings WHERE setting_key GLOB 'journal_*')=?
    AND EXISTS(SELECT 1 FROM finance_settings WHERE setting_key=? AND setting_value=?)
    AND EXISTS(SELECT 1 FROM finance_settings WHERE setting_key=? AND setting_value=?)
    AND NOT EXISTS(SELECT 1 FROM finance_settings WHERE setting_key GLOB 'journal_manual:JV-CORE-2025-PJUM02-*'))
    INSERT INTO finance_settings(setting_key,setting_value)
    SELECT 'journal_manual:'||json_extract(x.value,'$.source'),x.value FROM ok,json_each(?) x`;
  const saved=await env.DB.prepare(sql).bind(n,key,raw,historyKey,hist,JSON.stringify(records)).run();
  if(saved.meta.changes!==records.length)return reply('Register berubah atau paket sudah ada. Periksa ulang.');
  return new Response(null,{status:303,headers:{Location:coreReturn,'Cache-Control':'no-store'}});
}

function corePlan(opening,posted) {
  const assets=[
    ['02-04','Meja',3200000],['02-06','Printer',2700000],['02-08','Vacuum cleaner',911050],
    ['02-10','Karpet',1700000],['04-12','Smart TV dan pengantaran',8249000],
    ['04-12','Standing TV',2500000],['04-12','AIO Lenovo',13600000],
    ['04-17','Infocus',6999000],['04-18','Tenis meja',3200000]
  ];
  const cost=assets.reduce((s,a)=>s+a[2],0);
  const prior=Math.round(assets.reduce((s,[date,,amount])=>s+amount*
    ((Date.UTC(2026,0,1)-Date.parse('2025-'+date+'T00:00:00Z'))/86400000),0)/1460);
  const ops=49500000+7440720, total=cost+ops, paid=total-85000000;
  const entries=posted.filter(e=>e.date?.startsWith('2026-'));
  const project=entries.filter(e=>e.project==='AK_CORE_2025');
  const rows=opening?.rows?.filter(r=>String(r.code)==='2131')||[];
  const initial=rows.reduce((s,r)=>s+Math.round((r.c-r.d)*100),0);
  const movements=entries.filter(e=>/^2131\b/.test(e.credit)||/^2131\b/.test(e.debit));
  const delta=movements.reduce((s,e)=>s+(/^2131\b/.test(e.credit)?e.amount:0)-(/^2131\b/.test(e.debit)?e.amount:0),0);
  const ok=opening?.approvedAt&&String(opening.year)==='2026'&&rows.length&&initial===8500000000&&
    project.length===2&&project.some(e=>e.date==='2026-01-30'&&e.amount===1500000000&&/^2131\b/.test(e.credit)&&/^1102\b/.test(e.debit))&&
    project.some(e=>e.date==='2026-02-03'&&e.amount===paid*100&&/^117\b/.test(e.debit)&&/^1102\b/.test(e.credit));
  const pairs=corePairs(cost,ops,paid,prior);
  const already=posted.some(e=>e.group===coreGroup||e.source?.startsWith(coreGroup+'-'));
  const conflict=entries.some(e=>/^1209\b/.test(e.credit)||/^2131\b/.test(e.debit)||
    (/^1201\b/.test(e.debit)&&[cost,...assets.map(a=>a[2])].includes(e.amount/100))||
    (/^117\b/.test(e.credit)&&[85000000,paid,total].includes(e.amount/100))||
    (/^(4111|4211)\b/.test(e.credit)&&([85000000,100000000].includes(e.amount/100)||/kaleka|core.?fund.*2025/i.test(e.stage))));
  return {ok:!!ok&&!already&&!conflict&&initial+delta>=10000000000,already,pairs,assets,cost,prior,ops,total,paid,rows,initial,delta};
}
function coreCorrectionPreview(opening,posted,owner) {
  const {ok,already,assets,cost,prior,ops,total,paid,rows,initial,delta}=corePlan(opening,posted);
  if(already)return '<p id="koreksi-core-2025">Paket Core Fund 2025 terdeteksi di jurnal. Periksa A1–A4 dan B di bawah. Pengiriman ulang diblokir.</p>';
  const check=ok&&owner?'<form method="post" action="'+coreEndpoint+'"><input type="hidden" name="step" value="preview"><button type="submit">Periksa paket A1–A4 dan B tanpa membukukan</button></form>':'';
  const rp=n=>money(n*100);
  const lines=[
    ['01 Jan · A1','1201 '+rp(cost)+' dan 3101 '+rp(ops),'117 '+rp(85000000)+' dan 2121 '+rp(paid)],
    ['01 Jan · A2','3101 '+rp(prior),'1209 '+rp(prior)],
    ['31 Jan · B','2131 '+rp(100000000),'4111 '+rp(100000000)],
    ['03 Feb · A3','2121 '+rp(paid),'117 '+rp(paid)],
    ['31 Des · A4','Beban penyusutan '+rp(Math.round(cost/4)),'1209 '+rp(Math.round(cost/4))]
  ];
  return '<details id="koreksi-core-2025"><summary>Core Fund 2025 · Simulasi koreksi lintas periode · tanpa pembukuan</summary>'+
    '<p>Saldo awal 2131 seluruh proyek '+(rows.length&&Number.isSafeInteger(initial)?money(initial):'belum tersedia')+
    ' · Perubahan 2026 '+money(delta)+' · Saldo akhir '+(rows.length&&Number.isSafeInteger(initial+delta)?money(initial+delta):'belum tersedia')+'</p>'+
    '<p><strong>'+(ok?'Saldo awal dan dua transaksi sesuai pola audit.':'Periksa saldo awal atau perubahan jurnal proyek. Simulasi ditahan.')+'</strong> Periksa juga jurnal tanpa kode proyek dan pengakuan pendapatan sebelumnya.</p>'+
    '<p>Usulan pengganti draf satu tanggal. Jangan gunakan kedua skema. Dampak bank Rp0. Kredit 117 gabungan '+rp(total)+'.</p>'+
    '<div style="overflow:auto"><table><thead><tr><th>2026</th><th>Debit</th><th>Kredit</th></tr></thead><tbody>'+
    lines.map(row=>'<tr>'+row.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'+
    '<p>3101 pada A1 mencakup personel khusus Rp49.500.000 dan operasional Rp7.440.720. A1 dan A2 mengasumsikan koreksi retrospektif. B mensyaratkan pembatasan berakhir dan pendapatan belum diakui. A4 hanya jika belum disusutkan.</p>'+
    '<details><summary>9 inventaris · '+rp(cost)+'</summary><ul>'+assets.map(([date,name,v])=>'<li>2025-'+date+' · '+name+' · '+rp(v)+'</li>').join('')+
    '</ul><p>Garis lurus 25% per tahun. Simulasi harian sejak siap digunakan, residu nol. Konvensi harian merupakan asumsi.</p></details>'+
    '<p><a href="https://drive.google.com/file/d/1eFUMSz3RlCZerS101_98FIDD3ncN-rBl/view" rel="noreferrer">Audit 2025, hlm. 13–14</a> · <a href="https://docs.google.com/spreadsheets/d/1C628AugO19n3_s7P4Jnd5bW27r5r1UTU/edit" rel="noreferrer">PJUM 02</a></p>'+check+'</details>';
}

async function renderJournalWorkspace(env, data, url, view, canPost, user) {
  const {posted,postedCash,settlements,pjum:postedPjum,manual,entries:postedEntries}=await postedJournalSources(env);
  if(financeDashboardAccess(user)){
    for(const {e,url:pdf} of (await receiptIndex(env,postedCash)).values()){
      if(!e.reports?.some(r=>r.url===pdf))e.reports=[{number:'Bukti transfer Mandiri',url:pdf},...(e.reports||[])];
    }
  }
  if (view === 'rekonsiliasi-bank') {
    const bankRaw = await repaymentSetting(env, staffBankKey);
    const history = bankRaw ? await withBankEvidence(env,JSON.parse(bankRaw),url) : null;
    const year = history?.coverage?.at(-1)?.year;
    const openingRaw = year ? await repaymentSetting(env, 'journal_opening_active:' + year) : null;
    const ids = new Set();
    const hasAllocations = history?.rows?.some(row => {
      const id = bankIdentity(row.id);
      if (!id) return false;
      const seen = ids.has(id);
      ids.add(id);
      return seen;
    });
    const {projects,allocationIssues} = hasAllocations || financeOwner(user)
      ? (await readIntegratedFinance(env, undefined, {reconcileAdvances:false,includeApprovalEvents:financeOwner(user)})) : {projects:[],allocationIssues:[]};
    const bankNotes=financeDashboardAccess(user)?await readBankNotes(env):null;
    if(financeOwner(user)&&bankRaw&&bankNotes)applyDocumentDates(projects,JSON.parse(bankRaw).rows,bankNotes,dateWib.format(new Date()));
    return bankReconciliation(history, openingRaw ? JSON.parse(openingRaw) : null,
      postedEntries,
      projects, url, bankNotes,false,financeOwner(user),allocationIssues,bankNotes?await verifiedFiles(env,history).catch(()=>null):null);
  }
  const isLedger = view === 'buku-besar';
  const status = ['posted', 'draft', 'review', 'all'].includes(url.searchParams.get('status')) ? url.searchParams.get('status') : 'posted';
  const projects = data.projects.map(project => project.id);
  const projectId = url.searchParams.get('proyek') ?? '';
  const from = url.searchParams.get('dari') ?? '';
  const through = url.searchParams.get('sampai') ?? '';
  const accountName = url.searchParams.get('akun') ?? '';
  const within = entry => (!from && !through) || (entry.date && (!from || entry.date >= from) && (!through || entry.date <= through));
  const labels = {posted:'Dibukukan', draft:'Draf', review:'Perlu verifikasi', all:'Semua status'};
  const archiveIds=new Set(postedPjum.filter(e=>e.archiveBatch).map(e=>e.requestId));
  const reconciled=new Map(postedPjum.filter(e=>e.reviewedRealization&&e.stage!=='Selisih lebih PJUM').map(e=>[e.requestId,e]));
  const alreadyLinked=entry=>{
   const line=reconciled.get(entry.requestId);
   if(!line)return false;
   if(entry.stage===umStage)return true;
   if(entry.stage==='Realisasi PJUM')return entry.amount===line.amount&&entry.reports?.length===1&&entry.reports[0].id===line.reports[0].id;
   return entry.stage==='Setoran kembali terverifikasi'&&postedCash.some(e=>((e.kind==='pku-refund'&&e.workflowId===entry.requestId&&e.debit.startsWith('1102.02 '))||(line.relatedMovements.includes(bankIdentity(e.bankId))&&e.debit==='1102 · Bank'))&&e.credit==='117 · Uang muka kegiatan'&&e.amount===entry.amount);
  };
  const draftIds = new Set(postedCash.filter(entry=>entry.stage===umStage).map(entry=>entry.requestId));
  const bankRaw = await repaymentSetting(env,staffBankKey);
  const history = bankRaw ? await withBankEvidence(env,JSON.parse(bankRaw),url) : null;
  const {byEntry}=bankDocumentIndex(history?.rows??[],postedEntries,url);
  const evidenceLinks=entry=>{
    const docs=byEntry.get(entry);
    if(!docs)return '';
    const links=Array.from(docs,([href,doc])=>sourceLink(doc.label,href,url.origin));
    // Keep previously visible supporting references outside the bank evidence allowlist.
    for(const item of [{number:entry.advance,url:entry.url??entry.request?.url},...(entry.reports??[])]){
      const target=item.url&&URL.parse(item.url,url.origin);
      if(!target||docs.has(target.href)||journalMailLink(target))continue;
      links.push(sourceLink(item.number,item.url,url.origin));
    }
    return [...new Set(links)].join(' · ');
  };
  const proof=entry=>{
    const links=evidenceLinks(entry);
    return links?'<details><summary>Bukti tertaut</summary>'+links+'</details>':'';
  };
  const statements = canPost && !isLedger ? history?.rows ?? [] : [];
  const internal = arcCloseoutJournal(history?.closing,postedEntries);
  const funds=dayunFunds(history);
  const advanceEntries=funds.entries.filter(line=>!postedEntries.some(e=>e.source===line.source||e.reference===line.source));
  if(Array.isArray(history?.closing?.projects) && Array.isArray(history.closing.entries)){
    const register=projectRegister(history);
    advanceEntries.push(...registerAdvances(register.projects,history.closing.transfers??[],spmAllocationId,postedEntries));
  }
  if(advanceEntries.length)for(const key of ['YG',...advanceEntries.map(e=>e.project)])if(!projects.includes(key))projects.push(key);
  if(internal.entries.length)for(const key of ['ARC3','YG'])if(!projects.includes(key))projects.push(key);
  const used = new Set([...posted,...postedCash].map(entry=>bankIdentity(entry.bankId)));
  const draftKey = entry => JSON.stringify([entry.requestId, entry.stage, entry.date, entry.amount, entry.bankReference ?? '']);
  const recognizedIds=new Set(postedPjum.map(e=>e.requestId));
  const postedDrafts = new Set([...postedPjum, ...postedCash.filter(entry => entry.kind === 'pjum-settlement')].map(draftKey));
  const proposed = isLedger || status === 'posted' ? [] : data.projects.flatMap(project => {
    const requests = new Map(project.requests.map(request => [request.id, request]));
    const classify = entry => ({...entry, project: project.id, request: requests.get(entry.requestId)});
    return [
      ...journalPreview(project).entries.filter(entry=>!alreadyLinked(entry)&&!(entry.stage==='Realisasi PJUM'&&requests.get(entry.requestId)?.reports.length>1&&recognizedIds.has(entry.requestId))&&!archiveIds.has(entry.requestId)&&(entry.stage!==umStage||!draftIds.has(entry.requestId))&&!postedDrafts.has(draftKey(entry))).map(classify),
      ...submittedJournalEntries(project.requests).map(entry => classify({...entry, stage:'PJUM menunggu persetujuan', underReview:true})),
    ];
  });
  const statusOf = entry => entry.posted ? 'posted' : entry.date || entry.underReview ? 'draft' : 'review';
  for (const entry of [...settlements,...manual,...postedPjum]) if(entry.bankId) used.add(bankIdentity(entry.bankId));
  const entries = [...postedEntries, ...internal.entries, ...advanceEntries, ...pendingRefunds(proposed,postedEntries)].sort((a,b) => (a.date || '9999').localeCompare(b.date || '9999'));
  const year = (from || through || data.bankAsOf || dateWib.format(new Date())).slice(0,4);
  // Use one approved baseline. A later snapshot replaces, never adds to, its predecessor.
  const scopedOpening = isLedger && !projectId && /^\d{4}$/.test(year);
  const anchor=scopedOpening?await env.DB.prepare("SELECT setting_key,setting_value FROM finance_settings WHERE setting_key GLOB 'journal_opening_active:[0-9][0-9][0-9][0-9]' AND setting_key<=? ORDER BY setting_key DESC LIMIT 1").bind('journal_opening_active:'+year).first():null;
  const openingRaw=anchor?.setting_value,anchorYear=anchor?.setting_key?.slice(-4)||year;
  const balances = new Map();
  const effectiveOpening=preciseOpening(openingRaw ? JSON.parse(openingRaw) : null);
  for (const row of effectiveOpening?.rows ?? []) {
    const item = balances.get(row.code) ?? {debit:0, credit:0};
    item.debit += Math.round(row.d * 100);
    item.credit += Math.round(row.c * 100);
    balances.set(row.code,item);
  }
  const opened = !!openingRaw;
  const ledgerLabel = name => {
    const code = name.split(' · ')[0];
    return opened && openingAccountLabels.has(code) ? code+' · '+openingAccountLabels.get(code) : name;
  };
  const accountOptions = accountLedger(entries).map(account => account.name);
  for (const code of balances.keys()) {
    if(!accountOptions.some(name=>name.startsWith(code+' · '))){
      const name=openingAccountLabels.get(code) ?? JSON.parse(openingRaw).rows.find(row=>row.code===code).name;
      accountOptions.push(code+' · '+name.replace(/ (Kaleka|Aramco|PPCF|SPM)$/,''));
    }
  }
  const selected = entries.filter(entry => (!projectId || entry.project === projectId || ((entry.internalCloseout||entry.internalAdvance) && projectId === 'YG')) &&
    (!accountName || [entry.debit, entry.credit].includes(accountName)));
  const shown = selected.filter(entry => within(entry) && (isLedger || status === 'all' || statusOf(entry) === status));
  const select = (name, label, values, value) => `<label>${label}<select name="${name}">${values.map(([key, title]) =>
    `<option value="${escape(key)}"${key === value ? ' selected' : ''}>${escape(title)}</option>`).join('')}</select></label>`;
  const filter = `<form class="filter" method="get"><input type="hidden" name="view" value="${view}">
    ${select('proyek','Proyek',[['','Semua proyek'],...projects.map(name=>[name,name])],projectId)}
    ${select('akun','Akun',[['','Semua akun'],...accountOptions.map(name=>[name,accountLabel(ledgerLabel(name))])],accountName)}
    <label>Dari tanggal<input type="date" name="dari" value="${escape(from)}"></label>
    <label>Sampai tanggal<input type="date" name="sampai" value="${escape(through)}"></label>
    ${isLedger ? '' : select('status','Status',Object.entries(labels),status)}<button type="submit">Tampilkan</button></form>`;
  const postedSource = entry => sourceLink(entry.source, entry.staffBatch
    ? '/finance/journal?project=Piutang#pelunasan-piutang' : '/finance/journal?view=jurnal&status=posted#'+encodeURIComponent(entry.source), url.origin);
  const transferNote=internal.warning?'<p role="alert">'+escape(internal.warning)+'</p>':
    shown.some(e=>e.internalCloseout||e.internalAdvance)?'<p class="note">Dana internal · Mutasi alokasi dari Lembar Kas. Kedua sisi memakai satu nomor jurnal. Saldo Mandiri dan total dana tetap. <a href="/finance/bank">Riwayat pemindahan ↗</a></p>':'';
  // Keep audit references separate from the posted ledger and opening balances.
  const historic=[];
  if(!accountName&&!from&&!through&&(isLedger||status==='posted')){
    const acer=data.acerReference;
    if(acer&&(!projectId||projectId==='YG'))historic.push(`<li><a href="/finance/controls#report-${encodeURIComponent(acer.id)}">YG · Servis Acer · ${escape(acer.number)}</a> · ${money(acer.amount)} · 2025:31 · <a href="https://docs.google.com/spreadsheets/d/${acer.auditShare.file}/edit">GL_2025 41 · BB Lem L133</a></li>`);
    for(const p of data.projects){
      if(projectId&&projectId!==p.id)continue;
      for(const r of p.requests)for(const report of r.reports||[]){
        const sheet=auditSheet(r,report,p.id);
        if(!sheet)continue;
        const conflict=postedEntries.some(e=>e.reports?.some(y=>y.id===report.id)||
          e.source==='JV-PJUM-'+report.id||(e.stage==='Realisasi PJUM'&&e.requestId===r.id));
        historic.push(`<li><a href="/finance/controls#report-${encodeURIComponent(report.id)}">${escape(p.id)} · ${escape(report.number||report.id)}</a> · ${money(report.amount)} · ${escape(sheet)}${report.auditShare?'<a href="https://docs.google.com/spreadsheets/d/'+encodeURIComponent(report.auditShare.file)+'/edit"> · GL 2025</a>':''}${conflict?' · Periksa jurnal terkait':''}</li>`);
      }
    }
  }
  const archivePanel='<p><a href="/finance/controls#arsip-gl">Mutasi dan buku besar 2022–2025 per proyek</a> · Referensi di luar saldo berjalan</p>'+(historic.length?`<details><summary>Referensi PJUM audit 2025 (${historic.length})</summary><p>Arsip ini tidak menambah saldo atau beban tahun berjalan. <a href="${auditUrl}">Buka buku besar audit 2025</a></p><ul>${historic.join('')}</ul></details>`:'');
  const heading = isLedger ? 'Buku Besar' : 'Jurnal Umum';
  if (isLedger) {
    const eligible = selected.filter(e=>e.posted&&(!opened||e.date?.slice(0,4)>=anchorYear));
    const previous = accountLedger(eligible.filter(entry => from && entry.date < from));
    const byName = new Map(accountLedger(eligible).map(account => [account.name,account]));
    const contents = accountOptions.filter(name => (!accountName || name === accountName) && (byName.has(name)||balances.has(name.split(' · ')[0]))).map(name => {
      const account = byName.get(name) ?? {name,lines:[]};
      const prior = previous.find(item => item.name === account.name);
      const initial = balances.get(name.split(' · ')[0]);
      let debit = (prior?.debit ?? 0) + (initial?.debit ?? 0);
      let credit = (prior?.credit ?? 0) + (initial?.credit ?? 0);
      const opening = netMovement(debit,credit);
      const lines = account.lines.filter(line => within(line.entry));
      const rows = lines.map(({entry, debit: dr, credit: cr}) => {
        debit += dr;
        credit += cr;
        return `<tr><td>${escape(entry.date)}</td><td>${postedSource(entry)}</td><td>${escape(entry.stage)}${proof(entry)}</td>
        <td>${money(dr)}</td><td>${money(cr)}</td><td>${netMovement(debit,credit)}</td></tr>`;
      }).join('');
      return `<details open><summary>${escape(ledgerLabel(account.name))}</summary><div class="table-wrap"><table>
      <thead><tr><th>Tanggal</th><th>Jurnal</th><th>Uraian</th><th>Debit</th><th>Kredit</th><th>${opened ? 'Saldo berjalan' : 'Mutasi berjalan'}</th></tr></thead>
      <tbody><tr><th colspan="5" scope="row">${opened ? 'Saldo awal periode' : 'Mutasi sebelum periode'}</th><td>${opening}</td></tr>${rows}</tbody>
      <tfoot><tr><th colspan="5" scope="row">${opened ? 'Saldo akhir berdasarkan jurnal dibukukan' : 'Mutasi kumulatif akhir periode'}</th><td>${netMovement(debit,credit)}</td></tr></tfoot></table></div></details>`;
    }).join('');
    return `<section><h2>${heading}</h2>${archivePanel}${effectiveOpening?.precisionNote ? "<p>"+escape(effectiveOpening.precisionNote)+"</p>" : ""}<p class="note">${opened ? 'Saldo awal '+escape(anchorYear)+' digabungkan dengan jurnal yang sudah dibukukan. Lihat <a href="?view=rekonsiliasi-bank">Rekonsiliasi Mandiri</a> untuk membandingkan saldo bank.' : projectId ? 'Saldo awal tersedia pada tampilan semua proyek. Tabel ini menampilkan mutasi proyek.' : 'Saldo awal pembukuan belum tersedia untuk pilihan periode ini. Tabel menampilkan mutasi jurnal yang sudah dibukukan.'}</p>
      ${filter}${transferNote}${contents || '<p class="note">Belum ada jurnal dibukukan untuk pilihan ini.</p>'}</section>`;
  }
  const batchRows = shown.filter(entry => entry.staffBatch);
  const batch = batchRows.length ? `<tr><td class="journal-date">${escape(batchRows[0].date)} – ${escape(batchRows.at(-1).date)}</td>
    <td>${postedSource(batchRows[0])}</td><th scope="row"><details><summary>Pelunasan piutang staf</summary>
    <ul>${batchRows.map(entry=>`<li>${escape(entry.date)} · ${escape(entry.stage)} · ${money(entry.amount)} · Ref. ${escape(entry.bankReference||entry.bankId)}${proof(entry)}</li>`).join('')}</ul>
    <p>Debit · 1102 · Bank</p><p>Kredit · 1121 · Piutang staf</p></details></th><td>Piutang</td><td>Dibukukan</td>
    <td class="amount">${money(batchRows.reduce((sum, entry) => sum + entry.amount, 0))}</td></tr>` : '';
  const rows = batch + shown.filter(entry=>!entry.staffBatch).map(entry => {
    const documents = evidenceLinks(entry) || [
      sourceLink(entry.advance,entry.url ?? entry.request?.url,url.origin),
      ...[...(entry.reports ?? []),...(entry.supporting ?? [])].map(report=>sourceLink(report.number,report.url,url.origin)),
    ].filter(Boolean).join(' · ');
    const match = canPost && !entry.posted && entry.stage===umStage && entry.request
      ? matchedAdvance(entry.request,statements) : null;
    const action = match && !used.has(match.identity) ? `<form class="journal-action" method="post" action="/finance/journal/verified-advance">
      <input type="hidden" name="um" value="${escape(entry.requestId)}">
      <input type="hidden" name="mutasi" value="${escape(match.bankId)}">
      <button type="submit">Bukukan pencairan UM</button></form>` : '';
    return `<tr${entry.posted ? ' id="'+escape(entry.source)+'"' : ''}><td class="journal-date">${escape(entry.date || '—')}</td><td>${entry.posted ? postedSource(entry) : '—'}</td>
      <th scope="row"><details><summary>${escape(entry.stage)}</summary>
        <p>Debit · ${escape(accountLabel(entry.debit))}</p><p>Kredit · ${escape(accountLabel(entry.credit))}</p>
        <p>Dokumen · ${documents || '—'}</p>${entry.reference ? `<p>Referensi · ${escape(entry.reference)}</p>` : ''}${entry.bankReference ? `<p>Referensi bank · ${escape(entry.bankReference)}</p>` : ''}
        ${entry.postedBy === automaticActor ? '<p>Dibukukan otomatis · Jurnal bulanan</p>' : ''}
        ${entry.bankId ? `<p>ID mutasi · ${escape(entry.bankId)}</p>` : ''}${action}</details></th>
      <td>${escape(entry.project)}</td><td>${labels[statusOf(entry)]}</td><td class="amount">${money(entry.amount)}</td></tr>`;
  }).join('');
  const total = shown.reduce((sum,entry)=>sum+entry.amount,0);
  const corePreview=year==='2026'&&projectId==='AK_CORE_2025'&&financeDashboardAccess(user)
    ? coreCorrectionPreview(preciseOpening(JSON.parse(await repaymentSetting(env,'journal_opening_active:2026')||'null')),postedEntries,canPost&&financeOwner(user)) : '';
  return corePreview+`${canPost ? manualJournalForm(projects, escape, statements, used) : ''}${settlementPanel(settlements,year,canPost,escape,money,statements.filter(row=>!used.has(bankIdentity(row.id)) && !settlements.some(item=>bankIdentity(item.bankId)===bankIdentity(row.id))))}<section><h2>${heading}</h2>${archivePanel}${filter}${transferNote}<div class="table-wrap"><table>
    <thead><tr><th>Tanggal transaksi</th><th>Nomor jurnal</th><th>Uraian</th><th>Proyek</th><th>Status</th><th>Nominal per sisi</th></tr></thead>
    <tbody>${rows || '<tr><td colspan="6">Belum ada entri untuk pilihan ini.</td></tr>'}</tbody>
    <tfoot><tr><th scope="row" colspan="5">Total per sisi</th><td>${money(total)}</td></tr></tfoot></table></div></section>`;
}

export async function financeJournalRoute(req, env, {canPost = false, user = null} = {}) {
  const headers = {'Cache-Control': 'private, no-store'};
  if (req.method !== 'GET') {
    return new Response('Metode tidak didukung.', {status: 405, headers: {...headers, Allow: 'GET'}});
  }

  const url = new URL(req.url);
  const requestedView = url.searchParams.get('view');
  const bankView = requestedView === 'rekonsiliasi-bank';
  const data = bankView ? {projects:[{id:'Mandiri', requests:[]}], warnings:[]}
    : await readIntegratedFinance(env, undefined, {includeApprovalEvents: true});
  if(!bankView&&requestedView!=='buku-besar'&&data.projects.some(p=>p.requests.some(r=>r.reports.length>1))){
    const raw=await repaymentSetting(env,staffBankKey);
    if(raw)applyDocumentDates(data.projects,JSON.parse(raw).rows||[],await readBankNotes(env),dateWib.format(new Date()));
  }
  const workspace = ['jurnal', 'buku-besar', 'rekonsiliasi-bank'].includes(requestedView) ? requestedView
    : !requestedView && !url.searchParams.has('project') && !url.searchParams.has('um') ? 'jurnal' : null;
  const projectId = (!bankView && url.searchParams.get('project')) || data.projects.find(item => item.id === 'PENABULU')?.id || data.projects[0]?.id;
  const project = data.projects.find(item => item.id === projectId);
  if (!project) return new Response('Proyek tidak ditemukan.', {status: 404, headers});

  const requestId = bankView ? null : url.searchParams.get('um');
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
  const dateCell = entry => escape(entry.date || 'Belum terverifikasi')+
    (!entry.date&&entry.stage==='Realisasi PJUM'&&requests.get(entry.requestId)?.dateCheck
      ? '<br><small>'+escape(requests.get(entry.requestId).dateCheck)+'</small>':'')+
    (entry.stage==='Realisasi PJUM'&&entry.reports.length===1&&entry.reports[0].documentSource
      ? '<br>'+sourceLink('Tanggal dokumen',entry.reports[0].documentSource,url.origin):'');
  const rows = entries.map(entry => `<tr>
    <td>${dateCell(entry)}</td><td>${sourceLink(entry.advance, requests.get(entry.requestId).url, url.origin)}</td>
    <td>${entry.reports.length ? entry.reports.map(report => sourceLink(report.number, report.url, url.origin)).join(', ') : sourceLink(entry.advance, requests.get(entry.requestId).url, url.origin)}</td><td>${escape(entry.stage)}${entry.bankReference ? `<br><small>Ref. ${escape(entry.bankReference)}</small>` : ''}</td>
    <td>${escape(accountLabel(entry.debit))}</td><td>${escape(accountLabel(entry.credit))}</td><td>${idr.format(entry.amount / 100)}</td>
  </tr>`).join('');
  const accounts = accountLedger(entries);
  const accountRows = accounts.map(account => {
    const dated = account.lines.filter(line => line.entry.date);
    const debit = dated.reduce((sum, line) => sum + line.debit, 0);
    const credit = dated.reduce((sum, line) => sum + line.credit, 0);
    return `<tr><th scope="row">${escape(accountLabel(account.name))}</th><td class="amount">${money(account.debit)}</td>
      <td class="amount">${money(account.credit)}</td><td class="amount">${netMovement(debit, credit)}</td>
      <td class="amount">${money(account.debit - debit + account.credit - credit)}</td></tr>`;
  }).join('');

  const journalBank = accounts.find(account => account.name === bank);
  const bankComparison = [
    ['Kas masuk', project.cashIn, journalBank?.debit ?? 0],
    ['Kas keluar', project.cashOut, journalBank?.credit ?? 0],
    ['Arus kas bersih', project.netCash, (journalBank?.debit ?? 0) - (journalBank?.credit ?? 0)],
  ];
  const ledger = accounts.map(({name, debit, credit, lines}) => {
    let runningDebit = 0;
    let runningCredit = 0;
    return `<details>
    <summary>${escape(accountLabel(name))} · Mutasi bersih ${netMovement(debit, credit)}</summary>
    <div class="table-wrap" tabindex="0" role="region" aria-label="Rincian akun ${escape(accountLabel(name))}"><table><thead><tr><th>Tanggal</th><th>UM</th><th>Tahap</th><th>Akun lawan</th><th>Debit</th><th>Kredit</th><th>Mutasi kumulatif bertanggal</th></tr></thead>
    <tbody>${lines.map(line => {
      if (line.entry.date) {
        runningDebit += line.debit;
        runningCredit += line.credit;
      }
      return `<tr>
      <td>${dateCell(line.entry)}</td>
      <td><a href="?${escape(new URLSearchParams({project: projectId, um: line.entry.requestId}))}#jurnal">${escape(line.entry.advance)}</a></td>
      <td>${escape(line.entry.stage)}</td><td>${escape(accountLabel(line.counterpart))}</td><td>${money(line.debit)}</td><td>${money(line.credit)}</td><td>${line.entry.date ? netMovement(runningDebit, runningCredit) : '—'}</td>
    </tr>`; }).join('')}</tbody>
    <tfoot><tr><th scope="row" colspan="4">Total mutasi akun</th><td>${money(debit)}</td><td>${money(credit)}</td><td>${netMovement(runningDebit, runningCredit)}</td></tr></tfoot></table></div>
  </details>`;
  }).join('');
  const submitted = submittedJournalEntries(selectedRequests);
  const submittedTotal = submitted.reduce((sum, entry) => sum + entry.amount, 0);
  const submittedRows = submitted.map(entry => '<tr><th scope="row">' + escape(entry.advance) + '</th><td>' +
    entry.reports.map(report => sourceLink(report.number, report.url, url.origin)).join(', ') +
    '</td><td>' + escape(accountLabel(entry.debit)) + '</td><td>' + escape(accountLabel(entry.credit)) + '</td><td>' + money(entry.amount) + '</td></tr>').join('');
  const submittedAccounts = accountLedger(submitted).map(account => '<tr><th scope="row">' +
    escape(accountLabel(account.name)) + '</th><td>' + money(account.debit) + '</td><td>' + money(account.credit) + '</td></tr>').join('');
  const journalTotal = entries.reduce((total, entry) => total + entry.amount, 0);
  const undated = entries.filter(entry => !entry.date);
  const undatedRows = undated.map(entry => `<tr>
    <th scope="row"><a href="?${escape(new URLSearchParams({project: projectId, um: entry.requestId}))}#jurnal">${escape(entry.advance)}</a></th>
    <td>${escape(entry.source)}</td><td>${escape(entry.stage)}</td><td>${money(entry.amount)}</td>
  </tr>`).join('');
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
  const workspaceContent = workspace ? await renderJournalWorkspace(env, data, url, workspace, canPost, user) : '';
  const staffRepaymentSection = projectId === 'Piutang' && !requestId ? await renderStaffRepaymentDrafts(env, canPost) : '';
  const projectContent = bankView ? '' : staffRepaymentSection || `<nav aria-label="Bagian halaman"><a href="#ringkasan">Ringkasan</a><a href="#jurnal">Jurnal</a><a href="#buku-besar">Buku Besar</a>${data.cashAvailable && !requestId ? '<a href="#cakupan-bank">Cakupan Bank</a>' : ''}<a href="#bagan-akun">Bagan Akun</a><a href="#saldo-awal">Saldo Awal</a><a href="#pemeriksaan">Kesiapan Pembukuan</a></nav>
${requestId ? `<p class="note">Rincian UM ${escape(selectedRequests[0].number)} · <a href="?${escape(new URLSearchParams({project: projectId}))}">Tampilkan seluruh UM proyek</a></p>` : ''}
<section id="ringkasan"><h2>Ringkasan proyek</h2>
${data.cashAvailable ? '' : '<p class="note">Register bank belum tersedia.</p>'}
<dl>${summary.filter((_, index) => data.cashAvailable || index >= 3).map(([label, amount]) =>
    `<div><dt>${label}</dt><dd>${money(amount)}</dd></div>`).join('')}</dl>
${messages.length ? `<details class="warning" open><summary>Perlu diperiksa (${messages.length})</summary><ul>${messages.map(message => `<li>${escape(message)}</li>`).join('')}</ul></details>` : ''}
<details><summary>Penyelesaian uang muka per pengajuan</summary>
<div class="table-wrap" tabindex="0" role="region" aria-label="Tabel penyelesaian uang muka"><table><thead><tr><th>UM</th><th>Pencairan</th><th>PJUM disetujui</th><th>Setoran terverifikasi</th><th>Sisa UM</th></tr></thead>
<tbody>${reconciliationRows || '<tr><td colspan="5">Belum ada pencairan UM.</td></tr>'}</tbody></table></div>
</details>
</section>
<section id="jurnal"><h2>Usulan jurnal</h2>
<div class="table-wrap" tabindex="0" role="region" aria-label="Tabel usulan jurnal"><table><thead><tr><th>Tanggal sumber</th><th>UM</th><th>Dokumen terkait</th><th>Tahap</th><th>Debit</th><th>Kredit</th><th>Nominal per sisi</th></tr></thead>
<tbody>${rows || '<tr><td colspan="7">Belum ada usulan jurnal untuk proyek ini.</td></tr>'}</tbody></table></div>
<p class="total">Total jurnal · Debit ${money(journalTotal)} · Kredit ${money(journalTotal)}</p>
${submitted.length ? `<h3>Draf jurnal PJUM menunggu persetujuan</h3><div class="table-wrap"><table><thead><tr><th>UM</th><th>PJUM terkait</th><th>Debit</th><th>Kredit</th><th>Nominal</th></tr></thead><tbody>${submittedRows}</tbody></table></div><p>Total nominal per sisi ${money(submittedTotal)}</p>` : ''}
</section>
<section id="buku-besar"><h2>Buku besar UM/PJUM</h2>
${accountRows ? `<div class="table-wrap" tabindex="0" role="region" aria-label="Ringkasan mutasi per akun">
<table><thead><tr><th>Akun sementara</th><th class="amount">Total debit</th><th class="amount">Total kredit</th>
<th class="amount">Mutasi bersih bertanggal</th><th class="amount">Nominal tanpa tanggal</th></tr></thead>
<tbody>${accountRows}</tbody></table></div>` : ''}
${ledger || '<p>Belum ada mutasi akun.</p>'}
${submitted.length ? `<h3>Draf jurnal menunggu persetujuan</h3><div class="table-wrap"><table><thead><tr><th>Akun sementara</th><th>Debit</th><th>Kredit</th></tr></thead><tbody>${submittedAccounts}</tbody></table></div>` : ''}
</section>
${data.cashAvailable && !requestId ? `<section id="cakupan-bank"><h2>Cakupan mutasi bank</h2>
<p class="note">Perbandingan register bank dengan usulan jurnal UM/PJUM. Selisih perlu ditinjau per transaksi.</p>
<div class="table-wrap" tabindex="0" role="region" aria-label="Perbandingan register bank dan usulan jurnal"><table>
<thead><tr><th>Mutasi</th><th class="amount">Register bank</th><th class="amount">Usulan jurnal UM/PJUM</th><th class="amount">Selisih</th></tr></thead>
<tbody>${bankComparison.map(([label, register, journal]) =>
  `<tr><th scope="row">${label}</th><td class="amount">${money(register)}</td><td class="amount">${money(journal)}</td><td class="amount">${money(register - journal)}</td></tr>`).join('')}</tbody></table></div></section>` : ''}
<section id="bagan-akun"><h2>Bagan Akun Yayasan Gambut</h2>
<p class="note">Status bagan akun · Draf</p>
<div class="table-wrap"><table><thead><tr><th>Kode</th><th>Akun</th><th>Kelompok laporan</th><th>Catatan pemetaan</th></tr></thead><tbody>
<tr><td>1101</td><td>Kas</td><td>Aset lancar</td><td>Pisahkan kas dan saldo tiap rekening bank</td></tr>
<tr><td>1102</td><td>Bank</td><td>Aset lancar</td><td>Rinci per rekening</td></tr><tr><td>1102.02</td><td>Mandiri Tabungan Bisnis Pekanbaru Nangka</td><td>Aset lancar</td><td>Kas umum YG</td></tr>
<tr><td>1121</td><td>Piutang lain-lain</td><td>Aset lancar</td><td>Rinci per pihak dan cocokkan dengan audit</td></tr>
<tr><td>117</td><td>Uang muka kegiatan</td><td>Aset lancar</td><td>Kode historis campuran. Gunakan untuk UM yang sudah diidentifikasi</td></tr>
<tr><td>1141</td><td>Beban dibayar di muka</td><td>Aset lancar</td><td>Rinci per kontrak atau periode</td></tr>
<tr><td>1201</td><td>Aset tetap — biaya perolehan</td><td>Aset tidak lancar</td><td>Cocokkan dengan register aset</td></tr>
<tr><td>1209</td><td>Akumulasi penyusutan</td><td>Aset tidak lancar (kontra aset)</td><td>Cocokkan dengan register aset</td></tr>
<tr><td>211</td><td>Utang / pinjaman</td><td>Liabilitas</td><td>Kode historis GL 2025</td></tr>
<tr><td>2121</td><td>Beban yang masih harus dibayar</td><td>Liabilitas</td><td>Rinci per kewajiban</td></tr>
<tr><td>2131</td><td>Pendapatan diterima di muka</td><td>Liabilitas</td><td>Periksa ketentuan kontrak dan jurnal audit</td></tr>
<tr><td>3101</td><td>Aset neto tanpa pembatasan</td><td>Aset neto</td><td>Cocokkan dengan saldo audit</td></tr>
<tr><td>3201</td><td>Aset neto dengan pembatasan</td><td>Aset neto</td><td>Rinci pembatasan dari pemberi sumber daya</td></tr>
<tr><td>4111</td><td>Hibah / donasi tanpa pembatasan</td><td>Penghasilan</td><td>Verifikasi ketentuan pemberi dana</td></tr>
<tr><td>4211</td><td>Hibah / donasi dengan pembatasan</td><td>Penghasilan</td><td>Catat proyek dan pembatasan pemberi dana</td></tr>
<tr><td>4311</td><td>Pendapatan bunga bank</td><td>Penghasilan</td><td>Gunakan untuk kredit bunga bank</td></tr>
<tr><td>511</td><td>Beban gaji</td><td>Beban</td><td>Kode historis campuran. Verifikasi jenis transaksi</td></tr>
<tr><td>5201</td><td>Beban kegiatan program</td><td>Beban</td><td>Simpan proyek dan kegiatan sebagai rincian transaksi</td></tr>
<tr><td>1131</td><td>Beban sewa</td><td>Beban</td><td>Kode historis GL 2025. Kelompok laporan mengikuti jenis akun</td></tr>
<tr><td>6101</td><td>Biaya administrasi bank</td><td>Beban</td><td>Kode historis GL 2025</td></tr>
<tr><td>6102</td><td>Beban pajak bunga bank</td><td>Beban</td><td>Potongan pajak atas bunga rekening</td></tr>
<tr><td>6103</td><td>Beban meterai</td><td>Beban</td><td>Biaya meterai</td></tr>
</tbody></table></div>
</section>
<section id="saldo-awal"><h2>Pratinjau saldo awal</h2>
<p class="note">Buka draf tersimpan atau pratinjau CSV saldo awal.</p>
<label for="opening-file">CSV saldo awal</label> <input id="opening-file" type="file" accept=".csv,text/csv">
<details><summary>Tempel isi CSV</summary>
<label for="opening-paste">Isi CSV saldo awal</label><textarea id="opening-paste" rows="6" style="display:block;width:100%;margin:.5rem 0"></textarea>
<button id="opening-preview" type="button">Pratinjau CSV</button></details>
<p id="opening-status" role="status"></p>
<button id="opening-save" type="button" disabled>Simpan draf saldo awal</button>
<label for="opening-year">Tahun draf</label> <input id="opening-year" type="number" min="2000" max="2099" value="2026">
<button id="opening-load" type="button">Buka draf</button>
${canPost ? '<button id="opening-activate" type="button" disabled>Tetapkan saldo awal di Buku Besar</button>' : ''}
<p id="opening-saved" role="status"></p>
<div class="table-wrap" id="opening-table" hidden><table><thead><tr><th>Tanggal</th><th>Pos audit</th><th>Kode tersimpan</th><th>Saran kode akun</th><th class="amount">Debit</th><th class="amount">Kredit</th><th>Rincian pendukung</th><th>Status rekonsiliasi</th></tr></thead><tbody id="opening-rows"></tbody></table></div>
<script>
const openingFile = document.getElementById('opening-file');
const openingPaste = document.getElementById('opening-paste');
const openingStatus = document.getElementById('opening-status');
const openingTable = document.getElementById('opening-table');
const openingRows = document.getElementById('opening-rows');
const openingSave = document.getElementById('opening-save');
const openingYear = document.getElementById('opening-year');
const openingSaved = document.getElementById('opening-saved');
const openingActivate = document.getElementById('opening-activate');
let openingDraft = null, openingBusy = false, loadedOpening = null;
const openingUrl = year => '/finance/journal/opening-draft?year=' + encodeURIComponent(year);
const rupiahOpening = new Intl.NumberFormat('id-ID', {style:'currency',currency:'IDR',maximumFractionDigits:0});
const openingAccountSuggestions = new Map([
  [
    "kas dan setara kas",
    "1101 / 1102 · Rinci kas dan bank"
  ],
  [
    "piutang lain-lain",
    "1121"
  ],
  [
    "beban dibayar di muka dan uang muka",
    "1141 / 117 · Rinci beban dibayar di muka dan UM"
  ],
  [
    "aset tetap bersih",
    "1201 / 1209 · Rinci biaya perolehan dan akumulasi penyusutan"
  ],
  [
    "pendapatan diterima di muka",
    "2131"
  ],
  [
    "beban yang masih harus dibayar",
    "2121"
  ],
  [
    "aset neto tanpa pembatasan",
    "3101"
  ],
  [
    "aset neto dengan pembatasan",
    "3201"
  ]
]);
function suggestedOpeningAccount(name) {
  const key = name.toLowerCase().trim().replace(/\\s+/g, ' ').replace(/[–—]/g, '-');
  return openingAccountSuggestions.get(key) || 'Perlu ditinjau Finance';
}
function renderOpeningRows(rows) {
  openingRows.replaceChildren();
  for (const row of rows) {
    const tr = openingRows.insertRow();
    for (const value of [row.date,row.name,row.code || 'Belum dipetakan',suggestedOpeningAccount(row.name),rupiahOpening.format(row.d),rupiahOpening.format(row.c),row.notes || '—',row.status || 'Belum dicatat']) tr.insertCell().textContent = value;
  }
  openingTable.hidden = false;
}
async function openingRequest(year, draft) {
  const response = await fetch(openingUrl(year), draft ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(draft)} : {cache:'no-store'});
  const data = await response.json();
  if (!response.ok) throw Error(data.error || 'Draf saldo awal belum dapat diproses.');
  return data;
}
function showOpeningTotals(rows, debit, credit, label) {
  const missing = rows.filter(row => !row.code.trim()).length;
  openingStatus.textContent = 'Debit ' + rupiahOpening.format(debit) + ' · Kredit ' + rupiahOpening.format(credit)
    + ' · ' + (debit === credit ? 'Seimbang' : 'Selisih ' + rupiahOpening.format(debit-credit))
    + ' · ' + missing + ' dari ' + rows.length + ' pos tanpa kode akun · ' + label;
}
function showSavedDraft(draft, activeId) {
  loadedOpening = draft;
  if (openingActivate) openingActivate.disabled = !!activeId || !draft.rows.every(row => row.code.trim());
  renderOpeningRows(draft.rows);
  const label = !activeId ? 'Draf belum dibukukan.' : activeId === draft.id
    ? 'Saldo awal ini sudah aktif di Buku Besar.'
    : 'Buku Besar memakai versi saldo awal lain. Draf ini belum dibukukan.';
  showOpeningTotals(draft.rows, draft.debit, draft.credit, label);
  openingSaved.textContent = 'Versi tersimpan: ' + new Date(draft.savedAt).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'}) + ' WIB · ' + draft.savedBy;
}
openingActivate?.addEventListener('click', async () => {
  if (!loadedOpening || openingBusy || String(loadedOpening.year) !== openingYear.value) return;
  openingBusy = true;
  openingActivate.disabled = true;
  try {
    const response = await fetch(openingUrl(loadedOpening.year), {method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:loadedOpening.id})});
    const result = await response.json();
    if (!response.ok) throw Error(result.error);
    window.location.href = '?view=buku-besar&dari=' + loadedOpening.year + '-01-01';
  } catch (error) { openingSaved.textContent = error.message; openingActivate.disabled = false; }
  finally { openingBusy = false; }
});
document.getElementById('opening-load').addEventListener('click', async () => {
  if (openingBusy) return;
  openingBusy = true;
  openingFile.disabled = true;
  openingPaste.disabled = true;
  openingSave.disabled = true;
  openingDraft = null;
  loadedOpening = null;
  if (openingActivate) openingActivate.disabled = true;
  openingFile.value = '';
  openingRows.replaceChildren();
  openingTable.hidden = true;
  openingStatus.textContent = '';
  openingSaved.textContent = '';
  try {
    const {draft,activeId} = await openingRequest(openingYear.value);
    if (draft) showSavedDraft(draft,activeId);
    else openingSaved.textContent = activeId ? 'Saldo awal sudah aktif. Tidak ada draf tersimpan.' : 'Belum ada draf tersimpan untuk tahun tersebut.';
  } catch (error) { openingSaved.textContent = error.message; }
  finally { openingBusy = false; openingFile.disabled = false; openingPaste.disabled = false; }
});
openingSave.addEventListener('click', async () => {
  if (!openingDraft || openingBusy) return;
  openingBusy = true;
  openingSave.disabled = true;
  openingFile.disabled = true;
  openingPaste.disabled = true;
  try {
    const {draft,activeId} = await openingRequest(openingDraft.rows[0].date.slice(0,4), openingDraft);
    openingDraft = null;
    showSavedDraft(draft,activeId);
  } catch (error) { openingSaved.textContent = error.message; openingSave.disabled = false; }
  finally { openingBusy = false; openingFile.disabled = false; openingPaste.disabled = false; }
});
function resetOpeningPreview() {
  loadedOpening = null;
  if (openingActivate) openingActivate.disabled = true;
  openingDraft = null;
  openingSave.disabled = true;
  openingSaved.textContent = '';
  openingRows.replaceChildren();
  openingTable.hidden = true;
  openingStatus.textContent = '';
}
function previewOpeningCsv(source) {
  resetOpeningPreview();
  try {
    if (new TextEncoder().encode(source).length > 250000) throw Error('Ukuran CSV maksimal 250 KB.');
    const lines = source.trim().split(/\\r?\\n/).filter(line => line.trim());
    const cells = line => {
      const fields = line.match(/"(?:[^"]|"")*"|[^,]+|(?<=,)(?=,|$)|^(?=,)/g) || [];
      if (fields.join(',') !== line) throw Error('Periksa format CSV. Setiap pos harus berada pada satu baris.');
      return fields.map(field => field.replace(/^"|"$/g, '').replaceAll('""','"').trim());
    };
    const header = cells(lines.shift() || '');
    const columns = ['Tanggal','Pos audit','Debit audit (Rp)','Kredit audit (Rp)','Kode akun YG'].map(name => header.indexOf(name));
    if (!lines.length || columns.includes(-1)) throw Error('Gunakan kolom CSV rekonsiliasi saldo awal YG.');
    const amounts = value => {
      if (!/^\\d+$/.test(value)) throw Error('Nominal harus berupa rupiah bulat tanpa pemisah ribuan.');
      const amount = Number(value);
      if (!Number.isSafeInteger(amount)) throw Error('Nominal melebihi batas perhitungan.');
      return amount;
    };
    let debit = 0, credit = 0;
    const rows = lines.map(line => {
      const row = cells(line);
      if (row.length !== header.length) throw Error('Jumlah kolom berbeda dari judul CSV.');
      const [date, name, debitValue, creditValue, code] = columns.map(index => row[index]);
      const notes = row[header.indexOf('Rincian pendukung')] || '';
      const status = row[header.indexOf('Status')] || '';
      const parsed = new Date(date);
      if (!/^20\\d{2}-01-01$/.test(date) || !Number.isFinite(parsed.getTime()) || !name) throw Error('Isi tanggal 1 Januari dan nama pos audit.');
      const d = amounts(debitValue), c = amounts(creditValue);
      if ((d > 0) === (c > 0)) throw Error('Isi nominal hanya pada satu sisi per baris.');
      debit += d;
      credit += c;
      return {date, name, code, notes, status, d, c};
    });
    if (new Set(rows.map(row => row.date)).size !== 1) throw Error('Pilih satu tahun saldo awal per file.');
    if (!Number.isSafeInteger(debit) || !Number.isSafeInteger(credit)) throw Error('Total melebihi batas perhitungan.');
    renderOpeningRows(rows);
    openingYear.value = rows[0].date.slice(0,4);
    if (debit === credit) { openingDraft = {rows}; openingSave.disabled = false; }
    showOpeningTotals(rows, debit, credit, 'Pratinjau belum dibukukan.');
  } catch (error) { openingStatus.textContent = error.message; }
}
openingFile.addEventListener('change', async () => {
  resetOpeningPreview();
  openingPaste.value = '';
  const file = openingFile.files[0];
  if (!file) return;
  try {
    if (file.size > 250000) throw Error('Ukuran CSV maksimal 250 KB.');
    const source = await file.text();
    if (openingFile.files[0] === file && !openingBusy) previewOpeningCsv(source);
  } catch (error) {
    if (openingFile.files[0] === file) openingStatus.textContent = error.message;
  }
});
openingPaste.addEventListener('input', () => {
  if (openingBusy) return;
  openingFile.value = '';
  resetOpeningPreview();
});
document.getElementById('opening-preview').addEventListener('click', () => {
  if (openingBusy) return;
  openingFile.value = '';
  previewOpeningCsv(openingPaste.value);
});
</script></section>
<section id="pemeriksaan"><h2>Kesiapan pembukuan</h2>
<dl>
  <div><dt>Baris dengan tanggal sumber</dt><dd>${entries.length - undated.length} dari ${entries.length}</dd></div>
  <div><dt>Baris tanpa tanggal sumber</dt><dd>${undated.length}</dd></div>
  <div><dt>Akun sementara perlu dipadankan</dt><dd>${accounts.length}</dd></div>
  <div><dt>Saldo awal buku besar</dt><dd>Belum ditetapkan</dd></div>
</dl>
${undated.length ? `<details open><summary>Telusuri transaksi tanpa tanggal sumber</summary>
<div class="table-wrap" tabindex="0" role="region" aria-label="Transaksi tanpa tanggal sumber"><table>
<thead><tr><th>UM</th><th>Referensi dokumen</th><th>Tahap</th><th>Nominal</th></tr></thead><tbody>${undatedRows}</tbody>
</table></div></details>` : ''}
</section>`;
  return new Response(`<!doctype html>
<html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Jurnal &amp; Buku Besar · YG Finance</title>
<style>
*{box-sizing:border-box}
:root{font:16px/1.5 system-ui,sans-serif;color:#172e27;background:#f3f6f4;--border:#dce7e1;--accent:#176249;--muted:#495e55}
body{margin:0}
main{width:min(100% - 2rem,1240px);margin:auto;padding:1.5rem 0 3rem}
a{color:var(--accent);text-underline-offset:.18em}
:focus-visible{outline:3px solid #197256;outline-offset:3px}
h1,h2,h3,p{margin:0}
h1{font-size:clamp(1.8rem,5vw,2.75rem);line-height:1.16;letter-spacing:-.04em}
h2{font-size:1.25rem}h3{font-size:1rem;margin-top:1.25rem}
.hero{margin-top:1rem;padding:clamp(1rem,3vw,2rem);border:1px solid var(--border);border-radius:1rem;background:#e5f1ea;display:flex;gap:1rem 2rem;justify-content:space-between;align-items:end;flex-wrap:wrap}
.hero p,.note{color:var(--muted);margin-top:.4rem}
.filter{display:flex;align-items:end;gap:.5rem;flex-wrap:wrap}
.filter label{display:grid;gap:.25rem;font-weight:650;min-width:0}
select,button{font:inherit;padding:.55rem .7rem;border-radius:.5rem;border:1px solid #849e91;min-height:44px;max-width:100%}
select{color:inherit;background:#fff}button{background:#135a43;color:#fff;border-color:#135a43;cursor:pointer}
nav{display:flex;flex-wrap:wrap;gap:.5rem;margin:1rem 0}
nav a{text-decoration:none}
nav a:hover{text-decoration:underline}
nav a[aria-current=page]{background:#176249;color:#fff}
section>.filter{margin-top:1rem}
.filter input[type=date]{font:inherit;border:1px solid #849e91;border-radius:.5rem;padding:.55rem;min-height:44px}
nav a{background:#fff;border:1px solid var(--border);border-radius:.55rem;padding:.5rem .8rem;font-weight:650}
section{margin-top:1rem;padding:clamp(.8rem,2.5vw,1.4rem);background:#fff;border:1px solid var(--border);border-radius:.9rem;scroll-margin:1rem}
section:target{border-color:#629c87}
.table-wrap{overflow:auto;margin-top:.8rem;border:1px solid var(--border);border-radius:.55rem}
table{width:100%;border-collapse:collapse;font-size:.9rem}
th,td{padding:.66rem .75rem;border-bottom:1px solid var(--border);text-align:left;vertical-align:top}
thead,tfoot{background:#eaf2ee}tbody tr:nth-child(even){background:#f7faf8}
tbody tr:last-child>*{border-bottom:0}
td:last-child,.amount{white-space:nowrap;text-align:right;font-variant-numeric:tabular-nums}
details{margin-top:.65rem;border:1px solid var(--border);border-radius:.55rem;padding:.65rem .75rem}
summary{cursor:pointer;font-weight:650;overflow-wrap:anywhere}
dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,170px),1fr));gap:.65rem;margin:1rem 0 0}
dl div{background:#f1f6f3;border-radius:.55rem;padding:.75rem}
dt{font-size:.86rem;color:var(--muted)}dd{margin:.25rem 0 0;font-weight:700;font-variant-numeric:tabular-nums}
.warning{background:#fff7e3;border-color:#ecd9ae}
.total{margin-top:.8rem;font-weight:650}
.journal-date{white-space:nowrap}
.bank-metrics{grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr))}
.bank-metrics dd{font-size:1.2rem}
.bank-status{display:inline-block;padding:.2rem .5rem;background:#eaf2ee;border-radius:.4rem;font-weight:650}
.bank-notes textarea{width:100%;min-width:12rem;font:inherit}
.bank-notes p{white-space:pre-wrap;font-weight:400;overflow-wrap:anywhere}
.bank-reference{display:block;margin-top:.3rem;color:var(--muted);font-weight:400}
@media(max-width:40rem){.filter label{flex:1 1 100%}.filter input,.filter select{width:100%}}
.journal-meta dd{overflow-wrap:anywhere}
.journal-action{margin-top:1rem}
.archived-view:not(:has(:target)){display:none}
.saldo-view>section:not(#saldo-awal):not(#bagan-akun),.saldo-view>nav{display:none}
</style></head><body><main>
<a href="/finance">← YG Finance</a>
<header class="hero">
<div><h1>${bankView ? 'Rekonsiliasi Mandiri' : 'Jurnal &amp; Buku Besar'}</h1>
</div>
${workspace ? '' : `<form method="get" class="filter"><input type="hidden" name="view" value="rekonsiliasi"><label for="project">Proyek<select name="project" id="project">${options}</select></label><button>Tampilkan</button></form>`}
</header>
${journalNav(workspace || (requestedView === 'saldo' ? 'saldo' : 'rekonsiliasi'))}
${workspace ? workspaceContent + (!requestedView ? `<div class="archived-view">${projectContent}</div>` : '') : requestedView === 'saldo' ? `<div class="saldo-view">${projectContent}</div>` : projectContent}</main></body></html>`, {headers: {...headers, 'Content-Type': 'text/html; charset=utf-8'}});
}
