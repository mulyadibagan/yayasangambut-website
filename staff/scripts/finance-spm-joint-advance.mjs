import {readFile, writeFile, copyFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const documentNumber = '05/YG_SPMCLS/11/2026';
const amount = 86160000;
const allocations = [['1.1.3', 77160000], ['2.1.1', 9000000]];
const normalize = value => String(value ?? '').replace(/\s+/g, '').toUpperCase();
const isJointAdvance = record => record.type === 'UM' &&
  normalize(record.documentNumber ?? record.umNumber) === documentNumber &&
  Number(record.advanceAmount ?? record.amount) === amount;

export function verifiedSpmAdvance(records, mutations) {
  const requests = records.filter(isJointAdvance);
  const debits = mutations.filter(row => /^CK 699035\b/.test(row.description) &&
    Number(row.debit) === amount && String(row.postedAt).startsWith('2026-11-16'));
  if (requests.length !== 1 || debits.length !== 1) return null;
  return {...requests[0], year: 2026, bankDate: debits[0].postedAt, bankStatus: 'Cocok', status: 'Dicairkan'};
}

export function spmSecondInstallment(rows) {
  const matches = rows.filter(row => normalize(row.project).replace(/-/g, '') === 'SPMCLS' &&
    row.date === '2026-11-13' && row.credit === 13796400000 &&
    /\b(?:pencairan\s+kedua|termin\s*(?:2|kedua))\b/i.test(row.description) &&
    /\b11\/YG-GEC\/26\b/i.test(row.description));
  return matches.length === 1 ? matches[0] : null;
}

async function applySecondInstallment(app, rows) {
  const receipt = spmSecondInstallment(rows);
  if (!receipt) throw Error('SPM-CLS second installment requires one matching bank credit.');
  const budgetPath = resolve(app, 'spm-cls-budget.ts');
  const viewPath = resolve(app, 'spm-cls-activity-review.tsx');
  const [budget, view] = await Promise.all([readFile(budgetPath, 'utf8'), readFile(viewPath, 'utf8')]);
  const milestone = /^([^\n]*Termin kedua · 40%[^\n]*)$/m;
  const previous = budget.match(milestone)?.[1];
  const alert = /<p className="spm-reporting-alert"><b>Perlu konfirmasi ke GEC:<\/b>[^<]*<\/p>/;
  const date = new Intl.DateTimeFormat('id-ID', {day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'}).format(new Date(receipt.date));
  if (!previous?.includes('status: "Perlu disiapkan"') || !alert.test(view)) throw Error('SPM-CLS donor schedule source changed.');
  const updated = previous.replace('status: "Perlu disiapkan"', 'status: "Selesai"')
    .replace(/note: "[^"]*"/, `note: "Diterima ${date} · Invoice 11/YG-GEC/26 · cocok dengan mutasi bank"`);
  await Promise.all([
    writeFile(budgetPath, budget.replace(milestone, () => updated)),
    writeFile(viewPath, view.replace(alert, message => `{spmClsMilestones.some(item=>item.label.startsWith('Termin kedua')&&item.status!=='Selesai')&&${message}}`)),
  ]);
}

export async function applySpmJointAdvance(root) {
  const app = resolve(root, 'app');
  const source = name => pathToFileURL(resolve(app, name)).href;
  const {gmail2026Records} = await import(source('gmail-2026-records.ts') + '?spm-joint-budget');
  const history = JSON.parse(await readFile(resolve(app, 'finance-history.json'), 'utf8'));
  const debits = history.rows.filter(row => /^(?:YG)?SPMCLS(?:RIAU)?$/.test(normalize(row.project).replace(/[^A-Z0-9]/g, '')))
    .map(row => ({description: row.description, postedAt: row.date, debit: row.debit / 100}));
  const advance = verifiedSpmAdvance(gmail2026Records, debits);
  if (!advance) throw Error('SPM-CLS joint advance requires one matching request and one bank debit.');

  const path = resolve(app, 'spm-cls-budget-review.ts');
  const content = await readFile(path, 'utf8');
  const anchor = 'const scoped=records.filter(isSpmClsRecord)';
  if (content.split(anchor).length !== 2) throw Error('SPM-CLS budget source changed.');
  // Only the project report receives two allocations. Preserve the original ID
  // in both rows so document links and related PJUM resolve to the source UM.
  const sourceData = Object.fromEntries(['id', 'type', 'project', 'title', 'year',
    'documentNumber', 'documentUrl', 'driveUrl', 'archiveFolderUrl', 'sourceEmailId', 'bankDate',
    'bankStatus', 'status', 'submittedAt'].filter(key => advance[key] != null).map(key => [key, advance[key]]));
  const helper = `
const spmJointAdvance = ${JSON.stringify(sourceData)};
const spmJointAllocations = ${JSON.stringify(allocations)} as const;
function withSpmJointAdvance(records:SpmBudgetRecord[], include2026:boolean):SpmBudgetRecord[] {
 if(!include2026)return records;
 const keep=records.filter(record=>record.type!=='UM'||(record.id!==spmJointAdvance.id&&
   !(String((record as SpmBudgetRecord & {documentNumber?:string}).documentNumber||'').replace(/\\s+/g,'').toUpperCase()===${JSON.stringify(documentNumber)}&&Number(record.advanceAmount??record.amount)===${amount})));
 return [...keep,...spmJointAllocations.map(([code,amount])=>({...spmJointAdvance,code,amount,advanceAmount:amount}))];
}
`;
  const signature = 'export function spmClsBudgetRows(records:SpmBudgetRecord[],managementActual=0)';
  const call = 'spmClsBudgetRows(records,managementActual)';
  if ([signature, call].some(value => content.split(value).length !== 2)) throw Error('SPM-CLS budget function changed.');
  await writeFile(path, content.replace(signature, helper + signature.replace('managementActual=0', 'managementActual=0,include2026=false'))
    .replace(anchor, 'const scoped=withSpmJointAdvance(records,include2026).filter(isSpmClsRecord)')
    .replace(call, 'spmClsBudgetRows(records,managementActual,year===2026)'));
  await applySecondInstallment(app, history.rows);
}
