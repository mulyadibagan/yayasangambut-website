const finished=new Set(['closed','selesai','ditutup','disetujui']);
const drafts=new Set(['pjum_draft','pjum_returned','draf','perlu revisi','ditolak','dikembalikan']);
const statusKey=value=>String(value||'').trim().toLowerCase();
const section=report=>finished.has(statusKey(report.workflowStatus||report.status))?'done':
 drafts.has(statusKey(report.workflowStatus||report.status))?'draft':'review';

export function pjumRegister(workflows,integrated){
 const records=integrated?.records??[];
 const sources=new Map(records.map(record=>[record.id,record]));
 const native=new Map(workflows.map(row=>[row.id,row]));
 const requests=new Map();
 const reports=new Map();
 function add(report,um,project,source={}){
  // The revised APRIL Dayun email documents paid claim KPB 2.
  if(report.id==='MAIL-1A25BBA2C98F977A'||source.sourceEmailId==='1a25bba2c98f977a')return;
  if(!um||source.type==='KPB'||source.archiveCopyOf||statusKey(report.workflowStatus||report.status)==='dibatalkan')return;
  const workflow=source.workflowId||report.id?.match(/^PJUM-WORKFLOW-(.+)$/)?.[1];
  const key=workflow?'workflow:'+workflow:report.id;
  if(!key||reports.has(key))return;
  const row=native.get(workflow);
  reports.set(key,{number:report.number||source.documentNumber||source.pjumNumber||report.id,
   title:source.title||um?.title||row?.payload?.activity||'PJUM',project,
   submitter:source.submitter||um?.submitter||row?.creator_name,
   amount:report.amount,status:report.status,group:section(report),date:report.date,
   row,um,url:report.url,source});
 }
 for(const project of integrated?.projects??[]){
  for(const um of project.requests??[]){
   const original=sources.get(um.id);
   const email=original?.sourceEmailId;
   const parent={...um,url:um.url||um.workbook||original?.documentUrl||
    (/^[a-f0-9]{12,32}$/i.test(email||'')?'https://mail.google.com/mail/u/0/#all/'+email:null)};
   requests.set(um.id,parent);
   for(const report of um.reports??[])add(report,parent,project.id,sources.get(report.id));
  }
 }
 for(const row of workflows){
  if(!row.report||row.status==='cancelled')continue;
  const number=row.document_number||row.number;
  const um={number,title:row.payload?.activity,url:'/finance/advances?view=um&id='+encodeURIComponent(row.id)};
  const total=row.actual??row.report.total;
  add({id:'PJUM-WORKFLOW-'+row.id,number:row.report.report_number||number,amount:total==null?null:total*100,
   workflowStatus:row.status,status:row.status,date:row.report.report_date,url:'/finance/advances?id='+encodeURIComponent(row.id)},
   um,row.payload?.project_id||row.payload?.project);
 }
 for(const record of records){
  if(record.type!=='PJUM'||record.archiveCopyOf)continue;
  const total=record.actualAmount??record.amount;
  add({id:record.id,amount:total>0?Math.round(total*100):null,status:record.status,workflowStatus:record.workflowStatus,
   date:record.submittedAt,url:record.documentUrl},requests.get(record.parentUmId),record.project,record);
 }
 // A supporting workbook can contain both the original PUM and its PJUM.
 // Only add the reviewed component if no native or archive report covers it.
 for(const um of requests.values()){
  const doc=um.emailEvidence?.driveReport;
  if(!doc||[...reports.values()].some(r=>r.source?.id===doc.id||r.url?.includes('/'+doc.fileId+'/')||
    (r.number===doc.number&&r.amount===doc.amount*100)))continue;
  add({id:doc.id,number:doc.number,amount:doc.amount*100,date:doc.date,url:doc.url,status:integrated?.acerReference?.request===um.id&&integrated.acerReference.id===doc.id?'Selesai':'Dilaporkan via Drive'},
   {...um,number:doc.number,url:doc.url},doc.project,{id:doc.id,title:doc.title,submitter:doc.submitter});
 }
 return [...reports.values()].sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''),'id')||String(a.number).localeCompare(String(b.number),'id'));
}

