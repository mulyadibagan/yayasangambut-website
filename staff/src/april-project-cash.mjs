import {reconcileApril} from './april-reconciliation.mjs';
import {officialAdvanceNumber,lastOriginalAdvanceSequence} from './finance-integration.mjs';
import {aprilCash, aprilFunding} from '../finance-ui/april-cash-policy.js';
import {historyKey} from './finance-bank-import.mjs';
import {loadBudget} from './project-budget.mjs';
import {loadAprilClaim} from './april-activity-claims.mjs';
import {aprilCashAccess} from './finance-access.mjs';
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
  const history=JSON.parse(register.setting_value);
  const claim = await loadAprilClaim(env,budget);
  const claimed = claim?.items.reduce((sum,row)=>sum+row.amount,0)??0;
  const [requests,kpb,postings]=await env.DB.batch([
    env.DB.prepare(`SELECT id,seq,created_at,status,total,actual,payload FROM yg_advance_requests
      WHERE json_extract(payload,'$.project_id')='APRIL' ORDER BY seq`),
    env.DB.prepare(`SELECT claim_number,allocation,title,status,amount,expense_reference,applicant_email,payment_reference
      FROM yg_expense_claims WHERE upper(allocation||' '||title) LIKE '%APRIL%' OR upper(allocation||' '||title) LIKE '%APRDYN%'`),
    env.DB.prepare(`SELECT json_extract(setting_value,'$.bankId') AS bankId,json_extract(setting_value,'$.amount') AS amount
      FROM finance_settings WHERE setting_key GLOB 'journal_bank_posting:*'
      AND json_extract(setting_value,'$.posted')=1 AND json_extract(setting_value,'$.debit')='1102 · Bank'
      AND json_extract(setting_value,'$.credit')='117 · Uang muka kegiatan'`)
  ]);
  const advances=requests.results.map((r,i)=>{
    const p=JSON.parse(r.payload);
    const number=officialAdvanceNumber(r,p,r.seq<=lastOriginalAdvanceSequence?i+1:undefined);
    return {number: number||'UM '+r.seq,status:r.status,total:r.total,actual:r.actual,
      service:/jasa tim|APRIL-JASA-UM/i.test(p.activity+' '+(p.items||[]).map(x=>x.activity_code).join(' '))};
  });
  const claims=kpb.results.filter(c=>/\b(?:APRIL[\s_-]*(?:group|dayun)|APRDYN|YG-APRDYN|dayun[\s_-]*APRIL)\b/i.test(c.allocation+' '+c.title)||/^APRIL$/i.test(c.allocation.trim()));
  const refunds=new Map(postings.results.filter(p=>p.bankId).map(p=>[p.bankId,p.amount]));
  const {groups,rows,um,reported,due,paid,estimate,projected,warnings}=reconcileApril(history,advances,claims,refunds,claimed);
  if(new URL(req.url).searchParams.get('view')==='summary'){
    return Response.json({reported,due,paid,estimate,projected,warnings,
      refunds:rows.filter(r=>r.kind==='refund'&&r.id).map(r=>[r.id,r.credit])},
      {headers:{'Cache-Control':'private, no-store'}});
  }
  const status={disbursed:'Belum dilaporkan',pjum_draft:'Draf',pjum_submitted:'Pemeriksaan',pjum_checked:'Persetujuan',pjum_returned:'Revisi',settlement:'Penyelesaian',closed:'Selesai',submitted:'Pemeriksaan',reviewed:'Persetujuan',approved:'Menunggu pembayaran',paid:'Dibayar',returned:'Revisi',withdrawn:'Ditarik'};
  const kind={refund:'Pengembalian UM',donor:'Pencairan donor',other:'Masuk lainnya · cek sumber',out:'Pengeluaran'};
  const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const codes = new Set(claim?.items.map(row=>row.code));
  const claimBudget = budget?.activities.filter(row=>!row.management&&codes.has(row.code))
    .reduce((sum,row)=>sum+row.periodBudget,0)??0;
  return new Response(`<!doctype html><html lang="id"><head><meta charset="utf-8">
    <meta http-equiv="refresh" content="120"><meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Kas Proyek APRIL Dayun · YG Finance</title><link rel="stylesheet" href="/advances.css">
    <link rel="stylesheet" href="/april-project-cash.css"></head><body class="april-project-cash">
    <header><a class="brand" href="/">Yayasan Gambut</a><nav><a href="/">Portal staf</a>
    <a href="/finance">Keuangan YG</a></nav></header>
    <main><h1>Kas Proyek APRIL Dayun</h1>
     <section class="cash-section" aria-labelledby="cash-title"><h2 id="cash-title">Saldo per sumber dana</h2>
      <div class="cash-cards">${Object.entries(groups).filter(([key])=>key!=='pending'||rows.some(row=>row.funding===key))
       .map(([key,group])=>`<article class="panel"><h3>${labels[key]}</h3>
        <p class="cash-balance">${money(group.balance)}</p>
        <dl><div><dt>Pencairan donor</dt><dd>${money(group.donor)}</dd></div>
        <div><dt>Pengembalian UM</dt><dd>${money(group.refund)}</dd></div>
        ${group.other?'<div><dt>Masuk lainnya</dt><dd>'+money(group.other)+'</dd></div>':''}
        <div><dt>Keluar</dt><dd>${money(group.out)}</dd></div></dl>
       </article>`).join('')}</div>
       <p>Saldo kas proyek <strong>${money(Object.values(groups).reduce((n,g)=>n+g.balance,0))}</strong> · Hanya mutasi bank yang mengubah saldo.</p>
     </section>
     <section class="cash-section"><h2>Dana kegiatan dan proyeksi pembayaran</h2>
       <div class="cash-cards">
       <article class="panel"><h3>PJUM kegiatan dilaporkan</h3><p class="cash-balance">${money(reported)}</p><p>Termasuk yang masih diperiksa. Sudah dibiayai dari UM.</p></article>
       <article class="panel"><h3>KPB belum dibayar</h3><p class="cash-balance">${money(due)}</p><p>KPB dibayar ${money(paid)}</p></article>
       <article class="panel"><h3>${estimate?'Simulasi jika rekap diklaim':'Proyeksi setelah KPB'}</h3><p class="cash-balance" ${projected<0?'style="color:#a32821"':''}>${projected===null?'Perlu verifikasi':projected<0?'Kurang '+money(-projected):money(projected)}</p>
       <p>${estimate?'Rekap '+money(claimed)+' belum tercatat sebagai KPB.':'Saldo kegiatan dikurangi KPB aktif yang belum dibayar.'} Dana jasa terpisah.</p></article>
       </div>${warnings.map(x=>'<p role="alert">'+x+'</p>').join('')}
     </section>
     <section class="panel cash-section"><h2>UM dan pertanggungjawaban</h2>
       <div class="scroll"><table><thead><tr><th>UM</th><th>Dana</th><th>Dicairkan</th><th>Realisasi PJUM</th><th>Status PJUM</th></tr></thead>
       <tbody>${um.map(a=>`<tr><td>${escape(a.number)}</td><td>${a.service?'Jasa':'Kegiatan'}</td><td>${money(a.total)}</td><td>${a.actual==null||a.status==='disbursed'?'—':money(a.actual)}</td><td>${status[a.status]}</td></tr>`).join('')}</tbody></table></div>
       <h3>Register KPB kegiatan</h3>
       ${claims.map(c=>`<p>KPB ${Number(c.claim_number)||'arsip'} · ${money(c.amount)} · ${status[c.status]||'Periksa status'}</p>`).join('')||'<p>Belum ada KPB APRIL Dayun.</p>'}
       <p>Rekap klaim dan register KPB tidak dijumlahkan. Draf PJUM dan revisi belum masuk realisasi yang dilaporkan.</p>
     </section>
     ${budget?`<section class="cash-section" aria-labelledby="claim-title"><h2 id="claim-title">Serapan klaim kegiatan</h2>
       <p>${safeDate(budget.periodStart)} – ${safeDate(budget.periodEnd)}</p>
       ${claim?`<div class="cash-cards">
        ${[['Pencairan donor kegiatan (kumulatif)',groups.activities.donor],['Seluruh pagu termin',budget.periodTotal],['Pagu kegiatan yang diklaim',claimBudget]].map(([label,value])=>
         `<article class="panel"><h3>${label}</h3><p class="cash-balance">${value>0?percent.format(claimed/value):'—'}</p>
         <p>${money(claimed)} dari ${money(value)}</p></article>`).join('')}</div>`:'<p>Belum ada klaim pada termin ini.</p>'}
     </section>`:''}
     <section class="panel cash-section" aria-labelledby="transaction-title"><h2 id="transaction-title">Mutasi kas proyek</h2>
      <div class="scroll"><table><thead><tr><th scope="col">Tanggal</th><th scope="col">Sumber dana</th>
       <th scope="col" class="cash-amount">Masuk</th><th scope="col" class="cash-amount">Keluar</th></tr></thead>
       <tbody>${rows.map(row=>`<tr><td>${row.dateIssue?'Perlu verifikasi':safeDate(row.date)}</td><td>${labels[row.funding]} · ${kind[row.kind]}</td>
        <td class="cash-amount">${row.credit?money(row.credit/100):'—'}</td>
        <td class="cash-amount">${row.debit?money(row.debit/100):'—'}</td></tr>`).join('')||'<tr><td colspan="4">Belum ada mutasi proyek.</td></tr>'}
       </tbody></table></div>
     </section>
    </main></body></html>`,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store'}});
}
