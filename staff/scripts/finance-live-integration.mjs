import {applyCompactFinanceSummary} from './finance-compact-summary.mjs';
import {readdir,readFile,writeFile,copyFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {integrateFinance,externalArchive} from '../src/finance-integration.mjs';

export function workflowArchiveRows(archive,workflows){
 return integrateFinance(archive,workflows,null).records.filter(r=>r.workflowId&&(r.type==='UM'&&r.workflowPaid||r.type==='PJUM'&&r.status==='Disetujui')).map(r=>({
  ...r,submitted_at:r.submittedAt,parent_um_id:r.parentUmId,advance_amount:r.advanceAmount,actual_amount:r.actualAmount,
  document_number:r.documentNumber,document_url:r.documentUrl,document_name:r.documentName,archive_folder_url:r.archiveFolderUrl,
  source_email_id:r.sourceEmailId,evidence_files:JSON.stringify(r.evidenceFiles||[]),
 }));
}
// Replace only the obsolete donor comparison in the generated dashboard.
export async function updateSpmAuditNote(app){
 const outdated=/Agroforestry\s+(?:Rp\s*41\.400\.000|\$?\{[^{}\n]{1,100}\})\s+pada laporan donor,\s+(?:Rp\s*41\.310\.000|\$?\{[^{}\n]{1,100}\})\s+pada PJUM\.\s+Selisih\s+(?:Rp\s*90\.000|\$?\{[^{}\n]{1,100}\})\s+belum direkonsiliasi\./g;
 const note='Agroforestry Rp41.400.000 sesuai GL 2025. Setoran Rp100.000 mencakup sisa UM Rp10.000 dan donasi lembaga Rp90.000.';
 for(const file of await readdir(app,{withFileTypes:true,recursive:true})){
  if(!file.isFile()||!/[.](tsx?|jsx?|json)$/.test(file.name)||file.name.startsWith('gmail-')||file.name==='finance-history.json')continue;
  const path=resolve(file.parentPath||file.path||app,file.name);
  const content=await readFile(path,'utf8');
  const revised=content.replace(outdated,note);
  if(revised!==content)await writeFile(path,revised);
 }
}
// Apply the read model to the generated offline view, never to source mail or statements.
export async function prepareFallback(path,year,rows){
 const omitted=rows.filter(externalArchive).map(row=>row.id);
 const coffee=rows.find(row=>row.id==='PJUM-2025-015B');
 const corrected=coffee&&integrateFinance(rows.filter(r=>r===coffee||r.id===(coffee.parentUmId||coffee.parent_um_id)),[],null)
  .records.find(r=>r.id===coffee.id&&r.auditSplit);
 if(!omitted.length&&!corrected)return;
 const marker='// yg-archive-scope-v1';
 const content=await readFile(path,'utf8');
 if(content.includes(marker))return;
 const name='gmail'+year+'Records';
 const lines=[marker];
 if(omitted.length)lines.push(`for(let i=${name}.length-1;i>=0;i--){if(${JSON.stringify(omitted)}.includes(${name}[i].id))Array.prototype.splice.call(${name},i,1);}`);
 if(corrected)lines.push(`for(const item of ${name})if(item.id==='PJUM-2025-015B')Object.assign(item,{actualAmount:41400000,amount:41400000,advanceAmount:41410000,balance:10000});`);
 await writeFile(path,content+'\n;\n'+lines.join('\n')+'\n');
}
export async function applyLiveFinanceIntegration(root,query){
 const history=JSON.parse(await readFile(resolve(root,'app/finance-history.json'),'utf8'));
 // Validate the same bank dataset shown in the historical reports before it is
 // made available to the live staff service. Never add cash from workflow data.
 const checked=integrateFinance([],[],history);
 if(!checked.coverage.length)throw Error('Register bank terintegrasi tidak tersedia.');
 history.closing=JSON.parse(await readFile(resolve(root,'app/closing-august-2026.json'),'utf8'));
 const snapshot=JSON.stringify(history),hash=createHash('sha256').update(snapshot).digest('hex');
 await query("INSERT INTO finance_settings(setting_key,setting_value) VALUES(?,?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value WHERE COALESCE(json_array_length(finance_settings.setting_value,'$.closing.liveTransfers'),0)<=COALESCE(json_array_length(excluded.setting_value,'$.closing.liveTransfers'),0) AND COALESCE(json_extract(finance_settings.setting_value,'$.closing.transactionCount'),0)<=json_extract(excluded.setting_value,'$.closing.transactionCount') AND COALESCE(json_extract(finance_settings.setting_value,'$.to'),'')<=json_extract(excluded.setting_value,'$.to')",['finance_bank_history_v1',snapshot]);
 await query("INSERT INTO finance_settings(setting_key,setting_value) VALUES(?,?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value",['finance_bank_history_meta_v1',JSON.stringify({hash,asOf:history.to,preparedAt:new Date().toISOString()})]);
 // Preserve the reviewed bank/parent metadata used by the existing Finance
 // dossiers. Those fields are not all stored on the original D1 request rows.
 const sources=[];
 for(const year of [2025,2026]){
  const path=resolve(root,'app/gmail-'+year+'-records.ts');
  const rows=(await import(pathToFileURL(path).href+'?live-finance-source'))['gmail'+year+'Records'];
  if(!Array.isArray(rows)||rows.some(r=>!r.id))throw Error('Arsip sumber Finance tidak valid.');
  await prepareFallback(path,year,rows);
  sources.push(...rows.filter(row=>!externalArchive(row)));
 }
 // Use the same verified submission evidence as the Penabulu project view.
 const expectedPenabulu=new Map([['UM-2026-EMAIL-005',49915000],['UM-2026-EMAIL-025',4000000]]);
 const verifiedPath=resolve(root,'app/verified-pjum-reports.js');
 const verified=await readFile(verifiedPath,'utf8').catch(error=>{if(error.code!=='ENOENT')throw error;});
 if(verified){
  const {reconcileReportedAdvances}=await import(pathToFileURL(verifiedPath).href);
  const reports=reconcileReportedAdvances(sources);
  for(const [parent,amount] of expectedPenabulu){
   const matches=reports.filter(row=>row.type==='PJUM'&&row.parentUmId===parent&&row.submissionVerified===true&&Number(row.actualAmount??row.amount)===amount);
   if(matches.length!==1)continue;
   const report={...matches[0],verifiedProjectSubmission:true};
   const index=sources.findIndex(row=>row.id===report.id);
   if(index<0)sources.push(report);
   else sources[index]=report;
  }
 }
 await query("INSERT INTO finance_settings(setting_key,setting_value) VALUES(?,?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value",['finance_archive_metadata_v1',JSON.stringify(sources)]);
 await copyFile(new URL('../finance-ui/integrated-finance.tsx',import.meta.url),resolve(root,'app/integrated-finance.tsx'));
 await copyFile(new URL('../finance-ui/paired-finance.js',import.meta.url),resolve(root,'app/paired-finance.js'));
 const layoutPath=resolve(root,'app/layout.tsx');let layout=await readFile(layoutPath,'utf8');
 // Remove the duplicate panel from the shared layout. The existing UM/PJUM
 // monitor is the single mount; cashflow and the main summary keep their own views.
 layout=layout.replace(/import IntegratedFinance from ['"]\.\/integrated-finance['"];?\s*/g,'').replace(/<IntegratedFinance\s*\/>/g,'');
 await writeFile(layoutPath,layout);
 const monitorPath=resolve(root,'app/um-monitor-panel.tsx');
 let monitor='';try{monitor=await readFile(monitorPath,'utf8');}catch(e){if(e.code!=='ENOENT')throw e;}
 if(!monitor)throw Error('Existing UM/PJUM monitor missing.');
 const marker='// paired-finance-monitor';
 if(!monitor.includes(marker)){
  if(monitor&&!monitor.includes('// live-finance-monitor'))await writeFile(resolve(root,'app/um-monitor-archive.tsx'),monitor);
  let legacy=false;try{await readFile(resolve(root,'app/um-monitor-archive.tsx'));legacy=true;}catch(e){if(e.code!=='ENOENT')throw e;}
  await writeFile(monitorPath,marker+'\n'+(legacy?"export * from './um-monitor-archive';\n":'')+"import IntegratedFinance from './integrated-finance';\nexport default function UmMonitorPanel(props:any){return <IntegratedFinance {...props} />;}\n");
 }
 await applyCompactFinanceSummary(root);
 await updateSpmAuditNote(resolve(root,'app'));
 console.log('Live UM/PJUM and project cashflow use one validated bank register; cash ledger unchanged.');
}
