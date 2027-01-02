import {readIntegratedFinance} from './finance-integration.mjs';
import {officialClaimSQL} from './report-archive.mjs';

const norm=s=>String(s||'').trim().toUpperCase();
export const linkKey='finance_riena_documents_v1';
export async function registry(env){
 const all=async sql=>(await env.DB.prepare(sql).all()).results;
 const rows=[];
 function add(type,id,number,url,alias,description=''){
  if(!id||!number)return;
  rows.push({id:type+':'+id,key:type+':'+norm(number),alias:alias?type+':'+norm(alias):null,
    label:type+' '+number,url,description});
 }
 const data=await readIntegratedFinance(env);
 for(const r of data.records){
  if(!['UM','PJUM'].includes(r.type)||r.archiveCopyOf||/^MAIL-/i.test(r.id)&&!r.parentUmId||r.type==='PJUM'&&!r.parentUmId)continue;
  add(r.type,r.id,r.documentNumber||r.id,r.workflowId?'/finance/advances?id='+encodeURIComponent(r.workflowId):'/finance/#status-um',r.workflowId,r.title);
 }
 for(const r of await all('SELECT c.id,'+officialClaimSQL('c')+' AS num,c.title FROM yg_expense_claims c WHERE c.claim_number IS NOT NULL'))
  add('KPB',r.id,r.num,'/finance/advances/claims/'+encodeURIComponent(r.id)+'#rincian',null,r.title);
 for(const r of await all('SELECT id,number FROM yg_invoices'))add('INVOICE',r.id,r.number,'/finance/invoices');
 for(const r of await all('SELECT id,form_meta FROM yg_payroll_requests'))add('GAJI',r.id,JSON.parse(r.form_meta||'{}')?.number,'/finance/payroll?id='+encodeURIComponent(r.id),r.id);
 for(const row of await all("SELECT setting_value FROM finance_settings WHERE setting_key GLOB 'fpar_draft:*'")){
  const r=JSON.parse(row.setting_value);
  add('PD',r.id,r.number,'/finance/journal?view=fpar&id='+encodeURIComponent(r.id));
 }
 for(const row of await all('SELECT id,seq,payload FROM yg_donations WHERE payload IS NOT NULL')){
  const d=JSON.parse(row.payload);
  if(d?.date&&d.donor&&d.amount)add('DONASI',row.id,String(row.seq),'/finance/donations',d.date+' '+d.donor+' '+d.amount,d.date+' · '+d.donor);
 }
 return rows;
}
function unique(docs,key){
 const found=docs.filter(d=>d.key===key||d.alias===key);
 return found.length===1?found[0]:null;
}
export function exact(title,docs){
 const s=norm(title), tokens=[...s.matchAll(/\b(?:[0-9]+|(?:GJ|PD)-[A-F0-9]{8})\/YG[-_][A-Z0-9_-]+\/(?:\d{2}\/)?(?:20\d{2}|\d{2})\b/g)];
 const claims=[...s.matchAll(/\bKPB\s+(\d{2}\/20\d{2})\b/g)];
 if(tokens.length+claims.length!==1)return [];
 const types=['UM','PJUM','INVOICE','KPB'].filter(t=>new RegExp('\\b'+t+'\\b').test(s));
 if(types.length>1)return [];
 const num=tokens[0]?.[0]||claims[0][1];
 const type=num.startsWith('GJ-')?'GAJI':num.startsWith('PD-')?'PD':types[0];
 if(!type||claims.length&&(s.match(/\bKPB\b/g)||[]).length!==1)return [];
 const doc=unique(docs,type+':'+num);
 return doc?[doc]:[];
}
export function resolve(records,docs,links={}){
 const groups=new Map();
 for(const r of new Map(records.map(r=>[r.id,r])).values()){
  const saved=links[r.id];
  let targets=saved?saved.targets.map(t=>docs.find(d=>d.id===t.id&&d.key===t.key)):exact(r.title,docs);
  if(targets.some(d=>!d))targets=[];
  const key=targets.length?targets.map(d=>d.id).sort().join('|'):'?'+norm(r.title.replace(/^(?:(?:re|fw|fwd):\s*)+/i,''));
  if(!groups.has(key))groups.set(key,{targets,items:[]});
  groups.get(key).items.push(r);
 }
 return [...groups.values()].sort((a,b)=>Number(!a.targets.length)-Number(!b.targets.length));
}
export function review(input,records,docs,links,at){
 const result={...links},known=new Set(records.map(r=>r.id));
 for(const line of input.trim().split(/\r?\n/)){
  const [keys,...ids]=line.trim().split(/\s+/);
  const targets=keys.split('|').map(k=>unique(docs,norm(k.replaceAll('~',' '))));
  if(!ids.length||targets.some(t=>!t)||new Set(targets.map(t=>t.id)).size!==targets.length)throw Error('UNKNOWN');
  for(const id of ids){
   if(!known.has(id)||!/^[a-f0-9]{12,32}$/i.test(id))throw Error('UNKNOWN');
   const ref=targets.map(({id,key})=>({id,key}));
   if(result[id]&&JSON.stringify(result[id].targets)!==JSON.stringify(ref))throw Error('CONFLICT');
   result[id]??={targets:ref,at};
  }
 }
 return result;
}
export async function saveReview(env,input,records,docs,raw){
 const links=review(input,records,docs,JSON.parse(raw||'{}'),new Date().toISOString());
 const saved=await env.DB.prepare('INSERT INTO finance_settings(setting_key,setting_value) VALUES (?,?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value WHERE finance_settings.setting_value=? AND excluded.setting_value<>finance_settings.setting_value').bind(linkKey,JSON.stringify(links),raw??'').run();
 if(!saved.meta.changes&&raw!==JSON.stringify(links))throw Error('STALE');
}
