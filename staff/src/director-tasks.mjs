import {officialClaimSQL} from './report-archive.mjs';
import {financeOwner} from './finance-access.mjs';

export async function directorTasks(env,user,officialAdvanceNumber,lastOriginalAdvanceSequence){
 if(!financeOwner(user))return [];
 const queries=[
  `SELECT id,status,seq,created_at,payload,creator_name,total,actual,note,
   CASE WHEN seq<=${Number(lastOriginalAdvanceSequence)} AND json_extract(payload,'$.project_id')='APRIL' AND legacy_id IS NULL
   THEN (SELECT COUNT(*) FROM yg_advance_requests a WHERE a.seq<=yg_advance_requests.seq AND json_extract(a.payload,'$.project_id')='APRIL') END AS ordinal
   FROM yg_advance_requests WHERE status IN ('checked','pjum_checked') ORDER BY seq`,
  `SELECT id,status,claim_number,${officialClaimSQL('yg_expense_claims')} AS official,title,applicant_name,amount FROM yg_expense_claims WHERE status='reviewed' OR (status='submitted' AND applicant_email='rienaprasiddha@yayasangambut.org') ORDER BY id`,
  "SELECT id,period,creator_email,total FROM yg_payroll_requests WHERE status='submitted' AND cancelled_at IS NULL ORDER BY period"
 ];
 const [adv,claims,pay]=await env.DB.batch(queries.map(sql=>env.DB.prepare(sql)));
 const tasks=new Map();
 function add(kind,row,title,applicant,total,href,note='',actionLabel='Buka untuk persetujuan'){
  const id=kind+'-'+row.id;
  tasks.set(id,{id,kind,title,applicant,total,href,note,actionLabel});
 }
 for(const r of adv.results){
  const p=JSON.parse(r.payload), report=r.status==='pjum_checked';
  const number=officialAdvanceNumber(r,p,r.ordinal)||'UM-'+r.created_at.slice(0,4)+'-'+String(r.seq).padStart(5,'0');
  add('advance',r,(report?'PJUM ':'UM ')+number+' · '+p.activity,r.creator_name,report?r.actual??r.total:r.total,
   '/finance/advances?id='+encodeURIComponent(r.id)+'&view='+(report?'review':'um'),r.note);
 }
 for(const r of claims.results){
  add('claim',r,'KPB '+(r.official??r.claim_number)+' · '+r.title,r.applicant_name,r.amount,
   '/finance/advances/claims/'+encodeURIComponent(r.id)+'#rincian','',r.status==='submitted'?'Periksa KPB':undefined);
 }
 for(const r of pay.results){
  add('payroll',r,'Gaji '+r.period,r.creator_email,r.total,'/finance/payroll?id='+encodeURIComponent(r.id),'',
   r.creator_email.toLowerCase()===user.email.toLowerCase()?'Tinjau pengajuan sendiri':undefined);
 }
 return [...tasks.values()];
}
