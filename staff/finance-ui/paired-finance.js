// Amounts in this read model are integer cents, as returned by Finance API.
export const recordYear=r=>String(r.date||r.submittedAt||r.submitted_at||'').match(/20\d{2}/)?.[0]||'';
export function reportingBucket(row){
 if(row.archiveMatch)return 'complete';
 const sent=(row.reports||[]).filter(p=>p.submitted===true||p.status==='Perlu Revisi');
 if(!sent.length)return 'missing';
 if(sent.some(p=>p.workflowStatus&&p.workflowStatus!=='closed'))return 'review';
 if(row.underReview>0||sent.some(p=>p.status==='Perlu Revisi'||p.approved===false))return 'review';
 if(sent.every(p=>p.workflowStatus==='closed'))return 'complete';
 return row.outstanding===0&&row.approved>0?'complete':'review';
}
export function awaitingApproval(row){
 const pending=(row.reports||[]).filter(p=>p.submitted&&!p.approved);
 return pending.length>0&&pending.every(p=>p.workflowStatus==='pjum_checked')&&
  !row.reports.some(p=>p.status==='Perlu Revisi')&&reportingBucket(row)==='review';
}
export function carryInPeriod(r,year){
 const origin=recordYear(r);
 if(!origin||origin>=year)return false;
 if(year===financeYear()&&reportingBucket(r)!=='complete')return true;
 return (r.reports||[]).some(p=>p.submitted&&(recordYear(p)===year||recordYear({date:p.approvalDate})===year))||
  (r.settlements||[]).some(s=>recordYear(s)===year);
}
export function pairedFinanceView(data,{year='',includeCarry=false,project='',status='',search=''}={}){
 const needle=search.toLocaleLowerCase('id-ID');
 const all=(data?.projects||[]).flatMap(p=>p.requests.map(r=>({...r,projectId:p.id,reportingStatus:r.archiveMatch?r.reportingStatus:awaitingApproval(r)?'Menunggu Persetujuan':r.reports.some(report=>report.status==='Perlu Revisi')?'Perlu revisi':reportingBucket(r)==='review'&&r.reports.every(report=>report.workflowStatus===null)?'Dalam pemeriksaan':r.reports.some(report=>report.autoApproval)?'PJUM disetujui otomatis (arsip)':reportingBucket(r)==='complete'&&r.reports.every(report=>report.workflowStatus===null)?'Selesai (arsip)':r.reportingStatus}))).filter(r=>r.paid&&r.amount>0);

 const rows=all.filter(r=>(!year||recordYear(r)===String(year)||(includeCarry&&carryInPeriod(r,String(year))))&&(!project||r.projectId===project)&&(!needle||[r.number,r.title,r.submitter,...(r.reports||[]).map(p=>p.number)].join(' ').toLocaleLowerCase('id-ID').includes(needle))&&(!status||(status==='missing'||status==='review'?reportingBucket(r)===status:umGroup(r)===status)));
 const totals=rows.reduce((n,r)=>{for(const k of ['amount','reported','approved','underReview','draft','refund','unaccounted'])n[k]+=r[k]||0;return n;},{amount:0,reported:0,approved:0,underReview:0,draft:0,refund:0,unaccounted:0});
 return {rows,totals,years:[...new Set(all.map(recordYear).filter(Boolean))].sort().reverse(),projects:[...new Set(all.map(r=>r.projectId))].sort()};
}



export function normalizeUmSnapshot(data){
 if(!Array.isArray(data?.projects)||!data.projects.length)throw Error('Register UM belum lengkap.');
 const seen=new Map();
 const projects=data.projects.map(project=>{
  if(!Array.isArray(project.requests))throw Error('Arsip UM belum lengkap.');
  const requests=project.requests.filter(um=>{
   if(!um.id||!Array.isArray(um.reports))throw Error('Rincian UM belum lengkap.');
   const key=JSON.stringify([project.id,um.id]);
   const signature=JSON.stringify([um.paid,um.amount,um.refund,um.reported,um.unaccounted,um.approved,um.underReview,um.outstanding,um.reportingStatus,um.reports.map(p=>[p.id,p.status,p.workflowStatus,p.submitted,p.approved,p.amount])]);
   if(seen.has(key)){
    if(seen.get(key)!==signature)throw Error('Status UM bertentangan. Sistem akan mencoba lagi.');
    return false;
   }
   seen.set(key,signature);
   return true;
  });
  return {...project,requests:requests.map(r=>({...r}))};
 });
 reconcileArchive(projects.flatMap(p=>p.requests));
 return {...data,projects};
}
function reconcileArchive(rows){
 const clean=value=>String(value??'').trim().replace(/\s+/g,' ');
 // The two audited register entries use Indonesian submission dates, distinct from bank dates.
 const archiveDay=value=>{
  const date=clean(value);
  if(/^0?8 Apr(il)? 2025$/i.test(date))return '2025-04-08';
  if(/^12 Des(ember)? 2025$/i.test(date))return '2025-12-12';
  return /^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(date)?date.slice(0,10):null;
 };
 const ledger='https://docs.google.com/spreadsheets/d/1MOxrm9HXCgLdtGgxo7kdh9rjiTrUcZTY/edit';
 const mail='https://mail.google.com/mail/u/0/#all/';
 for(const rule of [
  {amount:8810800000,number:'Corefund',title:'Core Funding & Servis Laptop',day:'2025-04-08',email:'19c19aacd274f749',
   detail:'GL_2025 baris 41 · 11 Apr 2025. Core Fund Rp85.000.000 dan servis Acer Rp3.108.000. PJUM Core Fund Rp99.999.770 mencakup tambahan Rp14.999.770 yang dibayar terpisah pada 3 Feb 2026. Hanya nilai register awal diperhitungkan di sini.',
   extra:'https://docs.google.com/spreadsheets/d/14kxpQbJMdJYDKUQeif2dQz-nJGIhRfgX/edit'},
  {amount:19600000000,number:'BPDP',title:'Workshop Agroforestri Kopi Siak & Bengkalis',day:'2025-12-12',email:'19b0ec9be29508de',
   detail:'GL_2025 baris 102 dan 137 · UM Rp108.000.000 pada 23 Sep 2025 dan penggantian Rp88.000.000 pada 17 Des 2025. Jumlah sesuai PJUM Rp196.000.000.'}
 ]){
  const hits=rows.filter(r=>r.paid&&r.amount===rule.amount&&archiveDay(r.date)===rule.day&&clean(r.number)===rule.number&&clean(r.title)===rule.title&&clean(r.submitter)==='Riandra Hamdani');
  if(hits.length!==1)continue;
  const r=hits[0];
  if(r.reports.length||r.draft||r.reported||r.approved||r.refund||r.underReview||r.unaccounted!==rule.amount)continue;
  r.archiveMatch={ledger,email:mail+rule.email,detail:rule.detail,extra:rule.extra};
  r.reportingStatus='Selesai · rekonsiliasi arsip';
  r.reported=r.amount;
  r.unaccounted=0;
 }
}

export const umGroups=[['unreported','Belum dilaporkan'],['draft','Draf PJUM'],['processing','Pemeriksaan dan tindak lanjut'],['approval','Menunggu Persetujuan'],['complete','Selesai']];
export function umGroup(row){
 const bucket=reportingBucket(row);
 if(bucket==='missing')return row.draft>0||row.reportingStatus==='Draf PJUM'||row.reports.some(p=>p.workflowStatus==='pjum_draft')?'draft':'unreported';
 return bucket==='review'?(awaitingApproval(row)?'approval':'processing'):bucket;
}

export const financeYear=()=>new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jakarta',year:'numeric'}).format(new Date());
export function periodYears(years){return [...new Set([...years,financeYear()])].sort().reverse()}

