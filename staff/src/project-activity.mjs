// Register and integrated reports use sen. Workbook and workflow lines use rupiah.
const sen=n=>Number.isFinite(n)&&Number.isSafeInteger(Math.round(n*100))?Math.round(n*100):null;
const total=(rows,key)=>rows.reduce((n,r)=>n+r[key],0);
const clean=v=>String(v??'').trim().toUpperCase();
const single=v=>/^[A-Z0-9]+(?:[._-][A-Z0-9]+)*$/.test(clean(v))?clean(v):'';
const parse=v=>typeof v==='string'?JSON.parse(v):v;
const unknown='?';

export function activitySummary({project,activities,config={},requests,records,workflows,queue,claimIds,projectId=project.key}){
 const map=new Map(),warnings=new Set(),documents=[];
 function line(code,name='',budget=null){
  code=clean(code)||unknown;
  if(!map.has(code))map.set(code,{code,name:code===unknown?'Belum terpetakan':name,budget,reported:0,review:0,pending:0});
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
 function distribute(kind,amount,parts,review=false){
  if(!parts.length||parts.some(p=>p.amount==null||p.amount<0)||total(parts,'amount')!==amount){
   warnings.add('Rincian tidak cocok dengan nominal dokumen.');
   parts=[{code:unknown,amount}];
  }
  for(const p of parts){
   if(!p.amount)continue;
   const r=line(p.code,p.name);
   r[kind]+=p.amount;
   if(review)r.review+=p.amount;
  }
 }
 function split(items,rule){
  return items.map(i=>({code:clean(i.activity_code)||(rule?.descriptions?.includes(i.description)?rule.defaultCode:unknown),amount:sen(i.subtotal)}));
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
   distribute('reported',r.amount,parts,!r.approved);
  }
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
   distribute('pending',sen(item.amount),parts);
   documents.push({id:wf.id,step,number:item.number||item.title,amount:sen(item.amount)});
  }
 }
 const rows=[...map.values()];
 const pending=total(rows,'pending'),reported=total(rows,'reported'),review=total(rows,'review');
 const complete=rows.length>0&&rows.every(r=>r.budget!=null);
 if(!complete)warnings.add('Pagu atau kode belum lengkap. Persentase total belum tersedia.');
 if(map.has(unknown))warnings.add('Biaya tanpa rincian kode ditampilkan sekali di baris Belum terpetakan.');
 if(queue.verify)warnings.add('Ada transaksi ambigu di antrean Finance. Periksa sebelum pencairan.');
 const existing=project.fundingPosition?.outstanding??0;
 const projected=project.balance-pending-claims;
 // A previously booked advance is already included in the register balance.
 const extra=Math.max(0,-projected)-Math.max(0,-project.balance);
 const debt=existing+Math.max(0,-project.balance);
 return {key:project.key,balance:project.balance,rows,reported,review,pending,claims,documents,projected,
  budget:complete?total(rows,'budget'):null,extra,debt,after:debt+extra,warnings:[...warnings],
  source:config.source||null,url:config.url||null};
}
