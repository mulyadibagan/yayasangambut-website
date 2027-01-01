import {officialClaimSQL} from './report-archive.mjs';
import {financeOwner,financeDashboardAccess} from './finance-access.mjs';

export async function financeNotifications(env,user){
 if(!financeDashboardAccess(user))return [];
 if(!financeOwner(user)){
  const {results}=await env.DB.prepare(`SELECT id,seq,payload,updated_at FROM yg_donations WHERE payload IS NOT NULL AND updated_at>=datetime('now','-30 days') ORDER BY updated_at DESC,seq DESC LIMIT 50`).all();
  return results.map(row=>{const p=JSON.parse(row.payload);return {id:'donation-'+row.id,kind:'donation',number:String(row.seq),applicant:p.donor,total:p.amount,note:'',checkedAt:row.updated_at,title:'Penerimaan donasi dari '+p.donor,actionLabel:'Buka penerimaan donasi',href:'/finance/donations?id='+encodeURIComponent(row.id)};});
 }
 const {results}=await env.DB.prepare(`
  SELECT r.id,r.seq,r.legacy_id,r.created_at AS requested_at,r.payload,r.creator_name,r.total,r.note,e.actor_email,e.created_at
  FROM yg_advance_requests r
  JOIN yg_advance_events e ON e.request_id=r.id AND e.action='report_check'
  WHERE r.status='pjum_checked'
   AND e.version=(SELECT MAX(version) FROM yg_advance_events WHERE request_id=r.id AND action='report_check')
  ORDER BY e.created_at DESC,r.id DESC
 `).all();
 return results.map(row=>{
  const data=JSON.parse(row.payload);
  return {id:row.id,number:row.legacy_id?data.legacy.number:'UM-'+row.requested_at.slice(0,4)+'-'+String(row.seq).padStart(5,'0'),applicant:row.creator_name,total:row.total,
   reviewer:row.actor_email,checkedAt:row.created_at,note:row.note,
   href:'/finance/advances?id='+encodeURIComponent(row.id)+'&view=review'};
 });
}

// Read only the transitions Finance can perform. Donations remain separate.
export async function financeTasks(env,user,officialAdvanceNumber,lastOriginalAdvanceSequence){
 if(!financeDashboardAccess(user)||financeOwner(user))return [];
 const [advances,claims]=await env.DB.batch([
  env.DB.prepare(`SELECT id,status,seq,created_at,payload,creator_name,total,actual,note,
   json_extract(report,'$.report_number') AS report_number,
   CASE WHEN seq<=? AND json_extract(payload,'$.project_id')='APRIL' AND legacy_id IS NULL
   THEN (SELECT COUNT(*) FROM yg_advance_requests a WHERE a.seq<=yg_advance_requests.seq AND json_extract(a.payload,'$.project_id')='APRIL') END AS ordinal
   FROM yg_advance_requests WHERE status IN ('submitted','approved','pjum_submitted','settlement') ORDER BY seq`).bind(lastOriginalAdvanceSequence),
  env.DB.prepare(`SELECT id,status,claim_number,${officialClaimSQL('yg_expense_claims')} AS official,title,applicant_name,amount FROM yg_expense_claims
   WHERE status='approved' OR (status='submitted' AND lower(applicant_email)<>?) ORDER BY id`).bind(user.email.toLowerCase())
 ]);
 const money=n=>'Rp'+Number(n).toLocaleString('id-ID');
 const tasks=[];
 for(const r of advances.results){
  const p=JSON.parse(r.payload);
  const number=officialAdvanceNumber(r,p,r.ordinal)||'UM-'+r.created_at.slice(0,4)+'-'+String(r.seq).padStart(5,'0');
  const settle=r.status==='settlement',report=settle||r.status==='pjum_submitted';
  const difference=r.actual-r.total;
  if(settle&&(r.actual==null||!difference))continue;
  const actionLabel=settle?(difference>0?'Bayar selisih':'Periksa pengembalian'):
   report?'Periksa PJUM':r.status==='approved'?'Cairkan UM':'Periksa UM';
  const stage=settle?(difference>0?'Penggantian selisih':'Pengembalian sisa UM'):
   report?'Pemeriksaan PJUM':r.status==='approved'?'Pencairan UM':'Pemeriksaan UM';
  const detail=report?('UM '+number+' · '+money(r.total)+' · Realisasi '+money(r.actual)):'';
  tasks.push({id:'advance-'+r.id,number,title:stage+' '+(report?r.report_number||number:number)+' · '+p.activity,
   total:settle?Math.abs(difference):report?r.actual:r.total,applicant:r.creator_name,
   note:[detail,r.note].filter(Boolean).join(' · '),actionLabel,
   href:'/finance/advances?id='+encodeURIComponent(r.id)+'&view='+(report?'review':'um')});
 }
 for(const r of claims.results){
  const pay=r.status==='approved',number=r.claim_number==null?'Arsip '+r.id:'KPB '+(r.official??r.claim_number);
  tasks.push({id:'claim-'+r.id,number,title:(pay?'Pembayaran ':'Pemeriksaan ')+number+' · '+r.title,
   applicant:r.applicant_name,total:r.amount,note:'',actionLabel:pay?'Bayar KPB':'Periksa KPB',
   href:'/finance/advances/claims/'+encodeURIComponent(r.id)+'#rincian'});
 }
 return tasks;
}
