import {matchReceipts} from './project-receipts.mjs';
import {documentedParts} from './project-tieout.mjs';
// Register and integrated reports use sen. Workbook and workflow lines use rupiah.
const sen=n=>Number.isFinite(n)&&Number.isSafeInteger(Math.round(n*100))?Math.round(n*100):null;
const total=(rows,key)=>rows.reduce((n,r)=>n+r[key],0);
const clean=v=>String(v??'').trim().toUpperCase();
const single=v=>/^[A-Z0-9]+(?:[._-][A-Z0-9]+)*$/.test(clean(v))?clean(v):'';
const parse=v=>typeof v==='string'?JSON.parse(v):v;
// Keep correspondence in the archive database, outside the financial request list.
export function isProjectReply(r){
 return /^MAIL-/i.test(r.id)&&/^Penabulu(?:\s|$)/i.test(r.project)&&
  ['UM','PJUM'].includes(r.type)&&/^\s*re\s*:/i.test(r.title)&&!r.workflowId&&
  Number(r.amount)===0&&![r.actualAmount,r.advanceAmount,r.bankAmount].some(v=>Number(v));
}
const unknown='?';

export function activitySummary({project,activities,config={},requests,records,workflows,queue,claimIds,withReceipts=false,splitPaid=[],projectId=project.key}){
 const map=new Map(),warnings=new Set(),documents=[];
 function line(code,name='',budget=null){
  code=clean(code)||unknown;
  if(!map.has(code))map.set(code,{code,name:code===unknown?'Belum terpetakan':name,budget,reported:0,review:0,pending:0,reserved:0});
  return map.get(code);
 }
 for(const a of activities){
  if(!clean(a.code)||map.has(clean(a.code)))continue;
  line(a.code,a.name,sen(a.budget));
 }
 const sources=new Map(records.map(r=>[r.id,r]));
 const byId=new Map(workflows.map(r=>[r.id,r]));
 const byParent=new Map(workflows.map(r=>[r.legacy_id||'UM-WORKFLOW-'+r.id,r]));
 const paid=new Set(),seen=new Set();
 function proof(src,parent){
  const wf=byParent.get(parent);
  const link=src?.documentUrl||src?.document_url;
  const url=typeof link==='string'&&/^(?:https:\/\/(?:drive|docs)\.google\.com\/|\/finance\/)/.test(link)?link:wf?'/finance/advances?view=um&id='+encodeURIComponent(wf.id):'';
  return {label:src?.documentNumber||src?.document_number||'PJUM',url};
 }
 const receipts=new Map();
 function detail(src,parent,amount,only){
  if(!withReceipts)return;
  const wf=src?.workflowId?byId.get(src.workflowId):only?byParent.get(parent):null;
  if(!wf||sen(wf.actual)!==amount||!wf.report||!['pjum_submitted','pjum_checked','settlement','closed'].includes(wf.status))return;
  if(receipts.has(wf.id)){receipts.set(wf.id,null);return;}
  try{
   const report=parse(wf.report);
   if(report.total!=null&&sen(report.total)!==amount)return;
   const entry={id:wf.id,items:report.items,groups:[]};
   receipts.set(wf.id,entry);
   return entry;
  }catch{return;}
 }
 function distribute(kind,amount,parts,review=false,ref=null,entry=null){
  if(!parts.length||parts.some(p=>p.amount==null||p.amount<0)||total(parts,'amount')!==amount){
   warnings.add('Rincian tidak cocok dengan nominal dokumen.');
   parts=[{code:unknown,amount}];
  }
  for(const p of parts){
   if(!p.amount)continue;
   const key=clean(p.code);
   const target=config.aliases?.[key];
   const r=line(target&&map.has(target)?target:key,p.name);
   r[kind]+=p.amount;
   if(ref){
    const docs=r.proofs??=[];
    const prior=docs.find(x=>x.url===ref.url&&x.label===ref.label);
    if(prior)prior.amount+=p.amount;else docs.push({...ref,amount:p.amount});
    if(entry){
     const proof=docs.find(x=>x.url===ref.url&&x.label===ref.label);
     if(!entry.groups.some(g=>g.proof===proof))entry.groups.push({code:r.code,proof});
    }
   }
   if(review)r.review+=p.amount;
  }
 }
 function split(items,rule){
  return items.map(i=>({code:clean(i.activity_code)||(rule?.descriptions?.includes(i.description)?rule.defaultCode:unknown),amount:sen(i.subtotal)}));
 }
 // Project-specific links also cover a shared UM whose parent is outside this project.
 // Route only its individual reports. Never charge the combined advance.
 for(const [id,[parent,code]] of Object.entries(config.links||{})){
  const src=sources.get(id);
  if(!src||src.type!=='PJUM'||src.archiveCopyOf||['Ditolak','Dibatalkan','Draf'].includes(src.status))continue;
  if(src.parentUmId&&src.parentUmId!==parent){
   warnings.add('Tautan UM berubah. Periksa kembali pemetaan laporan.');continue;
  }
  const amount=sen(src.actualAmount??src.amount);
  if(!amount||amount<0||!map.has(code))continue;
  const approved=['Disetujui','Selesai','Ditutup'].includes(src.status);
  if(!approved&&!src.verifiedProjectSubmission)continue;
  distribute('reported',amount,[{code,amount}],!approved,proof(src,parent),detail(src,parent,amount,false));
  seen.add(id);
 }
 for(const um of requests){
  const wf=byParent.get(um.id);
  if(um.paid&&wf)paid.add(wf.id);
  const meta=sources.get(um.id);
  for(const r of um.reports){
   if(!r.submitted||r.amount<=0||seen.has(r.id))continue;
   seen.add(r.id);
   const evidence=config.reports?.[r.id];
   const source=sources.get(r.id);
   const report=source?.workflowId&&parse(byId.get(source.workflowId)?.report);
   let parts;
   if(report?.items?.some(i=>i.activity_code))parts=split(report.items);
   else if(evidence?.um===um.id)parts=Object.entries(evidence.parts).map(([code,v])=>({code,amount:sen(v)}));
   else{
    const codes=new Set((parse(wf?.payload)?.allocations||[]).map(a=>a.code));
    const code=single(source?.code)||single(meta?.code)||(codes.size===1?[...codes][0]:unknown);
    parts=[{code,amount:r.amount}];
   }
   if(!evidence&&parts.length&&parts.every(p=>!clean(p.code)||p.code===unknown)){
    parts=documentedParts(projectId,um,r,map)??parts;
   }
   distribute('reported',r.amount,parts,!r.approved,proof(source,um.id),detail(source,um.id,r.amount,um.reports.length===1));
  }
 }
 for(const entry of receipts.values()){
  if(!entry)continue;
  for(const {proof} of entry.groups){
   const report='/finance/advances?id='+encodeURIComponent(entry.id);
   if(proof.url!==report)proof.report=report;
  }
  matchReceipts(entry.groups,entry.items,config.aliases);
 }
 let historical=false;
 if(config.historical){
  if(!seen.size){
   for(const [code,value] of Object.entries(config.historical)){
    if(map.has(code)&&sen(value)>0)line(code).reported=sen(value);
   }
   historical=true;
  }else warnings.add('PJUM tersedia. Laporan historis tidak ditambahkan. Periksa cakupan periode.');
 }
 let claims=0;
 for(const step of ['review','director','ready']){
  for(const item of queue[step].items){
   const key=item.kind+':'+item.id;
   if(seen.has(key))continue;
   seen.add(key);
   if(item.kind==='KPB'){
    if(claimIds.has(item.id))claims+=sen(item.amount);
    continue;
   }
   const wf=byId.get(item.id);
   if(!wf||paid.has(wf.id))continue;
   const data=parse(wf.payload);
   if(!data||![projectId,project.key].includes(data.project_id))continue;
   const rule=config.pending?.[wf.legacy_id];
   const parts=data.allocations?.length?data.allocations.map(a=>({code:a.code,name:a.name,amount:sen(a.amount)})):split(data.items||[],rule);
   distribute('pending',sen(item.amount),parts,false,{label:item.number||'UM',url:'/finance/advances?view=um&id='+encodeURIComponent(wf.id)});
   documents.push({id:wf.id,step,number:item.number||item.title,amount:sen(item.amount)});
  }
 }
 // This cash already left the bank. Reserve the budget only until a report arrives.
 for(const item of splitPaid){
  const wf=byId.get(item.id);
  if(!wf||item.project!==projectId||seen.has('reserved:'+item.id))continue;
  seen.add('reserved:'+item.id);
  const parent=wf.legacy_id||'UM-WORKFLOW-'+wf.id;
  if(requests.some(u=>u.id===parent&&u.reports.some(r=>r.submitted&&r.amount>0)))continue;
  const data=parse(wf.payload);
  const parts=data.allocations?.length?data.allocations.map(a=>({code:a.code,amount:sen(a.amount)})):split(data.items||[],config.pending?.[wf.legacy_id]);
  distribute('reserved',sen(item.amount),parts,false,{label:item.number||'UM',url:'/finance/advances?view=um&id='+encodeURIComponent(wf.id)});
 }
 const rows=[...map.values()];
 const pending=total(rows,'pending'),reported=total(rows,'reported'),review=total(rows,'review');
 const unavailable=!!config.noReport&&!reported;
 const complete=rows.length>0&&rows.every(r=>r.budget!=null);
 if(!complete)warnings.add('Pagu atau kode belum lengkap. Persentase total belum tersedia.');
 if(map.has(unknown))warnings.add('Biaya tanpa rincian kode ditampilkan sekali di baris Belum terpetakan.');
 if(queue.verify)warnings.add('Ada transaksi ambigu di antrean Finance. Periksa sebelum pencairan.');
 if(config.note){
  // The private donor note predates the split in GL_2025. Only update it
  // when this report is included and agrees with the audited realization.
  const id='PJUM-2025-015B';
  const old='Agroforestry Rp41.400.000 pada laporan donor, Rp41.310.000 pada PJUM. Selisih Rp90.000 belum direkonsiliasi.';
  const src=sources.get(id);
  const matched=seen.has(id)&&(config.links?.[id]
   ? sen(src?.actualAmount??src?.amount)===4140000000
   : requests.some(um=>um.reports.some(r=>r.id===id&&r.submitted&&r.amount===4140000000)));
  const note=matched?config.note.replace(old,'Agroforestry Rp41.400.000 sesuai GL 2025. Setoran Rp100.000 terdiri dari pengembalian UM Rp10.000 dan donasi lembaga Rp90.000.'):config.note;
  warnings.add(note);
 }
 for(const r of rows)if(r.budget!=null&&r.reported>r.budget)warnings.add("Realisasi melebihi pagu kode "+r.code+".");
 const existing=project.fundingPosition?.outstanding??0;
 const projected=project.balance-pending-claims;
 // A previously booked advance is already included in the register balance.
 const outstanding=Math.max(0,-project.balance,project.funds?.advance??0);
 const extra=Math.max(0,-projected-outstanding);
 const debt=existing+outstanding;
 return {reserved:total(rows,'reserved'),historical,unavailable,key:project.key,balance:project.balance,rows,reported,review,pending,claims,documents,projected,
  budget:complete?total(rows,'budget'):null,extra,debt,after:debt+extra,warnings:[...warnings],
  source:config.source||null,url:config.url||null};
}
