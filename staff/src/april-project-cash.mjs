import {aprilCash, aprilFunding} from '../finance-ui/april-cash-policy.js';
import {historyKey} from './finance-bank-import.mjs';
import {loadBudget} from './project-budget.mjs';
import {loadAprilClaim} from './april-activity-claims.mjs';
import {aprilCashAccess, financeDashboardAccess} from './finance-access.mjs';
import {fail} from './core.mjs';

const currency = new Intl.NumberFormat('id-ID', {style:'currency', currency:'IDR', maximumFractionDigits:0});
const percent = new Intl.NumberFormat('id-ID', {style:'percent', maximumFractionDigits:1});
const money = value => currency.format(value);
const labels = {services:'Dana jasa', activities:'Dana kegiatan', pending:'Belum diklasifikasikan'};
const safeDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : 'Perlu verifikasi';

export function aprilCashView(history) {
  const groups = Object.fromEntries(Object.keys(labels).map(key=>[key,{incoming:0,outgoing:0}]));
  const rows = aprilCash(history.rows).rows.map(row=>{
    const funding = aprilFunding(row);
    groups[funding].incoming += row.credit;
    groups[funding].outgoing += row.debit;
    return {date:row.dateIssue?'Perlu verifikasi':safeDate(row.date), funding, credit:row.credit, debit:row.debit};
  }).reverse();
  return {groups, rows};
}

export async function aprilProjectCashRoute(req, env, user) {
  if (!aprilCashAccess(user)) fail(403,'Kas Proyek APRIL Dayun hanya tersedia untuk tim yang ditunjuk.');
  if (req.method !== 'GET') fail(405,'Metode tidak didukung.');
  const [register,budget] = await Promise.all([
    env.DB.prepare('SELECT setting_value FROM finance_settings WHERE setting_key=?').bind(historyKey).first(),
    loadBudget(env)
  ]);
  if (!register) fail(503,'Register kas proyek belum tersedia.');
  const {groups,rows} = aprilCashView(JSON.parse(register.setting_value));
  const claim = await loadAprilClaim(env,budget);
  const claimed = claim?.items.reduce((sum,row)=>sum+row.amount,0)??0;
  const codes = new Set(claim?.items.map(row=>row.code));
  const claimBudget = budget?.activities.filter(row=>!row.management&&codes.has(row.code))
    .reduce((sum,row)=>sum+row.periodBudget,0)??0;
  return new Response(`<!doctype html><html lang="id"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Kas Proyek APRIL Dayun · YG Finance</title><link rel="stylesheet" href="/advances.css">
    <link rel="stylesheet" href="/april-project-cash.css"></head><body class="april-project-cash">
    <header><a class="brand" href="/">Yayasan Gambut</a><nav><a href="/">Portal staf</a>
    ${financeDashboardAccess(user)?'<a href="/finance">YG Finance</a>':''}</nav></header>
    <main><h1>Kas Proyek APRIL Dayun</h1>
     <section class="cash-section" aria-labelledby="cash-title"><h2 id="cash-title">Saldo per sumber dana</h2>
      <div class="cash-cards">${Object.entries(groups).filter(([key])=>key!=='pending'||rows.some(row=>row.funding===key))
       .map(([key,group])=>`<article class="panel"><h3>${labels[key]}</h3>
        <p class="cash-balance">${money((group.incoming-group.outgoing)/100)}</p>
        <dl><div><dt>Masuk</dt><dd>${money(group.incoming/100)}</dd></div>
        <div><dt>Keluar</dt><dd>${money(group.outgoing/100)}</dd></div></dl>
       </article>`).join('')}</div>
     </section>
     ${budget?`<section class="cash-section" aria-labelledby="claim-title"><h2 id="claim-title">Serapan klaim kegiatan</h2>
       <p>${safeDate(budget.periodStart)} – ${safeDate(budget.periodEnd)}</p>
       ${claim?`<div class="cash-cards">
        ${[['Seluruh pagu termin',budget.periodTotal],['Pagu kegiatan yang diklaim',claimBudget]].map(([label,value])=>
         `<article class="panel"><h3>${label}</h3><p class="cash-balance">${value>0?percent.format(claimed/value):'—'}</p>
         <p>${money(claimed)} dari ${money(value)}</p></article>`).join('')}</div>`:'<p>Belum ada klaim pada termin ini.</p>'}
     </section>`:''}
     <section class="panel cash-section" aria-labelledby="transaction-title"><h2 id="transaction-title">Mutasi kas proyek</h2>
      <div class="scroll"><table><thead><tr><th scope="col">Tanggal</th><th scope="col">Sumber dana</th>
       <th scope="col" class="cash-amount">Masuk</th><th scope="col" class="cash-amount">Keluar</th></tr></thead>
       <tbody>${rows.map(row=>`<tr><td>${row.date}</td><td>${labels[row.funding]}</td>
        <td class="cash-amount">${row.credit?money(row.credit/100):'—'}</td>
        <td class="cash-amount">${row.debit?money(row.debit/100):'—'}</td></tr>`).join('')||'<tr><td colspan="4">Belum ada mutasi proyek.</td></tr>'}
       </tbody></table></div>
     </section>
    </main></body></html>`,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store'}});
}
