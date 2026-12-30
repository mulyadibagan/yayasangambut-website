import {jpikId,jpikName,jpikBudget,jpikAccess,jpikPic} from './jpik-gci.mjs';
import {stripWorkflowArchive} from './finance-budget-integration.mjs';
import {fail} from './core.mjs';
import {syncArchive,archiveAllocations} from './advance-sync.mjs';
import {loadBudget} from './project-budget.mjs';
import {aprilServiceReceipt} from '../finance-ui/april-cash-policy.js';

const aprilServicesAdvanceCode='APRIL-JASA-UM';

export const advanceProjects=[
 ['ARC3','Aramco Phase 3','aramco-phase-3'],['SPMCLS','SPM-CLS','spm-cls'],
 ['PENABULU','Penabulu Small Grants','penabulu'],['PPCF','PPCF Pematang Duku','ppcf'],
 ['CORE26','Aliansi Kolibri · Core Fund 2026','kolibri-core-2026'],
 ['RESTO','Restorasi Imbo Putui','restorasi-imbo-putui'],['MAEARTH','Ma Earth','ma-earth'],
 ['SPM25','SPM 2025','spm-2025'],['BPDPKS','BPDPKS · Bengkalis & Siak','bpdpks'],['AK_CORE_2025','Aliansi Kolibri · Core Fund 2025','kolibri-core-2025'],
 ['APRIL','APRIL Group',null],[jpikId,jpikName,null],['YG','Operasional Yayasan',null]
].map(([id,name,slug])=>({id,name,slug,closed:['PPCF','SPM25','BPDPKS','AK_CORE_2025'].includes(id),url:id===jpikId?'/finance/advances/jpik':slug?'/finance/projects/'+slug+'?year=2026':id==='APRIL'?'/finance/advances/budget':null}));
const plain=s=>String(s||'').replace(/<!--[\s\S]*?-->/g,'').replace(/<[^>]*>/g,' ').replace(/&nbsp;|&#160;/g,' ').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#x27;|&#39;/g,"'").replace(/\s+/g,' ').trim();
export function rupiah(s){const value=plain(s).match(/Rp\s*(-?[\d.]+)(?:,(\d{1,2}))?/);return value?Math.round(Number(value[1].replaceAll('.',''))+Number('0.'+(value[2]||'0'))):null;}
export function parseProjectActivities(html){
 const rows=[];
 for(const match of html.matchAll(/<article\b[^>]*class="[^"]*\baramco-activity-card\b[^"]*"[^>]*>([\s\S]*?)<\/article>/g)){
  const card=match[1],main=card.match(/class="aramco-activity-main"[^>]*>([\s\S]*?)<\/div>/)?.[1]||'';
  const code=plain(main.match(/<code[^>]*>([\s\S]*?)<\/code>/)?.[1]),name=plain(main.match(/<b[^>]*>([\s\S]*?)<\/b>/)?.[1]);
  const budgetCell=card.match(/class="aramco-budget-cell"[^>]*>([\s\S]*?)<\/div>/)?.[1]||'';
  const budget=rupiah(budgetCell),um=rupiah(card.match(/data-label="UM kumulatif"[^>]*>([\s\S]*?)<\/div>/)?.[1])??0;
  const realized=rupiah(card.match(/data-label="Realisasi(?: kumulatif)?"[^>]*>([\s\S]*?)<\/div>/)?.[1])??0;
  if(!code||!name||budget===null||rows.some(r=>r.code===code))continue;
  const management=code==='MGT'||code==='5.1'||/klaim biaya staf proyek/i.test(main);
  rows.push({code,name,description:plain(main.replace(/<code[^>]*>[\s\S]*?<\/code>/,'')).slice(0,500),budget,legacyUm:um,legacyRealized:realized,legacyCommitted:Math.max(um,realized),management});
 }
 // Other dossier pages present their history as a table. A missing RAB is
 // represented by null, never by the prior UM amount or a fabricated ceiling.
 for(const match of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)){
  const cells=[...match[1].matchAll(/<(?:td|th)\b[^>]*>([\s\S]*?)<\/(?:td|th)>/g)].map(m=>m[1]);
  const code=plain(cells[0]?.match(/<code[^>]*>([\s\S]*?)<\/code>/)?.[1]);
  if(!code||rows.some(r=>r.code===code)||cells.length<8)continue;
  const name=plain(cells[1]),hasBudget=cells.length>=10,budget=hasBudget?rupiah(cells[4]):null;
  const um=rupiah(cells[hasBudget?5:3])??0,realized=rupiah(cells[hasBudget?6:4])??0;
  rows.push({code,name,description:name,budget,legacyUm:um,legacyRealized:realized,legacyCommitted:Math.max(um,realized),management:/^(?:II|MGT)$/.test(code)||/^gaji tim/i.test(name)});
 }
 return rows;
}
export async function projectSource(env,u,projectId){
 const project=advanceProjects.find(p=>p.id===projectId);if(!project)fail(400,'Pilih proyek yang tersedia.');
 if(projectId===jpikId){
  if(!jpikAccess(u))fail(403,'Akses proyek terbatas.');
  return {...project,activities:jpikBudget(),archive:[],asOf:new Date().toISOString()};
 }
 const configured=projectId==='APRIL'?await loadBudget(env):null;
 if(!project.slug&&!configured)return {...project,activities:[],unconfigured:true};
 if(!env.FINANCE)fail(503,'Sumber anggaran proyek belum tersambung.');
 // Deliberately return only activity codes, approved ceilings and commitment
 // totals to the three authorized applicants. No bank ledger or other staff data.
 let activities;
 if(configured){
  activities=configured.activities.map(activity=>{
   const lines=configured.activityDetails?.[activity.code]||[];
   const total=lines.reduce((sum,line)=>sum+line.quantity*line.times*line.days*line.rate,0);
   return {...activity,detailLines:total===activity.periodBudget?lines:[]};
  });
  activities.push({
   code:aprilServicesAdvanceCode,
   name:'Dana Jasa APRIL',
   budget:Math.min(configured.servicesTotal,aprilServiceReceipt.amount),
   management:true,
   advanceEligible:true,
   legacyUm:0,legacyRealized:0,legacyCommitted:0
  });
 }
 else {const response=await env.FINANCE.fetch(new Request(env.APP_ORIGIN+project.url,{headers:{'x-yg-finance-user':env.ADMIN_EMAIL||u.email,'oai-authenticated-user-email':env.ADMIN_EMAIL||u.email,'oai-authenticated-user-id':u.id}}));
 if(!response.ok)fail(503,'Rincian anggaran proyek belum dapat dibaca.');activities=parseProjectActivities(await response.text());}
 const source={...project,...(configured?{liveBudget:true,budgetSummary:{version:configured.version,servicesTotal:configured.servicesTotal,annualActivitiesTotal:configured.annualActivitiesTotal,periodTotal:configured.periodTotal,contractStart:configured.contractStart,contractEnd:configured.contractEnd,periodStart:configured.periodStart,periodEnd:configured.periodEnd}}:{}),activities,unconfigured:!activities.length,missingBudget:!activities.length||activities.some(a=>a.budget===null),asOf:new Date().toISOString()};
 const archiveResponse=await env.FINANCE.fetch(new Request(env.APP_ORIGIN+'/finance/api/requests',{headers:{'x-yg-finance-user':env.ADMIN_EMAIL||u.email,'oai-authenticated-user-email':env.ADMIN_EMAIL||u.email,'oai-authenticated-user-id':u.id}}));
 if(!archiveResponse.ok)fail(503,'Arsip UM belum dapat disinkronkan. Muat ulang sebelum mengajukan.');
 const archiveData=await archiveResponse.json();if(!Array.isArray(archiveData.requests))fail(503,'Format arsip UM belum dapat disinkronkan.');
 if(archiveData.requests.some(r=>r.id?.startsWith('UM-WORKFLOW-'))){
  const live=(await env.DB.prepare('SELECT id,legacy_id,payload,report,status FROM yg_advance_requests').all()).results;
  const clean=stripWorkflowArchive(source,archiveData.requests,live);return syncArchive(clean.source,clean.records);
 }
 return syncArchive(source,archiveData.requests);
}
export const reservedStatus=s=>!['draft','returned','cancelled'].includes(s);
export function projectCommitments(source,requests,excludeId){
 return {...source,activities:source.activities.map(a=>{
  let extra=0,draft=0,pending=a.archivePending||0,disbursed=0,reported=0,reportDraft=0,outstanding=a.archiveOutstanding||0;
  for(const request of requests){if(request.id===excludeId||request.status==='cancelled')continue;const p=typeof request.payload==='string'?JSON.parse(request.payload):request.payload;
   const legacy=p.legacy,allocations=legacy?archiveAllocations(source,{...legacy,code:legacy.code,project:legacy.project}):p.allocations;
   if(!legacy&&p.project_id!==source.id)continue;
   if(legacy&&!source.archive?.some(r=>r.id===legacy.id))continue;
   const jpik=source.id===jpikId&&!legacy;
   const allocation=allocations?.find(x=>x.code===a.code)??(jpik?{amount:0}:null);if(!allocation)continue;
   const report=typeof request.report==='string'?JSON.parse(request.report):request.report;
   const value=report?(!jpik&&allocations.length===1?report.total:(report.items||[]).filter(i=>i.activity_code===a.code).reduce((n,i)=>n+i.subtotal,0)):0;
   if(report){
    if(['pjum_submitted','pjum_checked','settlement','closed'].includes(request.status)){
     if(jpik)extra+=Math.max(0,value-allocation.amount);
     const existing=legacy?source.archive.find(r=>r.id===legacy.id)?.reported||0:0,delta=Math.max(0,(value||0)-existing);reported+=delta;if(legacy)outstanding=Math.max(0,outstanding-delta);
    }else reportDraft+=value||0;
   }
   if(legacy)continue;
   if(['draft','returned'].includes(request.status))draft+=allocation.amount;
   else if(['submitted','checked','approved'].includes(request.status))pending+=allocation.amount;
   else {disbursed+=allocation.amount;if(request.status!=='closed')outstanding+=Math.max(0,allocation.amount-(['pjum_submitted','pjum_checked','settlement'].includes(request.status)?value||0:0));}
  }
  return {...a,draft,pending,disbursed,reported:(a.legacyRealized||0)+reported,reportDraft,outstanding,remaining:source.closed?0:a.budget===null?null:Math.max(0,a.budget-a.legacyCommitted-pending-disbursed-extra)};
 })};
}
export async function linkAdvanceProject(env,u,data){
 if(!data.project_id)return data;
 const source=await projectSource(env,u,data.project_id);data.project=source.name;if(source.closed)fail(400,'Proyek sudah ditutup dan tidak menerima pengajuan UM baru.');
 if(source.unconfigured){data.allocations=[];return data;}
 if(source.id===jpikId){
  if(!jpikPic(u))fail(403,'Pengajuan JPIK GCI dilakukan oleh Zamharir.');
  const selected=[...new Set(data.items.map(i=>i.activity_code))].sort();
  if(!['GCI-A','GCI-B','GCI-C','GCI-A,GCI-B','GCI-A,GCI-B,GCI-C'].includes(selected.join(',')))
   fail(400,'Pilih A, B, C, A + B atau A + B + C.');
  for(const code of selected){
   const group=source.activities.find(a=>a.code===code);
   if(!group||data.items.filter(i=>i.activity_code===code).reduce((s,i)=>s+i.subtotal,0)>group.budget)
    fail(400,'Nilai melampaui pagu '+code+'.');
  }
 }
 const amounts=new Map();for(const item of data.items){if(!item.activity_code)fail(400,'Pilih kode kegiatan untuk setiap baris biaya.');amounts.set(item.activity_code,(amounts.get(item.activity_code)||0)+item.subtotal);}
 data.allocations=[...amounts].map(([code,amount])=>{
  const row=source.activities.find(a=>a.code===code)||(source.missingBudget?{name:data.activity,budget:null,legacyCommitted:0}:null);if(!row||(row.management&&!row.advanceEligible))fail(400,'Pos kegiatan tidak tersedia untuk UM. Biaya staf diajukan melalui pengajuan gaji.');
  return {code,name:row.name,amount,budget:row.budget,legacyCommitted:row.legacyCommitted+(row.archivePending||0)};
 });
 return data;
}

// Reserve each group's larger amount, without changing the original UM allocation.
export function checkJpikCommitment(source,others,payload,report){
 const groups=projectCommitments(source,others).activities;
 const items=report?.items||[];
 if(items.some(i=>!groups.some(g=>g.code===i.activity_code)))fail(400,'Pilih paket A, B atau C untuk setiap rincian PJUM JPIK.');
 for(const g of groups){
  const advance=payload.allocations.find(a=>a.code===g.code)?.amount||0;
  const actual=items.filter(i=>i.activity_code===g.code).reduce((s,i)=>s+i.subtotal,0);
  if(Math.max(advance,actual)>g.remaining)fail(409,'Sisa pagu '+g.code+' tidak cukup. Periksa UM dan PJUM lain.');
 }
}
