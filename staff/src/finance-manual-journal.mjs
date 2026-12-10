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

export function manualJournalForm(projects, escape) {
  const options = values => values.map(value => '<option>' + escape(value) + '</option>').join('');
  return `<details><summary>Input jurnal manual</summary>
<form class="filter" method="post" action="/finance/journal/manual">
  <label>Tanggal transaksi<input required type="date" name="date"></label>
  <label>Proyek atau pos<select required name="project"><option value="">Pilih proyek atau pos</option>${options(projects)}</select></label>
  <label>Uraian<input required name="description" maxlength="220"></label>
  <label>Referensi unik<input required name="reference" maxlength="100"></label>
  <label>Akun debit<select required name="debit"><option value="">Pilih akun debit</option>${options(accounts)}</select></label>
  <label>Akun kredit<select required name="credit"><option value="">Pilih akun kredit</option>${options(accounts)}</select></label>
  <label>Jumlah debit dan kredit (Rp)<input required name="amount" type="number" min="1" max="9999999999999" step="1"></label>
  ${evidence.map(([key, label]) => `<label>Tautan ${label}<input type="url" name="${key}" maxlength="1500"></label>`).join('')}
  <button type="submit">Bukukan jurnal manual</button>
</form></details>`;
}

export async function readManualJournals(env) {
  const {results = []} = await env.DB.prepare(
    "SELECT setting_value FROM finance_settings WHERE setting_key GLOB 'journal_manual:*'"
  ).all();
  return results.map(({setting_value}) => JSON.parse(setting_value));
}

export async function postManualJournal(req, env, email) {
  const error = (message, status) => new Response(message, {status, headers});
  if (req.method !== 'POST') return error('Metode tidak didukung.', 405);
  if (!email || req.headers.get('Origin') !== new URL(req.url).origin) return error('Akses ditolak.', 403);

  const form = await req.formData().catch(() => null);
  if (!form) return error('Formulir jurnal tidak valid.', 400);
  const field = name => String(form.get(name) ?? '').trim();
  const date = field('date');
  const parsed = new Date(date + 'T00:00:00Z');
  const project = field('project');
  const stage = field('description');
  const reference = field('reference');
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

  const key = prefix + reference.normalize('NFKC').toUpperCase();
  const entry = {date, project, stage, reference, debit, credit, amount: Number(rupiah) * 100, reports};
  const source = 'JV-M-' + crypto.randomUUID();
  const insert = await env.DB.prepare(
    'INSERT INTO finance_settings (setting_key, setting_value) VALUES (?, ?) ON CONFLICT(setting_key) DO NOTHING'
  ).bind(key, JSON.stringify({...entry, source, posted: true, postedAt: new Date().toISOString(), postedBy: email})).run();
  if (!insert.meta.changes) {
    const saved = await env.DB.prepare('SELECT setting_value FROM finance_settings WHERE setting_key=?').bind(key).first();
    const old = JSON.parse(saved.setting_value);
    if (Object.keys(entry).some(name => JSON.stringify(entry[name]) !== JSON.stringify(old[name]))) {
      return error('Referensi sudah dipakai di jurnal lain. Periksa jurnal yang sudah dibukukan.', 409);
    }
    return redirect(old.source);
  }
  return redirect(source);
}

function redirect(source) {
  return new Response(null, {status: 303, headers: {
    ...headers, Location: '/finance/journal?view=jurnal&status=posted#' + encodeURIComponent(source),
  }});
}
