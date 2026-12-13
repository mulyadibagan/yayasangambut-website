import {financeOwner,financeDashboardAccess} from './finance-access.mjs';
import {financeProject,readIntegratedFinance} from './finance-integration.mjs';
import {sheetReport} from './finance-sheet.mjs';
import {bankSummary} from './finance-journal.mjs';
import {fail,sha} from './core.mjs';
import {projectEvidence,archiveSummary,parseRestoration} from './restoration.mjs';
const prefix='contract_master:';
const requireValue=(ok,msg)=>{if(!ok)fail(400,msg);};
export function contractInput(v){
 const text=(x,max=180)=>typeof x==='string'?x.trim().slice(0,max+1):'';
 const number=text(v?.number),donor=text(v?.donor),currency=text(v?.currency),url=text(v?.url,1500);
 const start=v?.start,end=v?.end;
 const date=x=>typeof x==='string'&&/^20\d\d-\d\d-\d\d$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
 requireValue(number&&donor&&number.length<=180&&donor.length<=180&&date(start)&&date(end)&&start<=end,'Lengkapi nomor, donor dan tanggal kontrak.');
 requireValue(/^[A-Z]{3}$/.test(currency)&&/^[0-9]{1,13}(\.\d{1,2})?$/.test(String(v.amount))&&Number(v.amount)>0,'Periksa nilai dan mata uang kontrak.');
 const link=URL.parse(url);
 requireValue(url.length<=1500&&link?.protocol==='https:'&&!link.username&&!link.password&&['docs.google.com','drive.google.com'].includes(link.hostname),'Gunakan tautan Drive atau Docs.');
 return {number,donor,currency,amount:String(v.amount),start,end,url:link.href};
}
export async function writeContract(env,user,data,closing){
 if(!financeOwner(user))fail(403,'Akses Direktur diperlukan.');
 const key=data.key;
 requireValue(typeof key==='string'&&closing.projects.some(p=>p.key===key)&&!['RESTO','STAFF','STAFF_PENDING','YG'].includes(key),'Proyek tidak sesuai.');
 const next=contractInput(data.contract),id=prefix+key;
 const old=(await env.DB.prepare('SELECT setting_value FROM finance_settings WHERE setting_key=?').bind(id).first())?.setting_value;
 if(data.revision!==await sha(old||''))fail(409,'Kontrak telah berubah. Muat ulang halaman.');
 const version=crypto.randomUUID(),at=new Date().toISOString();
 const value=JSON.stringify({...next,version,at});
 const write=old?env.DB.prepare('UPDATE finance_settings SET setting_value=? WHERE setting_key=? AND setting_value=?').bind(value,id,old):env.DB.prepare('INSERT OR IGNORE INTO finance_settings(setting_key,setting_value) VALUES(?,?)').bind(id,value);
 const result=await env.DB.batch([write,
  env.DB.prepare("INSERT INTO finance_settings(setting_key,setting_value) SELECT ?,? WHERE changes()=1").bind('contract_version:'+version,JSON.stringify({key,at,actor:user.id,before:old?JSON.parse(old):null,after:next})),
  env.DB.prepare("INSERT INTO audit(actor,action,target,created_at) SELECT ?, 'contract_update', ?, CURRENT_TIMESTAMP WHERE changes()=1").bind(user.id,version)]);
 if(result[0].meta.changes!==1)fail(409,'Perubahan bersamaan. Muat ulang halaman.');
 return {saved:true};
}
export function groupFlows(rows,links){
 const flows=new Map();
 for(const r of rows){
  const id=r.date.slice(0,4)+':'+r.index;
  for(const part of r.parts){
   const key=financeProject(part.key);
   if(!flows.has(key))flows.set(key,[]);
   flows.get(key).push({id,date:r.date,description:r.description,amount:part.amount,status:links.get(id)||'Periksa ID mutasi'});
  }
 }
 return flows;
}
export async function controlReport(env,user,history,raw){
 if(!financeDashboardAccess(user))fail(403,'Akses keuangan diperlukan.');
 const c=history.closing,owner=financeOwner(user);
 const [data,settings]=await Promise.all([
  readIntegratedFinance(env,undefined,{reconcileAdvances:false}),

  env.DB.prepare("SELECT setting_key,setting_value FROM finance_settings WHERE setting_key GLOB 'contract_master:*' OR setting_key='finance_restoration_v1'").all()
 ]);
 const values=new Map(settings.results.map(r=>[r.setting_key,r.setting_value]));
 const source=values.get('finance_restoration_v1');
 const record=source?parseRestoration(source):null;
 const bank=await bankSummary(env,projectEvidence(history,record));
 const flows=groupFlows(sheetReport(c).rows,new Map(bank.links));
 const projects=await Promise.all(c.projects.map(async p=>{
  const id=financeProject(p.key),um=data.projects.find(g=>g.id===id);
  const stored=values.get(prefix+p.key);
  let contract=stored?JSON.parse(stored):null;
  if(p.key==='RESTO'&&values.get('finance_restoration_v1')){
   const r=record;
   contract={amount:String(r.contract),currency:'IDR',number:'PKS Imbo Putui',url:r.docs[0].url};
  }
  return {key:p.key,name:p.name||p.label||p.key,opening:p.opening,balance:p.balance,
   incoming:p.incoming,outgoing:p.outgoing,contract,
   revision:owner&& !['RESTO','YG','STAFF','STAFF_PENDING'].includes(p.key)?await sha(stored||''):null,
   flows:flows.get(id)||[],transfers:c.transfers.filter(t=>[t.to,t.from].includes(p.key)).map(t=>({date:t.date,from:t.from,to:t.to,value:t.value})),
   archive:p.key==='RESTO'&&record?archiveSummary(record):null,
   um:um?.requests?.length?{paid:um.umPaid,approved:um.pjumApproved,pending:um.pjumUnderReview,outstanding:um.outstanding,refund:um.refundVerified}:null};
 }));
 const latest=await env.DB.prepare("SELECT setting_value FROM finance_settings WHERE setting_key='finance_bank_history_v1'").first();
 if(latest?.setting_value!==raw)fail(409,'Register berubah. Muat ulang ringkasan.');
 const {links,...status}=bank;
 return {asOf:c.asOf,allocationDifference:c.difference,bank:status,projects,warnings:data.warnings.map(w=>({id:w.id,reason:w.reason}))};
}
