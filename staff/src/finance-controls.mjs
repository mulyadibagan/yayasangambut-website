import {deadlineReview} from './pjum-deadlines.mjs';
import {archiveDownload} from './finance-archive-download.mjs';
import {correctCoaching,coachingId,coachingCorrection} from './advances.mjs';
import {penabuluPlan,revisionPanel} from './penabulu-revision.mjs';
import {schedule,annualPanel,closeAnnual} from './finance-annual.mjs';
import {reviewReports,renderReview} from './finance-pjum-review.mjs';
const bank='1102 · Bank';
const identity=id=>/^20\d\d:\d+(?::\d+)?$/.test(id||'')?id.split(':').slice(0,2).join(':'):'';
export function inspect(rows,entries,documents,project=x=>x,register={}){
 const issues=[],groups=new Map(),seen=new Map();
 function flag(date,id,reason){
  const local=String(date||'').match(/^(\d{1,2}) ([a-z]+) (20\d\d)\b/i);
  const n=local?1+['jan','feb','mar','apr','mei','jun','jul','agu','sep','okt','nov','des'].indexOf(local[2].slice(0,3).toLowerCase()):0;
  const month=/^20\d\d-(0[1-9]|1[012])\b/.test(date)?date.slice(0,7):n?local[3]+'-'+String(n).padStart(2,'0'):'';
  const year=month.slice(0,4)||String(id).match(/^20\d\d(?::|$)/)?.[0].slice(0,4)||'';
  issues.push({month,year,id,reason});
 }
 function once(key,date,id){
  if(seen.has(key)){
   const old=seen.get(key);
   flag(date,id,'Potensi duplikasi dengan '+old.id);
   if(old.date?.slice(0,7)!==date?.slice(0,7))flag(old.date,old.id,'Potensi duplikasi dengan '+id);
  }else seen.set(key,{date,id});
 }
 for(const r of rows){
  const id=identity(r.id);
  if(!id||r.dateIssue||!r.date){flag(null,r.id,'Periksa identitas atau tanggal mutasi');continue}
  once('row:'+r.id,r.date,id);
  if(!groups.has(id))groups.set(id,{parts:[],lines:[]});
  groups.get(id).parts.push(r);
 }
 const advances=new Map();
 for(const e of entries){
  const id=identity(e.bankId),ref=id||e.source;
  if(!e.date||!e.credit||!e.debit||e.credit===e.debit||!Number.isSafeInteger(e.amount)||e.amount<=0)
   flag(e.date,ref,'Periksa tanggal, akun dan nominal jurnal');
  if(e.source&&!e.staffBatch)once('source:'+e.source,e.date,ref);
  if(e.stage==='Pencairan UM'&&e.requestId){
   if(!advances.has(e.requestId))advances.set(e.requestId,[]);
   advances.get(e.requestId).push(e);
  }
  if(e.stage==='Realisasi PJUM'){
   if(!e.requestId)flag(e.date,ref,'PJUM tanpa UM asal');
   for(const r of e.reports||[])if(r.id)once('report:'+r.id,e.date,ref);
  }
  if(e.debit!==bank&&e.credit!==bank)continue;
  if(!groups.has(id))flag(e.date,ref,'Jurnal bank tanpa mutasi');
  else groups.get(id).lines.push(e);
 }
 for(const [requestId,payments] of advances){
  if(payments.length<2)continue;
  const candidates=(register.projects||[]).flatMap(p=>p.requests.filter(r=>r.id===requestId).map(r=>({p,r})));
  const ids=payments.map(e=>identity(e.bankId));
  const [{p,r}={}]=candidates;
  const valid=candidates.length===1&&r.paid&&r.amount>0&&payments.reduce((sum,e)=>sum+e.amount,0)===r.amount&&
   ids.every(Boolean)&&new Set(ids).size===ids.length&&payments.every(e=>e.credit===bank&&e.amount>0&&
    project(e.project)===project(p.id)&&documents.get(e)?.size&&groups.has(identity(e.bankId))&&e.advance===r.number&&r.number);
  if(!valid)for(const e of payments)once('advance:'+requestId,e.date,e.bankId);
 }
 for(const [id,{parts,lines}] of groups){
  const date=parts[0].date;
  if(parts.length===1&&parts[0].glReference){
   if(lines.length)flag(date,id,'Potensi duplikasi jurnal dengan buku besar historis');
   if(parts[0].glReference.checkDate)flag(date,id,'Periksa tanggal GL baris 95 SPM24 · tertulis 23 otk 24');
   if(!lines.length)continue;
  }
  if(!lines.length){flag(date,id,'Belum ada jurnal bank');continue}
  const delta=new Map(),add=(name,v)=>{
   const key=project(name==='Gaji staf · alokasi menunggu rincian'?'Gaji staf':name);
   delta.set(key,(delta.get(key)||0)+v);
  };
  for(const p of parts)add(p.project,p.credit-p.debit);
  for(const e of lines){
   const repayment=e.staffBatch&&e.project==='Piutang'&&e.debit===bank&&e.credit?.startsWith('1121 ')&&parts.length===1&&documents.has(e);
   add(repayment?'YG':e.project,e.debit===bank?-e.amount:e.amount);
   if(!documents.has(e))flag(date,id,'Jurnal tidak cocok atau pembagian tidak sah');
   else if(!documents.get(e).size)flag(date,id,'Bukti belum tertaut · '+e.project);
  }
  if([...delta.values()].some(v=>v!==0))flag(date,id,'Selisih nominal per proyek');
 }
 for(const c of register.claims||[]){
  const key='KPB '+c.claim_number;
  const claimFlag=(date,reason)=>{flag(date,key,reason);issues.at(-1).claim=Number(c.id)};
  const links=entries.filter(e=>e.url==='/finance/advances/claims/'+c.id+'#rincian'||
   (e.stage||'').match(new RegExp('(?:^| )KPB '+Number(c.claim_number)+'(?: |$)')));
  if(c.status==='paid'){
   if(c.payment_reference)once('kpb:'+c.payment_date+':'+c.payment_reference.trim().toUpperCase(),c.payment_date,key);
   if(!c.payment_url)claimFlag(c.payment_date,'Bukti pencairan KPB belum tertaut');
   if(links.length!==1||links[0].date!==c.payment_date||links[0].amount!==c.amount*100||(links[0].credit!==bank&&!(links[0].pkuKey&&links[0].claimId===c.id&&links[0].credit.startsWith('1102.02 ')))||
      !documents.has(links[0]))claimFlag(c.payment_date,'Periksa jurnal pembayaran KPB dan mutasi');
  }else if(links.length)claimFlag(links[0].date,'Status KPB belum dibayar tetapi sudah ada jurnal');
 }
 const records=new Map((register.records||[]).map(r=>[r.id,r]));
 for(const w of register.warnings||[])flag(records.get(w.id)?.date,w.id,w.reason);
 for(const w of register.allocationIssues||[])flag(groups.get(w.bank)?.parts[0]?.date,w.bank,w.reason);
 const checkedReports=new Map(reviewReports({register,entries,documents,project}).map(x=>[x.id,x]));
 for(const r of register.correspondence||[])if(r.claim){
  const c=(register.claims||[]).find(x=>x.id===3&&x.claim_number===2&&x.status==='paid'&&x.amount===27334000);
  if(!c)flag('2026-12',r.id,'Periksa kembali bukti dan pembayaran KPB 2 APRIL');
 }
 for(const p of register.projects||[])for(const r of p.requests){
  for(const report of r.reports||[]){
   if(report.approved&&!checkedReports.get(report.id)?.auditSheet&&!checkedReports.get(report.id)?.journal&&!checkedReports.get(report.id)?.settled){
    flag(report.date||report.approvalDate,report.number,'PJUM disetujui, periksa jurnal realisasi');
    issues.at(-1).report=report.id;
   }
  }
  if(r.emailEvidence?.remaining>0)flag(r.date,r.number,'Bukti email belum mencakup seluruh UM');
 }
 return {issues,count:groups.size};
}

const posted="(NEW.setting_key GLOB 'journal_bank_posting:*' OR NEW.setting_key GLOB 'journal_manual:*' OR NEW.setting_key GLOB 'journal_pjum_posting:*' OR NEW.setting_key GLOB 'journal_staff_repayments_*')";
const lines="json_each(CASE json_type(NEW.setting_value) WHEN 'array' THEN NEW.setting_value ELSE coalesce(json_extract(NEW.setting_value,'$.rows'),json_array(json(NEW.setting_value))) END)";
export function inspectPekanbaru(rows,entries){
 const issues=[],seen=new Set(),sources=new Set();
 let balance=0;
 for(const r of rows){
  const date=String(r.date||''),d=Math.round(r.debit*100),c=Math.round(r.credit*100);
  const fail=reason=>issues.push({month:date.slice(0,7),year:date.slice(0,4),id:'PKU '+(r.postedAt||date),reason});
  const hits=entries.filter(e=>r.source&&e.source===r.source);
  if(!r.key||seen.has(r.key)||r.source&&sources.has(r.source))fail('Potensi duplikasi mutasi atau jurnal Pekanbaru');
  seen.add(r.key);
  if(r.source)sources.add(r.source);
  if(![d,c].every(x=>Number.isSafeInteger(x)&&x>=0)||!!d===!!c||balance+c-d!==Math.round(r.balance*100))
   fail('Periksa arah dan saldo berjalan Pekanbaru');
  balance=Math.round(r.balance*100);
  const e=hits[0];
  if(hits.length!==1||e.amount!==c+d||e.date!==date||(e.pkuKey&&e.pkuKey!==r.key)||
    !(c?e.debit:e.credit)?.startsWith('1102.02 ')||(c?e.credit:e.debit)?.startsWith('1102.02 '))
   fail('Mutasi Pekanbaru belum cocok dengan jurnal');
 }
 for(const e of entries)if((e.businessAccount||e.pkuKey)&&!sources.has(e.source))
  issues.push({month:String(e.date||'').slice(0,7),year:String(e.date||'').slice(0,4),id:e.source,reason:'Menunggu mutasi Pekanbaru'});
 return issues;
}

export const schema=[
 'CREATE TABLE IF NOT EXISTS yg_close(month TEXT PRIMARY KEY,actor TEXT,stamp TEXT DEFAULT CURRENT_TIMESTAMP,total INTEGER)',
 'CREATE TABLE IF NOT EXISTS yg_book_log(seq INTEGER PRIMARY KEY,stamp TEXT DEFAULT CURRENT_TIMESTAMP,actor TEXT,ref TEXT,operation TEXT,before_value TEXT,after_value TEXT)',
 // Protect old rows as well as incoming rows, including removal and key changes.
 `CREATE TRIGGER IF NOT EXISTS yg_pku_preserve_locked BEFORE UPDATE ON finance_settings
 WHEN OLD.setting_key='pku_statement_v1' AND EXISTS(SELECT 1 FROM yg_close) BEGIN
 SELECT RAISE(ABORT,'YG_LOCK') WHERE NEW.setting_key<>OLD.setting_key OR
 (SELECT json_group_array(json(r.value)) FROM json_each(OLD.setting_value,'$.rows') r JOIN yg_close c ON c.month=substr(r.value->>'$.date',1,7))
 <> (SELECT json_group_array(json(r.value)) FROM json_each(NEW.setting_value,'$.rows') r JOIN yg_close c ON c.month=substr(r.value->>'$.date',1,7)); END`,
 `CREATE TRIGGER IF NOT EXISTS yg_pku_preserve_register BEFORE DELETE ON finance_settings
 WHEN OLD.setting_key='pku_statement_v1' BEGIN SELECT RAISE(ABORT,'YG_LOCK'); END`,
 `CREATE TRIGGER IF NOT EXISTS yg_pku_unique_posting BEFORE INSERT ON finance_settings
 WHEN NEW.setting_key GLOB 'journal_bank_posting:*' AND NEW.setting_value->>'$.pkuKey' IS NOT NULL BEGIN
 SELECT RAISE(ABORT,'YG_DUP') WHERE EXISTS(SELECT 1 FROM finance_settings f
 WHERE f.setting_key GLOB 'journal_bank_posting:*' AND f.setting_key<>NEW.setting_key AND
 f.setting_value->>'$.pkuKey'=NEW.setting_value->>'$.pkuKey'); END`,
 ...['INSERT','UPDATE'].map(op=>`CREATE TRIGGER IF NOT EXISTS yg_pku_guard_${op} BEFORE ${op} ON finance_settings WHEN NEW.setting_key='pku_statement_v1' BEGIN
 SELECT RAISE(ABORT,'YG_LOCK') WHERE EXISTS(SELECT 1 FROM json_each(NEW.setting_value,'$.rows') r JOIN yg_close c ON c.month=substr(r.value->>'$.date',1,7)
 WHERE NOT EXISTS (SELECT 1 FROM finance_settings f,json_each(f.setting_value,'$.rows') x WHERE f.setting_key=NEW.setting_key AND x.value=r.value));
 INSERT INTO yg_book_log(actor,ref,operation) VALUES(NEW.setting_value->>'$.actor',NEW.setting_key,'${op}'); END`),
 ...['INSERT','UPDATE'].flatMap(op=>[
 `CREATE TRIGGER IF NOT EXISTS yg_guard_${op} BEFORE ${op} ON finance_settings WHEN ${posted} BEGIN
 SELECT RAISE(ABORT,'YG_LOCK') WHERE EXISTS(SELECT 1 FROM ${lines} l JOIN yg_close c ON c.month IN
 (substr(l.value->>'$.date',1,7),substr(l.value->>'$.invoiceDate',1,7),substr(l.value->>'$.taxDate',1,7)));
 SELECT RAISE(ABORT,'YG_DUP') WHERE NEW.setting_key GLOB 'journal_manual:*' AND EXISTS(
 SELECT 1 FROM finance_settings f JOIN json_each(f.setting_value,'$.reports') a JOIN json_each(NEW.setting_value,'$.reports') b
 ON a.value->>'$.url'=b.value->>'$.url'
 WHERE f.setting_key GLOB 'journal_manual:*' AND f.setting_key<>NEW.setting_key
 AND f.setting_value->>'$.date'=NEW.setting_value->>'$.date'
 AND f.setting_value->>'$.project'=NEW.setting_value->>'$.project'
 AND f.setting_value->>'$.amount'=NEW.setting_value->>'$.amount'
 AND f.setting_value->>'$.debit'=NEW.setting_value->>'$.debit'
 AND f.setting_value->>'$.credit'=NEW.setting_value->>'$.credit');
 SELECT RAISE(ABORT,'YG_DUP') WHERE NEW.setting_key GLOB 'journal_bank_posting:*' AND EXISTS(
 SELECT 1 FROM finance_settings f WHERE f.setting_key GLOB 'journal_bank_posting:*' AND f.setting_key<>NEW.setting_key AND
 ((f.setting_value->>'$.requestId'=NEW.setting_value->>'$.requestId' AND f.setting_value->>'$.stage'='Pencairan UM' AND NEW.setting_value->>'$.stage'='Pencairan UM')
 OR f.setting_value->>'$.source'=NEW.setting_value->>'$.source'));
 END`,
 `CREATE TRIGGER IF NOT EXISTS yg_opening_${op} BEFORE ${op} ON finance_settings WHEN NEW.setting_key GLOB 'journal_opening_active:*' AND EXISTS(SELECT 1 FROM yg_close WHERE substr(month,1,4)=substr(NEW.setting_key,-4)) BEGIN SELECT RAISE(ABORT,'YG_LOCK'); END`,
 `CREATE TRIGGER IF NOT EXISTS yg_log_${op} AFTER ${op} ON finance_settings WHEN ${posted} OR NEW.setting_key GLOB 'journal_opening_active:*' OR NEW.setting_key='finance_bank_history_v1' OR NEW.setting_key GLOB 'journal_bank_note:*' BEGIN
 INSERT INTO yg_book_log(actor,ref,operation,before_value,after_value) VALUES(coalesce(NEW.setting_value->>'$.postedBy',NEW.setting_value->>'$[0].postedBy',NEW.setting_value->>'$.by',NEW.setting_value->>'$.approvedBy',NEW.setting_value->>'$.actor','—'),NEW.setting_key,'${op}',${op==='UPDATE'?'OLD.setting_value':'NULL'},NEW.setting_value); END`
 ]),
 `CREATE TRIGGER IF NOT EXISTS yg_bank_lock BEFORE UPDATE ON finance_settings WHEN OLD.setting_key='finance_bank_history_v1' AND EXISTS(SELECT 1 FROM yg_close) BEGIN
 SELECT RAISE(ABORT,'YG_LOCK') WHERE
 (SELECT json_group_array(json(r.value)) FROM json_each(OLD.setting_value,'$.rows') r JOIN yg_close c ON c.month=substr(r.value->>'$.date',1,7))
 <> (SELECT json_group_array(json(r.value)) FROM json_each(NEW.setting_value,'$.rows') r JOIN yg_close c ON c.month=substr(r.value->>'$.date',1,7)); END`,
 `CREATE TRIGGER IF NOT EXISTS yg_no_delete BEFORE DELETE ON finance_settings WHEN ${posted.replaceAll('NEW.','OLD.')} OR OLD.setting_key='finance_bank_history_v1' OR OLD.setting_key GLOB 'journal_opening_active:*' BEGIN SELECT RAISE(ABORT,'YG_LOCK'); END`,
 `CREATE TRIGGER IF NOT EXISTS yg_no_rewrite BEFORE UPDATE ON finance_settings WHEN ${posted.replaceAll('NEW.','OLD.')} BEGIN SELECT RAISE(ABORT,'YG_LOCK'); END`
];
export const claimSchema=[
 `CREATE TRIGGER IF NOT EXISTS yg_claim_payment BEFORE UPDATE OF status,payment_date,payment_reference,amount ON yg_expense_claims
 WHEN NEW.status='paid' OR OLD.status='paid' BEGIN
 SELECT RAISE(ABORT,'YG_LOCK') WHERE EXISTS(SELECT 1 FROM yg_close WHERE month IN (substr(NEW.payment_date,1,7),substr(OLD.payment_date,1,7)));
 SELECT RAISE(ABORT,'YG_DUP') WHERE NEW.status='paid' AND EXISTS(SELECT 1 FROM yg_expense_claims c WHERE c.id<>NEW.id AND c.status='paid' AND c.payment_date=NEW.payment_date AND upper(trim(c.payment_reference))=upper(trim(NEW.payment_reference)));
 END`,
 `CREATE TRIGGER IF NOT EXISTS yg_claim_log AFTER UPDATE OF status,payment_date,payment_reference,amount ON yg_expense_claims
 WHEN NEW.status='paid' OR OLD.status='paid' BEGIN
 INSERT INTO yg_book_log(actor,ref,operation,before_value,after_value) VALUES(NEW.closed_by,'KPB '||NEW.claim_number,'UPDATE',
 json_object('status',OLD.status,'amount',OLD.amount,'date',OLD.payment_date,'reference',OLD.payment_reference),
 json_object('status',NEW.status,'amount',NEW.amount,'date',NEW.payment_date,'reference',NEW.payment_reference));
 END`
];
// Avoid repeating DDL for new Worker request bindings once all guards exist.
const installed=new WeakMap();
export async function install(db){
 if(!installed.has(db))installed.set(db,(async()=>{
  const claims=await db.prepare("SELECT 1 AS present FROM sqlite_master WHERE type='table' AND name='yg_expense_claims'").first();
  const both=claims?.present&&await db.prepare("SELECT 1 AS present FROM sqlite_master WHERE type='table' AND name='yg_advance_requests'").first();
  const statements=[...schema,...(claims?.present?claimSchema:[]),...(both?.present?['yg_advance_requests','yg_expense_claims'].map(table=>`CREATE TRIGGER IF NOT EXISTS yg_pku_ref_${table} BEFORE UPDATE OF payment_reference ON ${table}
 WHEN NEW.payment_reference LIKE 'PKU:%' BEGIN
 SELECT RAISE(ABORT,'YG_DUP') WHERE EXISTS(SELECT 1 FROM yg_advance_requests WHERE payment_reference=NEW.payment_reference)
 OR EXISTS(SELECT 1 FROM yg_expense_claims WHERE payment_reference=NEW.payment_reference); END`):[])];
  const names=statements.map(sql=>sql.match(/IF NOT EXISTS (\w+)/)[1]);
  const count=await db.prepare('SELECT count(*) AS n FROM sqlite_master WHERE name IN ('+names.map(()=>'?').join(',')+')').bind(...names).first();
  if(count?.n!==names.length)return db.batch(statements.map(sql=>db.prepare(sql)));
 })().catch(e=>{installed.delete(db);throw e}));
 await installed.get(db);
}

const escape=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const revision='SELECT coalesce(max(seq),0) AS rev FROM yg_book_log';
function closingOverview({year,months,closed,eligible,current,issues,due,rows,entries,documents,register}){
 const periods=Array.from({length:12},(_,i)=>year+'-'+String(i+1).padStart(2,'0'));
 const relevant=issues.filter(x=>!x.year||x.year===year);
 const locked=new Set(closed.map(x=>x.month));
 const ready=periods.filter(eligible).length;
 const cards=periods.map(m=>{
  const reasons=[];
  if(!months.includes(m))reasons.push('Tidak ada mutasi');
  if(m>=current)reasons.push('Periode belum berakhir');
  if(rows.some(r=>r.glReference&&r.date?.slice(0,7)===m))reasons.push('Referensi buku besar historis');
  if(due(m).some(x=>x.error))reasons.push('Periksa beban tahunan');
  const findings=relevant.filter(x=>!x.month||x.month===m);
  if(findings.length)reasons.push(findings.length+' temuan terkait');
  else if(due(m).length&&relevant.length)reasons.push('Temuan lintas periode');
  const state=locked.has(m)?'Terkunci':eligible(m)?'Memenuhi syarat sistem':'Perlu ditinjau';
  return `<div style="padding:10px;border:1px solid #bcd6ce;border-radius:8px"><b>${m}</b><br>${state}${reasons.length?'<br><small>'+reasons.join(' · ')+'</small>':''}</div>`;
 }).join('');
 const projects=new Map();
 function group(id){
  const key=String(id||'Tanpa proyek');
  if(!projects.has(key))projects.set(key,{count:0,missing:[],um:[]});
  return projects.get(key);
 }
 for(const p of register.projects||[]){
  const g=group(p.id);
  for(const r of p.requests||[]){
   if(!r.paid||!(r.amount>0)||!String(r.date||r.submittedAt||r.submitted_at||'').includes(year))continue;
   if(!r.reports?.some(t=>t.submitted||t.status==='Perlu Revisi'))g.um.push(r.number||r.id);
  }
 }
 for(const e of entries){
  if(!String(e.date).startsWith(year+'-'))continue;
  const g=group(e.project);
  if(!e.bankId)continue;
  g.count++;
  if(!documents.get(e)?.size)g.missing.push(e.source||e.bankId);
 }
 const detail=ids=>ids.length?'<details><summary>'+ids.length+' · lihat</summary>'+ids.map(escape).join('<br>')+'</details>':'0';
 const list=[...projects].sort((a,b)=>b[1].missing.length+b[1].um.length-a[1].missing.length-a[1].um.length);
 return `<section aria-label="Kesiapan tutup buku ${year}"><h2>Kesiapan tutup buku ${year}</h2>
 <p><b>${periods.filter(m=>locked.has(m)).length} bulan terkunci · ${ready} memenuhi syarat sistem</b><br>${relevant.length} temuan termasuk ${relevant.filter(x=>!x.year).length} tanpa tahun. Temuan tanpa bulan dapat memengaruhi beberapa periode.</p>
 <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(185px,100%),1fr));gap:8px">${cards}</div>
 <h3>Kelengkapan per proyek</h3>
 <p>Hitungan berdasarkan baris jurnal berreferensi bank dan UM cair tahun ${year}. Buka angka untuk melihat referensi. Pemeriksaan ini tidak mengunci periode atau memvalidasi isi bukti.</p>
 <div style="overflow:auto"><table><thead><tr><th>Proyek</th><th>Baris bank</th><th>Tanpa tautan bukti</th><th>UM tanpa PJUM terkirim</th></tr></thead>
 <tbody>${list.map(([id,g])=>'<tr><th scope="row">'+escape(id)+'</th><td>'+g.count+'</td><td>'+detail(g.missing)+'</td><td>'+detail(g.um)+'</td></tr>').join('')}</tbody></table></div>
 <p><a href="?tahun=${year}#temuan-yg">Temuan ${year}</a> · <a href="?#temuan-yg">Semua temuan termasuk tanpa tahun</a></p></section>`;
}
function managerQueue(register,issues,waiting,now=Date.now()){
 const requests=register.projects?.flatMap(p=>p.requests).filter(r=>r.paid&&r.amount>0&&Array.isArray(r.reports)&&!r.reports.some(x=>x.submitted||x.status==='Perlu Revisi'));
 const reports=register.projects?.flatMap(p=>p.requests.flatMap(r=>
  r.paid&&r.amount>0?(r.reports||[]).filter(x=>x.status==='Perlu Revisi'||(x.submitted&&!x.approved&&x.workflowStatus!=='closed')).map(x=>({...x,um:r.number||r.id})):[]));
 const approvedNext=x=>x.workflowStatus==='pjum_checked'&&x.status!=='Perlu Revisi';
 const reportLabel=x=>[x.number||x.id,x.um,x.status].map(escape).join(' · ');
 const claims=register.claims?.filter(c=>c.status!=='paid');
 const evidence=issues.filter(x=>/^Bukti belum tertaut · |^Belum ada jurnal bank$|^Mutasi Pekanbaru belum cocok/.test(x.reason));
 const journals=issues.filter(x=>/jurnal|duplikasi|selisih nominal/i.test(x.reason));
 const card=(title,rows,render,link,label)=>`<details style="padding:12px;border:1px solid #bad8d3;border-radius:10px;overflow-wrap:anywhere"><summary style="cursor:pointer"><b>${rows?.length??'—'}</b> · ${title}</summary>${!rows?'<p>Data belum tersedia</p>':rows.length?'<ul>'+rows.map(x=>'<li>'+render(x)+'</li>').join('')+'</ul>':'<p>Tidak ada item.</p>'}<a href="${link}">${label}</a></details>`;
 const issue=x=>escape(x.id)+' · '+escape(x.reason);
 return `<section aria-label="Antrean Finance Manager"><h2>Antrean Finance Manager</h2>
 <p>UM, PJUM dan KPB mencakup seluruh register. Temuan mengikuti filter tahun di bawah. Satu temuan dapat masuk beberapa kategori. UM tanpa laporan belum tentu terlambat.</p>
 <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(230px,100%),1fr));gap:10px;align-items:start">
 ${card('UM cair tanpa PJUM terkirim',requests,r=>escape(r.number||r.id)+' · '+escape(r.submitter),'/finance/advances','Buka UM dan PJUM')}
 ${card('PJUM dalam pemeriksaan atau revisi',reports?.filter(x=>!approvedNext(x)),reportLabel,'/finance/advances','Buka UM dan PJUM')}
 ${card('PJUM menunggu persetujuan Direktur',reports?.filter(approvedNext),reportLabel,'/finance/advances','Buka daftar PJUM')}
 ${card('KPB selain status dibayar',claims,c=>'<a href="/finance/advances/claims/'+encodeURIComponent(c.id)+'#rincian">KPB '+escape(c.claim_number)+'</a> · '+escape(c.status),'/finance/advances/claims','Buka daftar KPB')}
 ${card('Temuan mutasi dan bukti',evidence,issue,'#temuan-yg','Lihat rincian temuan')}
 ${card('Jurnal, selisih dan potensi duplikasi',journals,issue,'#temuan-yg','Lihat rincian temuan')}
 </div>
 ${waiting.length?'<p><a href="#tenggat-pjum">'+waiting.filter(w=>now-Date.parse(w.submitted)>=48*3600000).length+' PJUM menunggu pemeriksaan ≥ 48 jam</a></p>':''}</section>`;
}
export async function controls(req,env,user,owner,read){
 const db=env.DB,url=new URL(req.url);
 if(url.searchParams.has('archive'))return archiveDownload(req,env,user);
 const reply=(message,status)=>new Response(message,{status,headers:{'Cache-Control':'private, no-store'}});
 if(req.method!=='GET'&&(req.method!=='POST'||!owner||req.headers.get('Origin')!==env.APP_ORIGIN))return reply('Akses ditolak',403);
 await install(db);
 const {rev}=await db.prepare(revision).first();
 const input=await read();
 const {rows,entries,documents,project,register}=input;
 const reviews=reviewReports(input);
 const {issues,count}=inspect(rows,entries,documents,project,register);
 const pku=JSON.parse((await db.prepare("SELECT setting_value FROM finance_settings WHERE setting_key='pku_statement_v1'").first())?.setting_value||'{"rows":[]}').rows;
 issues.push(...inspectPekanbaru(pku,entries));
 const months=[...new Set([...rows,...pku].map(r=>r.date?.slice(0,7)).filter(m=>/^20\d\d-(0[1-9]|1[012])$/.test(m)))].sort().reverse();
 const current=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta'}).format(new Date()).slice(0,7);
 const closed=(await db.prepare('SELECT * FROM yg_close ORDER BY month DESC').all()).results;
 const revised=owner?penabuluPlan(input,closed,issues):[];
 const coaching=owner&&register?.records?.some(x=>x.workflowId===coachingId&&x.workflowStatus==='pjum_submitted')?
  await db.prepare('SELECT * FROM yg_advance_requests WHERE id=?').bind(coachingId).first():null;
 const waiting=req.method==='GET'&&register?.records?.some(r=>r.workflowStatus==='pjum_submitted')?
  (await db.prepare(`SELECT r.id,r.actual,json_extract(r.report,'$.report_number') AS number,e.created_at AS submitted,
    m.sent_at,m.attempts FROM yg_advance_requests r JOIN yg_advance_events e ON e.request_id=r.id
    LEFT JOIN yg_pjum_review_emails m ON m.id='reminder24:'||e.id
    WHERE r.status='pjum_submitted' AND e.action='report_submit' AND e.version=(SELECT max(version) FROM yg_advance_events WHERE request_id=r.id AND action='report_submit')
    ORDER BY e.created_at`).all()).results:[];
 if(owner&&waiting.length)await deadlineReview(env,waiting,input,closed);
 const annual=schedule(entries);
 const due=m=>annual.filter(x=>x.line.date.slice(0,7)===m);
 for(const x of annual)if(!months.includes(x.line.date.slice(0,7))&&rows.some(r=>r.date?.slice(0,4)===x.line.date.slice(0,4)))months.push(x.line.date.slice(0,7));
 const eligible=m=>months.includes(m)&&!due(m).some(x=>x.error)&&(!due(m).length||!issues.some(x=>!x.year||x.year===m.slice(0,4)))&&!rows.some(r=>r.glReference&&r.date.slice(0,7)===m)&&m<current&&!issues.some(x=>x.month?x.month===m:!x.year||x.year===m.slice(0,4))&&!closed.some(x=>x.month===m);
 if(req.method==='POST'){
  const data=await req.formData(),m=data.get('month');
  if(data.get('action')==='coach-description'){
   if(!coaching||!await correctCoaching(env,user,data.get('version')))return reply('Periksa pelapor, status atau versi kuitansi 18.',409);
   return new Response(null,{status:303,headers:{Location:'/finance/advances?id='+coachingId}});
  }
  if(data.get('action')==='pen-rev'){
   const ids=data.getAll('um'),selected=revised.filter(x=>x.ready&&ids.includes(x.decision.um));
   if(!ids.length||ids.length!==selected.length||new Set(ids).size!==ids.length||data.get('rev')!==String(rev))
    return reply('Periksa versi, mutasi dan duplikasi.',409);
   const at=new Date().toISOString(),plan=[];
   for(const {decision,line} of selected){
    plan.push(['archive_director_approval:'+decision.report,JSON.stringify({...decision,actor:user.email,at})],
      ['journal_pjum_posting:'+decision.um,JSON.stringify([{...line,posted:true,postedAt:at,postedBy:user.email}])]);
   }
   // One atomic statement. No upsert, no overwriting existing decisions or journals.
   const saved=await db.prepare(`INSERT INTO finance_settings(setting_key,setting_value)
     SELECT value->>0,value->>1 FROM json_each(?1)
     WHERE (?2)=(${revision}) AND NOT EXISTS(SELECT 1 FROM finance_settings WHERE setting_key IN
      (SELECT value->>0 FROM json_each(?1)))`).bind(JSON.stringify(plan),rev).run();
   if(!saved.meta.changes)return reply('Keputusan atau jurnal sudah berubah.',409);
   return new Response(null,{status:303,headers:{Location:url.pathname+'#pjums'}});
  }
  if(data.get('action')==='pjums'){
   const selected=data.getAll('line');
   const allowed=new Map(reviews.filter(x=>x.line&&!closed.some(c=>c.month===x.date.slice(0,7))).map(x=>[JSON.stringify(x.line),x.line]));
   if(!selected.length||new Set(selected).size!==selected.length||data.get('rev')!==String(rev)||selected.some(x=>!allowed.has(x)))
    return reply('Pilihan kosong, ganda atau berubah. Periksa kembali.',409);
   const at=new Date().toISOString();
   const grouped=new Map();
   for(const x of selected){
    const line=allowed.get(x);
    if(!grouped.has(line.requestId))grouped.set(line.requestId,[]);
    grouped.get(line.requestId).push({...line,posted:true,postedAt:at,postedBy:user.email,reviewedRealization:true,...(line.openingGroup?{archiveBatch:true}:{})});
   }
   const plan=[];
   for(const [id,lines] of grouped){
    if(lines.some(l=>l.openingGroup)&&lines.length!==2)return reply('Pilih kedua bagian UM gabungan.',409);
    plan.push(['journal_pjum_posting:'+id,JSON.stringify(lines)]);
   }
   const saved=await db.prepare(`INSERT INTO finance_settings(setting_key,setting_value)
    SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]') FROM json_each(?)
    WHERE (?)=(${revision})`).bind(JSON.stringify(plan),rev).run();
   if(!saved.meta.changes)return reply('Data berubah. Muat ulang.',409);
   return new Response(null,{status:303,headers:{Location:url.pathname+'#pjums'}});
  }
  if(!eligible(m)||data.get('confirm')!==m||data.get('rev')!==String(rev))return reply('Periksa periode, temuan dan versi data.',409);
  if(due(m).length){
   try{
    await closeAnnual(db,m,user.email,entries.filter(e=>e.date?.startsWith(m+'-')).length,rev,due(m).filter(x=>!x.posted).map(x=>x.line));
   }catch(error){
    if(!/malformed JSON|UNIQUE constraint|YG_LOCK|YG_DUP/i.test(error.message))throw error;
    return reply('Periksa versi data, kunci periode dan jurnal tahunan. Muat ulang.',409);
   }
   return new Response(null,{status:303,headers:{Location:url.pathname}});
  }
  const result=await db.prepare(`INSERT OR IGNORE INTO yg_close(month,actor,total) SELECT ?,?,? WHERE (?)=(${revision})`)
   .bind(m,user.email,entries.filter(e=>e.date?.startsWith(m+'-')).length,rev).run();
  if(!result.meta.changes)return reply('Data berubah. Muat ulang.',409);
  return new Response(null,{status:303,headers:{Location:url.pathname}});
 }
 const years=[...new Set(issues.map(x=>x.year||'lain'))].sort().reverse();
 const filter=url.searchParams.get('tahun');
 const visible=years.includes(filter)?issues.filter(x=>(x.year||'lain')===filter):issues;
 const priority=x=>!x.year||x.year>='2026'||/duplikasi/i.test(x.reason)?1:/tanggal/i.test(x.reason)?3:2;
 const ordered=[...visible].sort((a,b)=>priority(a)-priority(b));
 const allocations=new Map((register.projects||[]).flatMap(p=>p.requests.flatMap(r=>(r.reports||[]).filter(x=>x.auditShare).map(x=>[x.auditShare.bank,x]))));
 const acer=register.acerReference;
 if(acer)allocations.set('2025:31',acer);
 const shareLink=id=>{
  const x=allocations.get(id);
  if(!x)return '';
  return '<br><a href="#report-'+encodeURIComponent(x.id)+'">'+escape(x.auditShare.project)+' · bagian Rp'+(x.amount/100).toLocaleString('id-ID')+' · '+escape(x.auditShare.sheet)+'</a>';
 };
 const archived=rows.filter(r=>r.glReference).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id,'id',{numeric:true}));
 const log=(await db.prepare('SELECT stamp,actor,ref,operation FROM yg_book_log ORDER BY seq DESC LIMIT 50').all()).results;
 return new Response(`<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>Kontrol pembukuan YG</title><style>
 main.controls{min-width:0;padding-block:20px;overflow-wrap:anywhere}
 .controls a{color:#00675b}
 .controls table{width:100%;border-collapse:collapse}
 .controls :is(td,th){padding:9px;border-bottom:1px solid #ddd;text-align:left;overflow-wrap:anywhere}
 .controls :is(input,button,select){font:inherit;padding:8px;margin:5px;max-width:calc(100% - 10px);box-sizing:border-box}
 .controls button{background:#00584c;color:white;border:0}
 .controls section{max-width:100%;overflow:auto}
 </style></head><body><main class="controls">
 <h1>Kontrol pembukuan YG</h1>${owner?'<p><a href="/finance/controls?archive=list">Arsip lampiran</a></p>':''}<a href="#pjums">Pencocokan PJUM dan arsip terkait</a><p>${count} mutasi · ${entries.length} baris jurnal · ${issues.length} temuan</p><p>Register Pekanbaru · ${pku.length} mutasi · pemeriksaan identitas, tanggal, nominal, arah dan saldo berjalan</p>
 ${managerQueue(register,visible,waiting)}
 ${[String(Number(current.slice(0,4))-1),current.slice(0,4)].map(year=>closingOverview({year,months,closed,eligible,current,issues,due,rows,entries,documents,register})).join('')}
 ${waiting.length?`<section id="tenggat-pjum"><h2>Pemeriksaan PJUM</h2>
 <p>Pengingat dikirim sekali setelah 24 jam. Setelah 48 jam sistem memeriksa bukti, mutasi, akun dan duplikasi sebelum menyetujui dan membukukan realisasi.</p>
 <table><tr><th>Laporan</th><th>Menunggu</th><th>Pengingat Riena</th><th>Tahap</th></tr>${waiting.map(w=>{
  const h=Math.floor((Date.now()-Date.parse(w.submitted))/3600000);
  return `<tr><td><a href="/finance/advances?id=${encodeURIComponent(w.id)}">${escape(w.number||w.id)}</a> · Rp${w.actual.toLocaleString('id-ID')}</td><td>${h} jam</td><td>${w.sent_at?'Terkirim':w.attempts>=5?'Periksa pengiriman':h>=24?'Menunggu pengiriman':'Belum jatuh tempo'}</td><td>${h>=48?escape(w.reason||'Belum disetujui · periksa bukti, akun dan mutasi'):'Pemeriksaan Finance'}</td></tr>`;
 }).join('')}</table></section>`:''}
 <p>Diperiksa saat halaman dibuka. Cocokkan juga rekening koran asli dan isi bukti sebelum menutup bulan.</p>
 <nav id="temuan-yg"><a href="?">Semua tahun (${issues.length})</a> ${years.map(y=>` · <a href="?tahun=${y}">${y==='lain'?'Tanpa tahun':y} (${issues.filter(x=>(x.year||'lain')===y).length})</a>`).join('')}</nav>
 <p>${visible.length} temuan ditampilkan. Satu transaksi dapat memiliki beberapa temuan.</p>
 <p>${['Tahun berjalan atau risiko ganda','Rekonsiliasi historis','Tanggal historis'].map((label,i)=>'P'+(i+1)+' · '+label+' ('+ordered.filter(x=>priority(x)===i+1).length+')').join(' · ')}</p>
 <section><table><tr><th>Prioritas</th><th>Bulan</th><th>Referensi</th><th>Perlu diperiksa</th></tr>${ordered.map(x=>`<tr><td>P${priority(x)}</td><td>${escape(x.month||x.year)}</td><td><a href="${x.report?'#report-'+encodeURIComponent(x.report):x.claim?'/finance/advances/claims/'+x.claim+'#rincian':'/finance/journal?'+(identity(x.id)?'view=rekonsiliasi-bank&mutasi=semua#mutasi-':'view=jurnal&status=posted#')+encodeURIComponent(x.id)}">${escape(x.id)}</a></td><td>${escape(x.reason)}</td></tr>`).join('')}</table></section>
 ${acer?`<p id="report-${escape(acer.id)}"><a href="${escape(acer.url)}">Servis Acer · ${escape(acer.number)}</a> · YG Rp3.108.000 dari mutasi 2025:31 · <a href="https://docs.google.com/spreadsheets/d/${acer.auditShare.file}/edit">GL_2025 41 · BB Lem L133</a> · referensi tanpa jurnal baru</p>`:''}
 <section id="arsip-gl"><h2>Arsip mutasi dan buku besar 2022–2025</h2>
 <p>${archived.length} mutasi cocok menurut urutan, tanggal bank dan nominal dengan daftar yang diperiksa. Referensi GL tidak menambah jurnal atau kas. Bandingkan proyek kas dengan kode GL sebelum memakai alokasi historis.</p>
 ${[2025,2024,2023,2022].map(y=>{
  const list=archived.filter(r=>+r.year===y),c=register.coverage?.find(c=>+c.year===y);
  if(!list.length)return '';
  const gl=list[0].glReference;
  const amount=v=>(v/100).toLocaleString('id-ID',{minimumFractionDigits:2});
  return `<details><summary>${y} · ${list.length} mutasi</summary><a href="https://docs.google.com/spreadsheets/d/${escape(gl.file)}/edit">Buka GL · ${escape(gl.sheet)}</a>
  ${c?.sourceEnding!=null?'<p>Saldo akhir register Rp'+amount(c.sourceEnding)+' · presisi GL Rp'+amount(c.ending)+'</p>':''}
  <table><tr><th>Mutasi</th><th>Tanggal</th><th>Kas proyek</th><th>Arus Rp</th><th>Baris dan kode GL</th></tr>${list.map(r=>'<tr><td>'+escape(r.id)+'</td><td>'+escape(r.date)+'</td><td>'+escape(r.project)+'</td><td>'+amount(r.credit-r.debit)+'</td><td>'+escape(r.glReference.label)+shareLink(r.id)+(r.glReference.dateNote?" · "+escape(r.glReference.dateNote):"")+(r.glReference.checkDate?' · cek tanggal':'')+'</td></tr>').join('')}</table></details>`;
 }).join('')}</section>
 ${coachingCorrection(coaching,user)?`<section><h2>APRIL Coaching 1</h2><form method="post"><input type="hidden" name="action" value="coach-description"><input type="hidden" name="version" value="${coaching.version}">Kuitansi 18 · 1 Desember 2026 · Rp85.000 · Makan dan minum di RM Bukit Indah <button>Konfirmasi koreksi uraian sesuai Excel B32</button></form></section>`:''}
 ${revisionPanel(revised,rev)}
 ${renderReview(reviews,register?.correspondence||[],owner,rev,closed)}
 ${annualPanel(annual,n=>'Rp'+(n/100).toLocaleString('id-ID',{minimumFractionDigits:2}))}
 <h2>Tutup buku</h2><p>Penguncian berlaku pada jurnal tersimpan, baris Mandiri dan saldo awal tahun terkait. Tidak ada pembukaan ulang melalui halaman ini.</p>
 ${owner&&months.some(eligible)?`<form method="post"><input type="hidden" name="rev" value="${rev}"><select name="month" required><option value="">Pilih bulan</option>${months.filter(eligible).map(m=>'<option>'+m+'</option>').join('')}</select><label>Ketik ulang bulan <input name="confirm" required placeholder="YYYY-MM"></label><button>Kunci bulan</button></form>`:''}
 ${closed.map(c=>`<p>${escape(c.month)} · ${escape(c.actor)} · ${escape(c.stamp)} UTC · ${c.total} baris</p>`).join('')}
 <h2>50 perubahan terakhir</h2><section><table><tr><th>Waktu UTC</th><th>Pelaksana</th><th>Aksi</th><th>Referensi</th></tr>${log.map(l=>`<tr>${[l.stamp,l.actor,l.operation,l.ref].map(x=>'<td>'+escape(x)+'</td>').join('')}</tr>`).join('')}</table></section></main></body></html>`,{headers:{'Content-Type':'text/html;charset=utf-8','Cache-Control':'private, no-store'}});
}
