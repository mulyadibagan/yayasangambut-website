import {advanceProjects} from './advance-projects.mjs';
import {financeProject} from './finance-integration.mjs';

const bankAccount = '1102 · Bank';
const advanceAccount = '117 · Uang muka kegiatan';
const programExpense = '5201 · Beban kegiatan program';
const reimbursementPayable = 'Utang penggantian biaya';
const salaryExpense = '511 · Beban gaji';
const bankFeeExpense = '6101 · Biaya administrasi bank';
const programProjects = new Set(advanceProjects.filter(project => project.id !== 'YG').map(project => project.id));
const bankFeeDescriptions = new Set(['BIAYA ADM', 'BIAYA ADMIN', 'BIAYA ADMINISTRASI', 'BIAYA ADMINISTRASI BANK']);
const ref = value => String(value ?? '').trim().toUpperCase();
const cents = value => Number.isSafeInteger(value) && value > 0 ? value * 100 : 0;
export const bankIdentity = id => /^20\d{2}:\d+(?::\d+)?$/.test(id ?? '') ? id.split(':').slice(0,2).join(':') : null;

export async function monthlyPayrollPayments(env, period) {
  const table = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='yg_payroll_payments'").first();
  if (!table) return [];
  const {results} = await env.DB.prepare(`
    SELECT p.id, p.request_id, p.paid_date, p.reference, p.amount, p.bank_entry_id,
      p.proof_ids, r.period, r.total, r.items
    FROM yg_payroll_payments p JOIN yg_payroll_requests r ON r.id=p.request_id
    WHERE p.paid_date LIKE ? AND r.status='approved' AND r.cancelled_at IS NULL
  `).bind(period + '-%').all();
  return results;
}

export function payrollBankEntries(payments, uniqueRows) {
  return payments.flatMap(payment => {
    if (!payment.bank_entry_id?.startsWith('bank:')) return [];
    const row = uniqueRows.get(payment.bank_entry_id.slice(5));
    const amount = cents(payment.amount);
    const reference = ref(payment.reference);
    if (!row || row.dateIssue || row.date !== payment.paid_date || row.debit !== amount || row.credit !== 0 ||
        !reference || reference === '-' || reference !== ref(row.reference) ||
        !JSON.parse(payment.proof_ids).length) return [];
    const items = JSON.parse(payment.items);
    const projects = new Set(items.map(item => financeProject(item.program)));
    const proof = JSON.parse(payment.proof_ids);
    const requestUrl = '/finance/payroll/review/' + encodeURIComponent(payment.request_id);
    const payroll = {bankId:row.id, bankReference:row.reference, amount, date:row.date};
    if (payment.period !== row.date.slice(0, 7) || payment.amount !== payment.total ||
        !items.length || items.some(item => !item.program?.trim() || item.deduction !== 0) ||
        items.reduce((sum, item) => sum + item.net, 0) !== payment.total || projects.size !== 1) {
      return [{...payroll, needsReview:true}];
    }
    return [{...payroll, kind:'payroll', source:'JV-GAJI-' + payment.id,
      stage:'Pembayaran gaji terverifikasi', project:[...projects][0],
      url:requestUrl, advance:'Payroll ' + payment.period, debit:salaryExpense, credit:bankAccount,
      reports:proof.map(id => ({number:'Bukti transfer', url:'/finance/payroll/api/' +
        encodeURIComponent(payment.request_id) + '/files/' + encodeURIComponent(id)}))}];
  });
}

export function bankFeeEntries(uniqueRows) {
  return [...uniqueRows.values()].flatMap(row => {
    const description = ref(row.description).replace(/\s+/g, ' ').replace(/ \d{5}$/, '');
    if (row.dateIssue || !row.date || row.credit !== 0 || row.debit <= 0 ||
        !bankFeeDescriptions.has(description)) return [];
    return [{kind:'bank-fee', source:'JV-BANK-ADM-' + bankIdentity(row.id),
      stage:'Biaya administrasi Mandiri', date:row.date, project:row.project,
      bankId:row.id, bankReference:row.reference, debit:bankFeeExpense, credit:bankAccount, amount:row.debit}];
  });
}

export function pjumRecognition(project, request, approvalDate, advancePosting) {
  const reports = request.reports.filter(report => report.approved);
  if (!programProjects.has(project.id) || !advancePosting || !approvalDate || advancePosting.date > approvalDate || reports.length !== 1 ||
      !reports[0].id || !reports[0].url || !Number.isSafeInteger(request.approved) || request.approved <= 0 ||
      reports[0].amount !== request.approved || advancePosting.amount !== request.amount) return [];

  const report = reports[0];
  const common = {kind:'pjum', requestId:request.id, project:project.id, reports,
    date:approvalDate, debit:programExpense, advance:request.number, url:request.url};
  const applied = Math.min(request.amount, request.approved);
  const lines = [{...common, source:'JV-PJUM-' + report.id, stage:'Realisasi PJUM', credit:advanceAccount, amount:applied}];
  if (request.approved > applied) lines.push({...common, source:'JV-PJUM-' + report.id + '-SELISIH',
    stage:'Selisih lebih PJUM', credit:reimbursementPayable, amount:request.approved - applied});
  return lines;
}

export function pjumBankEntries(project, request, uniqueRows, recognition) {
  if (!recognition.length || recognition.reduce((sum, line) => sum + line.amount, 0) !== request.approved ||
      request.refund > Math.max(0, request.amount - request.approved) ||
      request.reimbursement > Math.max(0, request.approved - request.amount)) return [];
  return (request.settlements ?? []).flatMap(settlement => {
    const refund = settlement.kind === 'refund';
    const report = recognition[0].reports[0];
    const reference = ref(settlement.reference);
    if (settlement.reportId !== report.id || !reference || reference === '-' ||
        !settlement.date || settlement.date < recognition[0].date) return [];
    const rows = [...uniqueRows.values()].filter(row => !row.dateIssue && row.date === settlement.date &&
      financeProject(row.project) === project.id && ref(row.reference) === reference &&
      (refund ? row.credit === settlement.amount && row.debit === 0 : row.debit === settlement.amount && row.credit === 0));
    if (rows.length !== 1) return [];
    const row = rows[0];
    return [{kind:'pjum-settlement', source:'JV-PJUM-BANK-' + bankIdentity(row.id),
      stage:refund ? 'Setoran kembali terverifikasi' : 'Penggantian biaya terverifikasi',
      date:row.date, project:project.id, bankId:row.id, bankReference:row.reference,
      requestId:request.id, reports:[report], advance:request.number, url:request.url,
      debit:refund ? bankAccount : reimbursementPayable, credit:refund ? advanceAccount : bankAccount,
      amount:settlement.amount}];
  });
}
