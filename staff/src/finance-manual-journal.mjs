import {financeDashboardAccess, financeOwner} from './finance-access.mjs';
import {readIntegratedFinance} from './finance-integration.mjs';

const prefix = 'journal_manual:';
const accounts = [
  '1102 · Bank',
  '1141 · Beban dibayar di muka',
  '117 · Uang muka kegiatan',
  '2121 · Beban yang masih harus dibayar',
  '2131 · Pendapatan diterima di muka',
  '511 · Beban gaji',
  '5201 · Beban kegiatan program',
  '6101 · Biaya administrasi bank',
  'Deposit pajak',
  'Utang PPh 21',
  'Utang penggantian biaya',
];
const evidence = [['payment', 'Bukti pembayaran'], ['return', 'SPT'], ['receipt', 'BPE']];
const headers = {'Cache-Control': 'private, no-store'};

const journalKey = reference => prefix + reference.normalize('NFKC').toUpperCase();
const journalLabels = {
  pending: 'Menunggu pemeriksaan Riena',
  reviewed: 'Menunggu persetujuan Mulyadi',
  returned: 'Perlu revisi',
};
const journalUrl = '/finance/journal?view=jurnal';

function manualJournalForm(projects, escape, entry) {
  const options = (values, current) => values.map(value =>
    '<option' + (value === current ? ' selected' : '') + '>' + escape(value) + '</option>').join('');
  const value = key => escape(entry?.[key] ?? '');
  const amount = entry ? entry.amount / 100 : '';
  return `<details><summary>${entry ? 'Perbaiki jurnal manual' : 'Siapkan jurnal manual'}</summary>
<form class="filter" method="post" action="/finance/journal/manual">
  ${entry ? `<input type="hidden" name="version" value="${value('version')}">` : ''}
  <label>Tanggal transaksi<input required type="date" name="date" value="${value('date')}"></label>
  <label>Proyek atau pos<select required name="project"><option value="">Pilih proyek atau pos</option>${options(projects, entry?.project)}</select></label>
  <label>Uraian<input required name="description" maxlength="220" value="${value('stage')}"></label>
  <label>Referensi unik<input required name="reference" maxlength="100" value="${value('reference')}"${entry ? ' readonly' : ''}></label>
  <label>Akun debit<select required name="debit"><option value="">Pilih akun debit</option>${options(accounts, entry?.debit)}</select></label>
  <label>Akun kredit<select required name="credit"><option value="">Pilih akun kredit</option>${options(accounts, entry?.credit)}</select></label>
  <label>Jumlah debit dan kredit (Rp)<input required name="amount" type="number" min="1" max="9999999999999" step="1" value="${amount}"></label>
  ${evidence.map(([key, label]) => `<label>Tautan ${label}<input type="url" name="${key}" maxlength="1500" value="${escape(entry?.reports?.find(report => report.number === label)?.url ?? '')}"></label>`).join('')}
  <button type="submit">Ajukan pemeriksaan</button>
</form></details>`;
}

export function manualJournalPanel(projects, records, user, escape, money, sourceLink) {
  const owner = financeOwner(user);
  const actionForm = (entry, action, label, reason = false) => `<form class="filter journal-action" method="post" action="/finance/journal/manual">
    <input type="hidden" name="action" value="${action}">
    <input type="hidden" name="reference" value="${escape(entry.reference)}">
    <input type="hidden" name="version" value="${entry.version}">
    ${reason ? '<label>Catatan revisi<input required name="reason" maxlength="500"></label>' : ''}
    <button type="submit">${label}</button></form>`;
  return `<section id="jurnal-manual"><h2>Jurnal manual</h2>
    ${manualJournalForm(projects, escape)}
    ${records.filter(entry => !entry.posted).map(entry => {
      const mayReview = !owner && entry.status === 'pending';
      const mayApprove = owner && entry.status === 'reviewed';
      const lastEvent = entry.history.at(-1);
      return `<details id="${escape(entry.source)}"><summary>${escape(entry.reference)} · ${money(entry.amount)} · ${journalLabels[entry.status]}</summary>
        <p>${escape(entry.date)} · ${escape(entry.project)} · ${escape(entry.stage)}</p>
        <p>Debit · ${escape(entry.debit)}</p><p>Kredit · ${escape(entry.credit)}</p>
        ${entry.reports?.length ? '<p>Bukti · ' + entry.reports.map(report => sourceLink(report.number, report.url)).join(' · ') + '</p>' : ''}
        ${entry.status === 'returned' ? '<p>Catatan revisi · ' + escape(lastEvent.reason) + '</p>' : ''}
        ${mayReview ? actionForm(entry, 'review', 'Tandai sudah diperiksa') : ''}
        ${mayApprove ? actionForm(entry, 'approve', 'Setujui dan bukukan') : ''}
        ${mayReview || mayApprove ? actionForm(entry, 'return', 'Kembalikan untuk revisi', true) : ''}
        ${entry.status === 'returned' ? manualJournalForm(projects, escape, entry) : ''}
        <details><summary>Riwayat tindakan</summary><ul>${entry.history.map(event =>
          `<li>${escape(event.at)} · ${escape(event.by)} · ${escape(journalLabels[event.status] ?? 'Dibukukan')}${event.reason ? ' · ' + escape(event.reason) : ''}</li>`
        ).join('')}</ul></details>
      </details>`;
    }).join('')}
  </section>`;
}

export async function readManualJournals(env, {includePending = false} = {}) {
  const {results = []} = await env.DB.prepare(
    "SELECT setting_value FROM finance_settings WHERE setting_key GLOB 'journal_manual:*'"
  ).all();
  return results.map(({setting_value}) => JSON.parse(setting_value))
    .filter(entry => includePending || entry.posted);
}

const error = (message, status) => new Response(message, {status, headers});
const conflict = () => error('Status atau versi jurnal berubah. Muat ulang sebelum melanjutkan.', 409);

async function updateJournal(env, key, raw, entry) {
  const result = await env.DB.prepare(
    'UPDATE finance_settings SET setting_value=? WHERE setting_key=? AND setting_value=?'
  ).bind(JSON.stringify(entry), key, raw).run();
  return result.meta.changes ? redirect(entry) : conflict();
}

export async function postManualJournal(req, env, user) {
  if (req.method !== 'POST') return error('Metode tidak didukung.', 405);
  if (!financeDashboardAccess(user) || req.headers.get('Origin') !== new URL(req.url).origin) return error('Akses ditolak.', 403);

  const form = await req.formData().catch(() => null);
  if (!form) return error('Formulir jurnal tidak valid.', 400);
  const field = name => String(form.get(name) ?? '').trim();
  const reference = field('reference');
  if (!reference || reference.length > 100) return error('Referensi jurnal tidak valid.', 400);

  const key = journalKey(reference);
  const saved = await env.DB.prepare('SELECT setting_value FROM finance_settings WHERE setting_key=?').bind(key).first();
  const raw = saved?.setting_value;
  const old = raw ? JSON.parse(raw) : null;
  const action = field('action') || 'submit';
  const version = field('version');
  const event = {at: new Date().toISOString(), by: user.email};

  if (action !== 'submit') {
    const owner = financeOwner(user);
    if (!['review', 'approve', 'return'].includes(action)) return error('Tindakan tidak valid.', 400);
    if ((action === 'review' && owner) || (action === 'approve' && !owner)) return error('Akses ditolak.', 403);
    if (!old || String(old.version) !== version || old.status !== (owner ? 'reviewed' : 'pending')) return conflict();
    const status = {review: 'reviewed', approve: 'posted', return: 'returned'}[action];
    const reason = field('reason');
    if (action === 'return' && (!reason || reason.length > 500)) return error('Isi catatan revisi.', 400);

    return updateJournal(env, key, raw, {...old, version: old.version + 1, status,
      history: [...old.history, {...event, status, version: old.version, ...(action === 'return' ? {reason} : {})}],
      ...(action === 'approve' ? {posted: true, postedAt: event.at, postedBy: event.by} : {}),
    });
  }

  if (version && (old?.status !== 'returned' || String(old.version) !== version)) return conflict();
  if (!version && old && old.status !== 'pending') return conflict();
  const date = field('date');
  const parsed = new Date(date + 'T00:00:00Z');
  const project = field('project');
  const stage = field('description');
  const debit = field('debit');
  const credit = field('credit');
  const rupiah = field('amount');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsed.getTime()) ||
      parsed.toISOString().slice(0, 10) !== date || !stage || stage.length > 220 ||
      !reference || reference.length > 100 || !/^[1-9]\d{0,12}$/.test(rupiah) ||
      !accounts.includes(debit) || !accounts.includes(credit) || debit === credit) {
    return error('Lengkapi tanggal, uraian, referensi dan jumlah, serta pilih akun debit dan kredit yang berbeda.', 400);
  }
  const reports = [];
  for (const [key, label] of evidence) {
    const value = field(key);
    if (!value) continue;
    const url = URL.parse(value);
    if (value.length > 1500 || url?.protocol !== 'https:' || url.username || url.password) {
      return error('Tautan bukti harus berupa URL HTTPS yang valid.', 400);
    }
    reports.push({number: label, url: url.href});
  }
  const data = await readIntegratedFinance(env);
  if (!data.projects.some(item => item.id === project)) return error('Proyek atau pos tidak ditemukan.', 400);

  const entry = {date, project, stage, reference, debit, credit, amount: Number(rupiah) * 100, reports};
  if (old && !version) {
    return Object.keys(entry).every(name => JSON.stringify(entry[name]) === JSON.stringify(old[name]))
      ? redirect(old) : conflict();
  }

  const status = 'pending';
  const nextVersion = (old?.version ?? 0) + 1;
  const record = {...entry, source: old?.source ?? 'JV-M-' + crypto.randomUUID(), status,
    version: nextVersion, posted: false,
    history: [...(old?.history ?? []), {...event, status, version: nextVersion, entry}]};
  if (old) return updateJournal(env, key, raw, record);

  const insert = await env.DB.prepare(
    'INSERT INTO finance_settings (setting_key, setting_value) VALUES (?, ?) ON CONFLICT(setting_key) DO NOTHING'
  ).bind(key, JSON.stringify(record)).run();
  return insert.meta.changes ? redirect(record) : conflict();
}

function redirect(entry) {
  return new Response(null, {status: 303, headers: {
    ...headers, Location: journalUrl + (entry.posted ? '&status=posted' : '') + '#' + encodeURIComponent(entry.source),
  }});
}
