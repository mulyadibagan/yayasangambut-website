// Amounts in this read model are integer cents, as returned by Finance API.
export const recordYear=r=>String(r.date||r.submittedAt||r.submitted_at||'').match(/20\d{2}/)?.[0]||'';
export function reportingBucket(row){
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
export function pairedFinanceView(data,{year='',project='',status='',search=''}={}){
 const needle=search.toLocaleLowerCase('id-ID');
 const all=(data?.projects||[]).flatMap(p=>p.requests.map(r=>({...r,projectId:p.id,reportingStatus:awaitingApproval(r)?'Menunggu Persetujuan':r.reports.some(report=>report.status==='Perlu Revisi')?'Perlu revisi':reportingBucket(r)==='review'&&r.reports.every(report=>report.workflowStatus===null)?'Dalam pemeriksaan':r.reports.some(report=>report.autoApproval)?'PJUM disetujui otomatis (arsip)':reportingBucket(r)==='complete'&&r.reports.every(report=>report.workflowStatus===null)?'Selesai (arsip)':r.reportingStatus}))).filter(r=>r.paid&&r.amount>0);
 const rows=all.filter(r=>(!year||recordYear(r)===String(year))&&(!project||r.projectId===project)&&(!needle||[r.number,r.title,r.submitter,...(r.reports||[]).map(p=>p.number)].join(' ').toLocaleLowerCase('id-ID').includes(needle))&&(!status||(status==='missing'||status==='review'?reportingBucket(r)===status:umGroup(r)===status)));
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
   const signature=JSON.stringify([um.paid,um.amount,um.outstanding,um.reportingStatus,um.reports.map(p=>[p.id,p.status,p.workflowStatus,p.submitted,p.approved,p.amount])]);
   if(seen.has(key)){
    if(seen.get(key)!==signature)throw Error('Status UM bertentangan. Sistem akan mencoba lagi.');
    return false;
   }
   seen.set(key,signature);
   return true;
  });
  return {...project,requests};
 });
 return {...data,projects};
}

export const umGroups=[['unreported','Belum dilaporkan'],['draft','Draf PJUM'],['processing','Pemeriksaan dan tindak lanjut'],['approval','Menunggu Persetujuan'],['complete','Selesai']];
export function umGroup(row){
 const bucket=reportingBucket(row);
 if(bucket==='missing')return row.draft>0||row.reportingStatus==='Draf PJUM'||row.reports.some(p=>p.workflowStatus==='pjum_draft')?'draft':'unreported';
 return bucket==='review'?(awaitingApproval(row)?'approval':'processing'):bucket;
}
