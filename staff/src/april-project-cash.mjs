import {readAdvanceWorkbook} from './pjum-excel.mjs';
import {canonicalStaffName} from './payroll-identity.mjs';
import {payrollReport} from './payroll-data.mjs';
import {dayunFunds} from './fund-advance.mjs';
import {reconcileApril} from './april-reconciliation.mjs';
import {financeProject,officialAdvanceNumber,lastOriginalAdvanceSequence} from './finance-integration.mjs';
import {aprilCash, aprilFunding} from '../finance-ui/april-cash-policy.js';
import {projectRefunds,aprilPostedCash} from './pku-refunds.mjs';
import {statementKey,pkuEntries} from './pku-ledger.mjs';
import {historyKey} from './finance-bank-import.mjs';
import {loadBudget} from './project-budget.mjs';
import {loadAprilClaim} from './april-activity-claims.mjs';
import {jpikAccess} from './jpik-gci.mjs';
import {aprilCashAccess,financeDashboardAccess} from './finance-access.mjs';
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

// The main dashboard owns project selection. A restricted account must
// never load dashboard data, even briefly, while choosing a project.
export function projectCashMenu(req,user){
  if(!aprilCashAccess(user))fail(403,'Tidak ada akses kas proyek.');
  if(req.method!=='GET')fail(405,'Metode tidak didukung.');
  const headers={'Cache-Control':'private, no-store'};
  if(financeDashboardAccess(user))return new Response(null,{status:302,headers:{...headers,Location:'/finance/#kas-proyek'}});
  return new Response(`<!doctype html><html lang="id"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1"><title>Arus Kas Proyek · YG Finance</title>
  <link rel="stylesheet" href="/advances.css"><link rel="stylesheet" href="/april-project-cash.css?v=20261224d"></head>
  <body class="april-project-cash"><header><a class="brand" href="/">Yayasan Gambut</a>
  <nav><a href="/finance/advances">UM &amp; PJUM</a><a href="/">Portal staf</a></nav></header>
  <main><h1>Arus Kas Proyek</h1><section class="panel"><h2>Proyek Anda</h2>
  <div class="jump"><a href="/finance/projects/april/cash">APRIL Dayun</a>${jpikAccess(user)?'<a href="/finance/advances/jpik">JPIK GCI · Riau</a>':''}</div></section></main></body></html>`,
  {headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
}

export function dayunSalaryTrace(report,closing){
 if(!closing?.asOf||report?.sourceAsOf!==closing.asOf||report.bankBalance!==closing.bankClosing||!Number.isFinite(report.salaryReserve)||!Array.isArray(report.donations))return null;
 const ids=new Set(),lines=[];
 for(const d of report.donations){
  const parts=d.allocations.filter(a=>a.kind==='salary'&&a.cluster==='APRIL');
  if(!parts.length)continue;
  if(!d.id||ids.has(d.id)||!d.bankMatched||!d.date.startsWith(closing.asOf.slice(0,4))||d.date>closing.asOf)return null;
  ids.add(d.id);
  const amount=parts.reduce((sum,a)=>sum+a.amount,0);
  if(!Number.isFinite(amount)||amount<=0||amount>d.amount)return null;
  lines.push({date:d.date,amount});
 }
 return lines.length?{lines,total:lines.reduce((sum,r)=>sum+r.amount,0)}:null;
}
// Split only when both sides reconcile. Never repeat the full UM on each activity.
export function dayunDistribution(ums,report,saving){
 if(!saving||report.donationIssues?.length)return null;
 const selected=ums.filter(u=>u.service&&u.date==='2026-12-09'&&u.total===162680000);
 if(selected.length!==1)return null;
 const u=selected[0];
 if(!/^(?:UM\s*)?0?3(?:\D|$)/i.test(u.number)||u.status!=='closed'||u.actual!==u.total)return null;
 let items;
 try{items=JSON.parse(u.report).items}catch{return null}
 if(!Array.isArray(items)||items.length!==20)return null;
 const people=new Map(),seen=new Set();
 const key=name=>canonicalStaffName(name).toLowerCase();
 for(const item of items){
  const match=String(item.description).match(/\b(September|Oktober|November|Desember)\b/i);
  const name=canonicalStaffName(item.recipient||String(item.description).split(/\s+[-–—]\s+/)[1]);
  if(!match||!name||!Number.isSafeInteger(item.subtotal)||item.subtotal<=0)return null;
  const id=key(name),month=match[1].toLowerCase(),token=id+'|'+month;
  if(seen.has(token))return null;
  seen.add(token);
  const row=people.get(id)||{name,fees:[0,0],saved:[0,0]};
  row.fees[month==='desember'?1:0]+=item.subtotal;
  people.set(id,row);
 }
 const rows=[...people.values()];
 if(rows.length!==5||rows.reduce((n,r)=>n+r.fees[0]+r.fees[1],0)!==u.actual)return null;
 const receipts=['DON/2026/00002','DON/2026/00003'];
 for(const [i,no] of receipts.entries()){
  const date=['2026-12-09','2026-12-12'][i],expected=[81830000,40670000][i];
  const hits=report.donations.filter(d=>d.date===date&&d.amount===expected&&d.bankMatched);
  if(hits.length!==1||hits[0].date>report.sourceAsOf)return null;
  const d=hits[0],allocated=new Map();
  for(const a of d.allocations){
   if(a.kind!=='salary'||a.cluster!=='APRIL'||!Number.isSafeInteger(a.amount)||a.amount<=0)return null;
   const id=key(a.staff),r=people.get(id);
   if(!r)return null;
   r.saved[i]+=a.amount;
   allocated.set(id,r.saved[i]);
  }
  if(rows.reduce((n,r)=>n+r.saved[i],0)!==expected)return null;
  for(const staff of report.staff||[])for(const src of staff.sources||[]){
   if(src.id!=='donation:'+d.id)continue;
   const id=key(staff.name);
   if(src.receiptNo!==no||src.date!==date||src.cluster!=='APRIL'||!allocated.has(id)||!(src.amount>0))return null;
   allocated.set(id,allocated.get(id)-src.amount);
  }
  if([...allocated.values()].some(v=>v!==0)||rows.some(r=>r.saved[i]>r.fees[i]))return null;
 }
 return rows.map(r=>({name:r.name,fee:r.fees[0]+r.fees[1],first:r.saved[0],second:r.saved[1]}));
}
// Read only the numbered index in the paid claim. Never add receipt amounts to the register.
export function aprilReceiptIndex(bytes){
 const book=readAdvanceWorkbook(bytes,true);
 const sheet=book.sheets.find(s=>/name="Indeks Kuitansi"/i.test(s));
 if(!sheet)return [];
 const cells=book.readSheet(sheet);
 const receipts=[],totals=new Map();
 for(let i=2;i<=56;i++){
  const get=c=>cells.get(c+i);
  const no=Number(get('A')),code=String(get('B')),serial=Number(get('D')),description=String(get('E')||'').trim(),amount=Number(get('F')),page=Number(get('G')),end=Number(get('H'));
  if(no!==i-1||!description||!Number.isSafeInteger(amount)||amount<=0||!Number.isFinite(serial)||serial<45000||serial>48000||!Number.isInteger(page)||!Number.isInteger(end)||page<1||end<page)return [];
  const date=new Date((Math.floor(serial)-(book.date1904?24107:25569))*86400000).toISOString().slice(0,10);
  if(date<'2026-10-08'||date>'2026-11-09')return [];
  receipts.push({code,no,date,description,amount,page,end});
  totals.set(code,(totals.get(code)||0)+amount);
 }
 if(totals.size!==4||totals.get('1.1')!==9918000||totals.get('2.1')!==11300000||totals.get('2.2')!==3356000||totals.get('3.4')!==2760000)return [];
 const main=book.sheets.find(s=>/name="KPB"/i.test(s));
 if(!main)return [];
 const primary=book.readSheet(main),numbers=new Set();
 for(let row=15;row<=90;row++){
  const no=Number(primary.get('K'+row));
  if(!no)continue;
  if(!Number.isInteger(no)||no<1||no>55||numbers.has(no))return [];
  numbers.add(no);
  if(primary.get('A'+row)!==cells.get('D'+(no+1))||primary.get('B'+row)!==cells.get('E'+(no+1))||Number(primary.get('J'+row))!==receipts[no-1].amount)return [];
 }
 if(numbers.size!==55)return [];
 return receipts;
}
async function aprilDetails(env,expenses,claims,um,settled){
 const claim=claims.find(c=>Number(c.id)===3&&Number(c.claim_number)===2&&c.amount===27334000);
 if(settled&&claim){
  try{
   const key=JSON.parse(claim.attachments||'{}').workbook?.key;
   const file=key&&await env.MEDIA?.get(key);
   const line=expenses.find(l=>l.key==='kpb:3'&&l.realized===27334000);
   if(file&&line&&file.size<=5*1024*1024)line.receipts=aprilReceiptIndex(new Uint8Array(await file.arrayBuffer()));
  }catch{/* The report link stays available when the index cannot be verified. */}
 }
 for(const line of expenses){
  if(line.service||line.kind!=='UM'||!line.realized)continue;
  const a=um.find(r=>'um:'+r.id===line.key);
  try{
   const items=JSON.parse(a.report).items.filter(it=>a.allocations?.length===1||it.activity_code===line.code);
   if(!items.length||items.some(it=>!it.description||!Number.isSafeInteger(it.subtotal)||it.subtotal<=0||!it.receipt_no)||new Set(items.map(it=>String(it.receipt_no))).size!==items.length||items.reduce((n,it)=>n+it.subtotal,0)!==line.realized)continue;
   line.receipts=items.map(it=>({code:line.code,no:String(it.receipt_no),date:it.date,description:it.description,amount:it.subtotal}));
  }catch{/* A summary without supporting lines must not be split manually. */}
 }
}

export function dayunExpenseLines(a){
 const sent=['pjum_submitted','pjum_checked','settlement','closed'].includes(a.status);
 const base={key:'um:'+a.id,kind:'UM',number:a.number,activity:a.activity,service:a.service,date:a.date,ref:a.ref,status:a.status,
  cash:a.total,realized:sent?a.actual:null,due:0};
 const parts=a.allocations;
 if(a.service||!Array.isArray(parts)||!parts.length||new Set(parts.map(x=>x.code)).size!==parts.length||
  parts.some(x=>!x.code||!Number.isSafeInteger(x.amount)||x.amount<0)||parts.reduce((n,x)=>n+x.amount,0)!==a.total)return [base];
 if(parts.length===1)return [{...base,code:parts[0].code}];
 const values=new Map(parts.map(x=>[x.code,0]));
 if(sent){
  let items;
  try{items=JSON.parse(a.report)?.items}catch{return [base]}
  if(!Array.isArray(items))return [base];
  for(const item of items){
   if(!values.has(item.activity_code)||!Number.isSafeInteger(item.subtotal)||item.subtotal<0)return [base];
   values.set(item.activity_code,values.get(item.activity_code)+item.subtotal);
  }
  if([...values.values()].reduce((n,x)=>n+x,0)!==a.actual)return [base];
 }
 return parts.map(x=>({...base,code:x.code,activity:x.name||a.activity,cash:x.amount,realized:sent?values.get(x.code):null}));
}

export async function aprilProjectCashRoute(req, env, user) {
  if (!aprilCashAccess(user)) fail(403,'Kas Proyek APRIL Dayun hanya tersedia untuk tim yang ditunjuk.');
  if (req.method !== 'GET') fail(405,'Metode tidak didukung.');
  const [register,budget] = await Promise.all([
    env.DB.prepare('SELECT setting_value FROM finance_settings WHERE setting_key=?').bind(historyKey).first(),
    loadBudget(env)
  ]);
  if (!register) fail(503,'Register kas proyek belum tersedia.');
  const baseHistory=JSON.parse(register.setting_value);
  const claim = await loadAprilClaim(env,budget);
  const claimed = claim?.items.reduce((sum,row)=>sum+row.amount,0)??0;
  const [requests,kpb,postings,cheque]=await env.DB.batch([
    env.DB.prepare(`SELECT id,seq,created_at,paid_date,payment_reference,status,total,actual,payload,report,settlement_reference FROM yg_advance_requests
      WHERE json_extract(payload,'$.project_id')='APRIL' ORDER BY seq`),
    env.DB.prepare(`SELECT id,attachments,payment_date,claim_number,allocation,title,status,amount,expense_reference,applicant_email,payment_reference
      FROM yg_expense_claims WHERE upper(allocation||' '||title) LIKE '%APRIL%' OR upper(allocation||' '||title) LIKE '%APRDYN%'`),
    env.DB.prepare(`SELECT json_extract(setting_value,'$.bankId') AS bankId,json_extract(setting_value,'$.amount') AS amount
      FROM finance_settings WHERE setting_key GLOB 'journal_bank_posting:*'
      AND json_extract(setting_value,'$.posted')=1 AND json_extract(setting_value,'$.debit')='1102 · Bank'
      AND json_extract(setting_value,'$.credit')='117 · Uang muka kegiatan'`),
    env.DB.prepare(`SELECT setting_value FROM finance_settings
      WHERE setting_key GLOB 'journal_bank_posting:2026:159*'
      AND json_extract(setting_value,'$.bankId')='2026:159'`)
  ]);
  const advances=requests.results.map((r,i)=>{
    const p=JSON.parse(r.payload);
    const number=officialAdvanceNumber(r,p,r.seq<=lastOriginalAdvanceSequence?i+1:undefined);
    return {allocations:p.allocations,report:r.report,id:r.id,activity:p.activity||'Kegiatan APRIL Dayun',date:r.paid_date,ref:r.payment_reference,number: number||'UM '+r.seq,status:r.status,total:r.total,actual:r.actual,
      service:/jasa tim|APRIL-JASA-UM/i.test(p.activity+' '+(p.items||[]).map(x=>x.activity_code).join(' '))};
  });
  const claims=kpb.results.filter(c=>financeProject(c.allocation?.split('·')[0].trim())==='APRIL');
  const entries=await pkuEntries(env);
  const statement=await env.DB.prepare('SELECT setting_value FROM finance_settings WHERE setting_key=?').bind(statementKey).first();
  const pku=JSON.parse(statement?.setting_value||'{}').rows||[];
  const activityIds=new Set(advances.filter(a=>!a.service).map(a=>a.id));
  const returns=await projectRefunds(env,pku,entries,baseHistory.rows,requests.results,a=>activityIds.has(a.id));
  const history=await aprilPostedCash(env,baseHistory,pku,entries);
  const funds=dayunFunds(history);
  const refunds=new Map(postings.results.filter(p=>p.bankId).map(p=>[p.bankId,p.amount]));
  const {claimLines,settled,groups,rows,um,reported,due,paid,estimate,projected,warnings}=reconcileApril(history,advances,claims,refunds,claimed,(cheque?.results??[]).map(r=>JSON.parse(r.setting_value)));
  if(new URL(req.url).searchParams.get('view')==='summary'){
    const serviceUM=um.filter(a=>a.service);
    const serviceTotal=statuses=>serviceUM.filter(a=>statuses.includes(a.status)).reduce((sum,a)=>sum+(a.actual??0),0);
    let saving=null,distribution=null;
    if(financeDashboardAccess(user)){
      try{
        const payroll=await payrollReport(env,user);
        saving=dayunSalaryTrace(payroll,history.closing);
        distribution=dayunDistribution(serviceUM,payroll,saving);
      }catch{distribution=null;}
    }
    const service={funds:groups.services,draft:serviceTotal(['pjum_draft','pjum_returned']),reported:serviceTotal(['pjum_submitted','pjum_checked','settlement','closed']),saving,...(distribution?{distribution}:{})};
    const expenses=um.flatMap(dayunExpenseLines).concat(claimLines);
    if(financeDashboardAccess(user))await aprilDetails(env,expenses,claims,um,settled);
    const postedRows=rows.filter(r=>r.pkuKey).map(r=>{
      const entry=entries.find(e=>e.source===r.id&&e.pkuKey===r.pkuKey);
      return {...r,evidence:entry?.url?[{label:'Dokumen transaksi',url:entry.url}]:[]};
    });
    return Response.json({postedRows,expenses,service,returns,activityFunds:groups.activities,settled,openActivities:um.filter(a=>!a.service&&['disbursed','pjum_draft','pjum_returned'].includes(a.status)).reduce((n,a)=>n+a.total,0),reported,due,paid,estimate,projected:projected===null?null:projected+returns.waiting,warnings,
      refunds:rows.filter(r=>r.kind==='refund'&&r.id).map(r=>[r.id,r.credit])},
      {headers:{'Cache-Control':'private, no-store'}});
  }
  const status={disbursed:'Belum dilaporkan',pjum_draft:'Draf',pjum_submitted:'Pemeriksaan',pjum_checked:'Menunggu Persetujuan',pjum_returned:'Revisi',settlement:'Penyelesaian',closed:'Selesai',submitted:'Pemeriksaan',reviewed:'Persetujuan',approved:'Menunggu pembayaran',paid:'Dibayar',returned:'Revisi',withdrawn:'Ditarik'};
  const kind={refund:'Pengembalian UM',donor:'Pencairan donor',other:'Masuk lainnya · cek sumber',out:'Pengeluaran'};
  const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const codes = new Set(claim?.items.map(row=>row.code));
  const claimBudget = budget?.activities.filter(row=>!row.management&&codes.has(row.code))
    .reduce((sum,row)=>sum+row.periodBudget,0)??0;
  const sum=(list,get)=>list.reduce((n,r)=>n+get(r),0);
  const open=um.filter(a=>['disbursed','pjum_draft','pjum_returned'].includes(a.status));
  const total=sum(Object.values(groups),g=>g.balance);
  const dateLabel=r=>r.dateIssue?'Perlu verifikasi':safeDate(r.date);
  const describe=r=>{
    if(settled&&/^2026:159(?::[0-9]+)?$/.test(r.id))return 'KPB 2 · Sudah dicairkan · JV-699042-APRIL';
    const memo=[r.description,r.reference].join(' ').toLowerCase();
    const match=ref=>ref&&[r.reference,r.id].includes(ref);
    const candidates=[];
    if(r.debit||r.kind==='refund')for(const a of um){
      if(a.service!==(r.funding==='services'))continue;
      const amt=r.debit?a.total:a.actual==null?0:a.total-a.actual;
      if(amt*100!==(r.debit||r.credit))continue;
      const direct=memo.includes(a.number.toLowerCase())||(r.debit&&match(a.ref));
      if(direct||(!r.debit&&a.actual!=null)||(r.debit&&!r.dateIssue&&a.date===r.date))
        candidates.push({direct,label:'UM '+a.number+' · '+a.activity});
    }
    if(r.debit)for(const c of claims){
      if(c.amount*100!==r.debit||c.status!=='paid')continue;
      const direct=match(c.payment_reference)||new RegExp('\\bkpb[ /-]*0*'+Number(c.claim_number)+'\\b').test(memo);
      if(direct||(!r.dateIssue&&c.payment_date===r.date))candidates.push({direct,label:'KPB '+Number(c.claim_number)+' · Penggantian biaya kegiatan'});
    }
    const strong=candidates.filter(c=>c.direct);
    if(strong.length===1)return escape(strong[0].label);
    if(candidates.length===1)return escape(candidates[0].label)+'<small>Perkiraan berdasarkan '+(r.debit?'tanggal dan nominal':'selisih UM dan PJUM')+'</small>';
    return r.kind==='donor'?'Pencairan donor APRIL Dayun':r.kind==='other'?'Penerimaan lain':'Periksa referensi dokumen';
  };
  const table=(cols,data)=>`<table><thead><tr>${cols.map(c=>'<th scope="col">'+c+'</th>').join('')}</tr></thead>
    <tbody>${data.map(row=>'<tr>'+row.map((v,i)=>'<td data-label="'+cols[i]+'">'+v+'</td>').join('')+'</tr>').join('')}</tbody></table>`;
  const forecast=projected===null?null:projected+returns.waiting;
  const projection=forecast===null?'Perlu verifikasi':forecast<0?'Kurang '+money(-forecast):money(forecast);
  return new Response(`<!doctype html><html lang="id"><head><meta charset="utf-8">
    <meta http-equiv="refresh" content="120"><meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Kas Proyek APRIL Dayun · YG Finance</title><link rel="stylesheet" href="/advances.css">
    <link rel="stylesheet" href="/april-project-cash.css?v=20261224d"></head><body class="april-project-cash">
    <header><a class="brand" href="/">Yayasan Gambut</a><nav><a href="/">Portal staf</a>
    <a href="/finance/projects">Arus Kas Proyek</a></nav></header>
    <main>
    <div class="cash-title"><h1>Kas proyek APRIL Dayun</h1>
    ${financeDashboardAccess(user)?'<a class="ledger" href="/finance/journal?view=buku-besar&amp;proyek=APRIL">Buku besar APRIL ↗</a>':''}</div>
    <div class="jump" role="navigation" aria-label="Bagian arus kas"><a href="#saldo">Saldo</a><a href="#mutasi">Mutasi bank</a><a href="#laporan">UM &amp; KPB</a>${budget?'<a href="#serapan">Serapan klaim</a>':''}</div>
    <section id="saldo" class="hero"><div><h2>Saldo kas proyek</h2><strong>${money(total)}</strong>
    <p>Berdasarkan ${rows.length} mutasi bank</p></div>
    <div><h2>Total masuk</h2><strong>${money(sum(rows,r=>r.credit||0)/100)}</strong><p>Termasuk pengembalian UM</p></div>
    <div><h2>Total keluar</h2><strong>${money(sum(rows,r=>r.debit||0)/100)}</strong><p>Pengeluaran dari rekening</p></div>
    </section>
    ${groups.activities.balance<0?'<p class="attention"><b>Dana kegiatan kurang '+money(-groups.activities.balance)+'</b> · Dana jasa tetap terpisah. Talangan tidak menambah saldo bank.</p>':''}
    ${warnings.map(x=>'<p role="alert">'+x+'</p>').join('')}
    <div class="grid funds">${Object.entries(groups).filter(([key])=>key!=='pending'||rows.some(r=>r.funding===key)).map(([key,g])=>`
    <article class="panel ${g.balance<0?'deficit':''}"><h2>${labels[key]}</h2><strong>${money(g.balance)}</strong>
    <dl>${[['Pencairan donor',g.donor],['Pengembalian UM',g.refund],...(g.other?[['Masuk lainnya',g.other]]:[]),['Pengeluaran',g.out]].map(([l,v])=>'<div><dt>'+l+'</dt><dd>'+money(v)+'</dd></div>').join('')}</dl></article>`).join('')}
    <section class="panel bridge"><h2>Talangan Saving Umum YG</h2>
    <strong>${money(funds.advance/100)}</strong>
    <p>Saldo proyek tetap mengikuti bank. Penerimaan pada dana yang defisit mengembalikan talangan secara otomatis.</p>
    ${funds.review?'<p role="alert">Periksa mutasi yang belum terklasifikasi.</p>':''}
    <div class="forecast"><h2>${estimate?'Simulasi klaim kegiatan':'Proyeksi kegiatan setelah KPB'}</h2>
    <strong>${projection}</strong><p>Pengembalian UM menunggu pembukuan ${money(returns.waiting)} · Potensi dari draf ${money(returns.draft)} (di luar proyeksi)</p><p>Dana jasa tetap terpisah.</p></div></section></div>
    <h2 id="laporan">Pelaporan dan penggantian biaya</h2>
    <div class="grid metrics">
    <article class="panel"><h3>UM belum dilaporkan</h3><strong>${money(sum(open,a=>a.total))}</strong><p>${open.length} UM termasuk draf dan revisi</p></article>
    <article class="panel"><h3>Realisasi PJUM kegiatan</h3><strong>${money(reported)}</strong><p>Termasuk laporan dalam pemeriksaan. Sudah dibiayai dari UM.</p></article>
    <article class="panel"><h3>KPB belum dibayar</h3><strong>${money(due)}</strong><p>Sudah dibayar ${money(paid)}</p></article>
    </div>
    <section class="panel"><h2>UM dan pertanggungjawaban</h2>
    ${um.length?table(['Nomor UM dan kegiatan','Dana','Dicairkan','Realisasi PJUM','Status PJUM'],um.map(a=>[escape(a.number)+'<small>'+escape(a.activity)+'</small>',a.service?'Jasa':'Kegiatan',money(a.total),a.actual==null||a.status==='disbursed'?'—':money(a.actual),'<span class="state '+(a.status==='closed'?'ok':'')+'">'+(status[a.status]||'Periksa status')+'</span>'])):'Belum ada UM.'}
    <h2>Register KPB kegiatan</h2>
    ${claims.length?table(['Dokumen','Nilai','Status'],claims.map(c=>['KPB '+(Number(c.claim_number)||'arsip'),money(c.amount),settled&&Number(c.id)===3?'Sudah dicairkan · cek 699042':status[c.status]||'Periksa status'])):'Belum ada KPB APRIL Dayun.'}
    <p>${estimate?'Simulasi menggunakan rekap klaim yang belum masuk register KPB.':'Proyeksi mengurangi saldo kegiatan dengan KPB aktif yang belum dibayar.'} Hanya mutasi bank yang mengubah saldo aktual.</p></section>
    ${budget?`<section id="serapan" class="panel"><h2>Serapan klaim kegiatan</h2>
    <p>${safeDate(budget.periodStart)} – ${safeDate(budget.periodEnd)} · Rekap klaim ${money(claimed)} di luar realisasi PJUM. Nilainya tidak ditambahkan lagi ke KPB.</p>
    ${claim?[['Pencairan donor kegiatan (kumulatif)',groups.activities.donor],['Seluruh pagu termin',budget.periodTotal],['Pagu kegiatan yang diklaim',claimBudget]].map(([label,v])=>`<div class="ratio"><span>${label} · ${money(v)}</span><b>${v>0?percent.format(claimed/v):'—'}</b></div>${v>0?'<progress aria-label="'+label+'" value="'+claimed+'" max="'+v+'"></progress>':''}`).join(''):''}</section>`:''}
    <section id="mutasi" class="panel"><h2>Mutasi kas proyek</h2>
    ${rows.length?table(['Tanggal','Uraian dan referensi','Masuk','Keluar'],rows.map(r=>[dateLabel(r),labels[r.funding]+' · '+kind[r.kind]+'<small>'+describe(r)+'</small>',r.credit?money(r.credit/100):'—',r.debit?money(r.debit/100):'—'])):'Belum ada mutasi proyek.'}</section>
    <a class="back" href="#saldo">↑ Kembali ke saldo</a></main></body></html>`,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store'}});
}
