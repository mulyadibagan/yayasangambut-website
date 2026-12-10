import {fail, now} from './core.mjs';
import {loadBudget} from './project-budget.mjs';

const statuses = ['reviewed', 'submitted', 'accepted'];
const statement = (env, sql, ...args) => env.DB.prepare(sql).bind(...args);

export async function loadAprilClaim(env, budget) {
  if (!budget) return null;
  const row = await statement(env, `SELECT version, payload FROM yg_april_activity_claims
    WHERE period_start=? AND period_end=? ORDER BY version DESC LIMIT 1`, budget.periodStart, budget.periodEnd).first();
  return row ? {...JSON.parse(row.payload), version:row.version} : null;
}

export async function saveAprilClaim(env, user, body) {
  const budget = await loadBudget(env);
  if (!budget || body?.budgetVersion !== budget.version) {
    fail(409, 'Anggaran termin telah berubah. Muat ulang untuk memeriksa kegiatan.');
  }
  const {version, status, items} = body;
  const period = typeof body.period === 'string' ? body.period.trim() : '';
  if (!Number.isSafeInteger(version) || version < 0 || !period || period.length > 100 || !statuses.includes(status)
      || !Array.isArray(items) || !items.length || items.length > 100) {
    fail(400, 'Lengkapi periode klaim, status, dan nominal kegiatan.');
  }
  let document;
  try {
    if (typeof body.document !== 'string' || body.document.length > 1000) throw Error();
    document = new URL(body.document);
    if (!['https://drive.google.com','https://docs.google.com'].includes(document.origin) || document.username || document.password) throw Error();
  } catch { fail(400, 'Gunakan tautan dokumen Google Drive.'); }

  const codes = new Set(budget.activities.filter(row => !row.management).map(row => row.code));
  const lines = items.map(line => {
    if (!codes.delete(line?.code) || !Number.isSafeInteger(line.amount) || line.amount <= 0 || line.amount > 10_000_000_000) {
      fail(400, 'Periksa kode kegiatan yang unik dan nominal rupiah bulat.');
    }
    return {code:line.code, amount:line.amount};
  });
  const data = {period, status, document:document.href, items:lines};
  const {periodStart, periodEnd} = budget;
  const result = await statement(env, `INSERT INTO yg_april_activity_claims
    (period_start, period_end, version, payload, updated_by, updated_at)
    SELECT ?, ?, ?, ?, ?, ?
    WHERE ?=(SELECT version FROM yg_project_budgets WHERE project_id='APRIL')
      AND ?=COALESCE((SELECT MAX(version) FROM yg_april_activity_claims WHERE period_start=? AND period_end=?),0)
    ON CONFLICT DO NOTHING`, periodStart, periodEnd, version+1, JSON.stringify(data), user.email, now(),
    budget.version, version, periodStart, periodEnd).run();
  if (!result.meta.changes) fail(409, 'Klaim atau anggaran telah berubah. Muat ulang sebelum menyimpan.');
  return {...data, version:version+1};
}
