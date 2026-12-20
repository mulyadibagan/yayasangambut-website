import {installRestoration} from './finance-restoration.mjs';
import {applyProjectClose,closeProjects} from './finance-project-close.mjs';
import {donationDocumentsQuery,receiptEvidence} from '../src/donation-bank-documents.mjs';
import {applyDonationSalary} from './finance-donation-salary.mjs';
import {workflowArchiveRows,applyLiveFinanceIntegration} from './finance-live-integration.mjs';
import {applyAdvanceArchiveDisplay} from './finance-advance-archive-display.mjs';
import {installAdvanceArchive} from './finance-advance-archive.mjs';
// Finance source and historical data are encrypted at rest in this public repository.
// Decrypt only on the protected production runner; never copy into public website assets.
import {readFile,writeFile,mkdir,copyFile,readdir} from 'node:fs/promises';
import {createDecipheriv,createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {applyPrivateBankUpdates} from './finance-bank-updates.mjs';
import {applyPrivateSourceUpdates} from './finance-private-source-updates.mjs';
import {applyPrivateReconciliationUpdates} from './finance-reconciliation-updates.mjs';
import {applyAvailableCashDisplay} from './finance-available-display.mjs';
import {applyAdvanceBreakdown} from './finance-advance-display.mjs';
import {applyTerminDisplay} from './finance-termin-display.mjs';
import {applyPayrollBridge} from './finance-payroll-bridge.mjs';
import {applyFinanceReactShell} from './finance-react-shell.mjs';
import {applyUmReturnIntegration} from './finance-um-return-display.mjs';
import {applySpmJointAdvance} from './finance-spm-joint-advance.mjs';
import {applyReviewDisplay} from './finance-review-display.mjs';
import {applyFinancePresentation} from './finance-presentation.mjs';
const root=resolve('finance-runtime');
const key=Buffer.from(process.env.PRIVATE_FINANCE_ARCHIVE_KEY||'','hex');
if(key.length!==32)throw Error('PRIVATE_FINANCE_ARCHIVE_KEY is not configured.');
const data=await readFile('imports/finance-private.enc');
const decipher=createDecipheriv('aes-256-gcm',key,data.subarray(0,12));decipher.setAuthTag(data.subarray(12,28));
const archive=Buffer.concat([decipher.update(data.subarray(28)),decipher.final()]);
await mkdir(root,{recursive:true,mode:0o700});
const extracted=spawnSync('tar',['-xzf','-','-C',root],{input:archive});
if(extracted.status!==0)throw Error('Cannot extract private finance archive.');
function run(cmd,args,cwd=root){const r=spawnSync(cmd,args,{cwd,stdio:'inherit',env:{...process.env,CI:'true',WRANGLER_SEND_METRICS:'false'}});if(r.status!==0)throw Error('Finance preparation failed: '+cmd);}
run('npm',['ci','--ignore-scripts']);
const account=process.env.CLOUDFLARE_ACCOUNT_ID,database=process.env.STAFF_D1_DATABASE_ID;
if(!/^[a-f0-9]{32}$/i.test(account||'')||!/^[-a-f0-9]{36}$/i.test(database||''))throw Error('Invalid account or database configuration.');
const base=`https://api.cloudflare.com/client/v4/accounts/${account}`;
async function cf(path,init={}){const r=await fetch(base+path,{...init,headers:{Authorization:'Bearer '+process.env.CLOUDFLARE_API_TOKEN,...init.headers}});const body=await r.json();if(!r.ok||!body.success)throw Error('Finance Cloudflare operation failed ('+r.status+'): '+JSON.stringify(body.errors));return body.result;}
const db=await cf('/d1/database/'+database);if(db.name!=='yg-staff')throw Error('Wrong finance database.');
const query=async(sql,params=[])=>cf(`/d1/database/${database}/query`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sql,params})});
const previousBuildCheck=await query("SELECT setting_value FROM finance_settings WHERE setting_key=?",['private_build_check_context']);
if(previousBuildCheck[0].results.length){
 const stored=JSON.parse(previousBuildCheck[0].results[0].setting_value);
 const first=String(stored.response||'').split('\n')[0];
 const safe=new Set('error typeerror referenceerror rangeerror syntaxerror the this that it its to of in at as on with an a was were is are be been being does did do can cannot could should will not enable enabled disable disabled workerd worker workers cloudflare miniflare vinext export exports exported default object entry entrypoint handler handlers fetch have has available supported support provide return defined initialized initialized expected implement implemented loaded requested responded property accessed called proxy event rpc scope context browser api node compatibility flag flags local remote development production mock testing migration test check source file module environment config configuration running run execute executed runtime generated synthetic request response bind binding bindings wait until network externally external service services allowed permitted forbidden rejected configuration internal server resource permission origin account limit exceeds exceeded operation operations restrictions prohibited cancelled placeholder recognized accessible receive received anything outside active incoming connection dispatch attempt trying unknown starting resolved specified skipped cancelled paused disposed instance instances request handled handle found missing timed out available proper class method script stale mismatch date format global state stateful unpredictable hot reload initial endpoint storage database table routing routes data app import invalid content extension key cache private content guard verification credentials read write path hostname unsupported require requires failure failed mode ignored configured supported initialization startup sockets blocked connect connected establish Vite RSC SSR build asset assets manifest initialize script dependency security token authorized access session route headers timeout expired'.toLowerCase().split(' '));
 const classification=first.split(/([A-Za-z_-]+)/).map((part,index)=>index%2===1?safe.has(part.toLowerCase())?part.toLowerCase():'_':part.replace(/[^ ,.:;()'"?-]/g,'')).join('');
 const frames=String(stored.response||'').split('\n').slice(1).map(line=>{const file=line.match(/([a-z-]+\.worker\.[cm]?js):(\d+):(\d+)/i);return file&&/^(?:entry|runner|runner-worker|proxy|router|assets|asset|asset-worker|router-worker|functions|index|dev-control|middleware|ssr|rsc)\.worker\.[cm]?js$/.test(file[1])?file.slice(1).join(':'):null;}).filter(Boolean);
 console.log('Previous private integration failure:',JSON.stringify({classification,frames}));
}
await query('CREATE TABLE IF NOT EXISTS yg_finance_migrations (id TEXT PRIMARY KEY, source_hash TEXT NOT NULL, completed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)');
const snapshot=await readFile(root+'/private/database.json');
const tables=JSON.parse(snapshot),digest=createHash('sha256').update(snapshot).digest('hex');
const old=await query('SELECT source_hash FROM yg_finance_migrations WHERE id=?',['finance-2026-10-15']);
if(!old[0].results.length){
 const numeric=new Set(['amount','balance','advance_amount','actual_amount','size_bytes','line_item_no','email_ts','confidence']);
 const primary={finance_settings:'setting_key',finance_email_links:'source_message_id',finance_email_candidates:'message_id'};
 for(const [table,{columns,rows}] of Object.entries(tables)){
  if(!/^finance_[a-z_]+$/.test(table)||columns.some(c=>!/^[_a-z]+$/.test(c)))throw Error('Invalid migration identifier.');
  const key=primary[table]||'id';
  const definitions=columns.map(c=>`"${c}" ${c===key?(['finance_audit','finance_notifications'].includes(table)?'INTEGER PRIMARY KEY AUTOINCREMENT':'TEXT PRIMARY KEY'):numeric.has(c)?'REAL':['created_at','updated_at'].includes(c)?'TEXT DEFAULT CURRENT_TIMESTAMP':'TEXT'}`);
  await query(`CREATE TABLE IF NOT EXISTS "${table}" (${definitions.join(',')})`);
  const current=await query(`SELECT * FROM "${table}"`);
  const normalized=row=>JSON.stringify(columns.map(c=>row[c]??null));
  const existing=new Set(current[0].results.map(normalized));
  for(const row of rows)if(!existing.has(normalized(row)))await query(`INSERT OR IGNORE INTO "${table}" (${columns.map(c=>'"'+c+'"').join(',')}) VALUES (${columns.map(()=>'?').join(',')})`,columns.map(c=>row[c]??null));
  const count=await query(`SELECT COUNT(*) AS count FROM "${table}"`);
  if(Number(count[0].results[0].count)!==rows.length)throw Error('Finance row count mismatch: '+table);
  const verified=await query(`SELECT * FROM "${table}"`),verifiedRows=new Set(verified[0].results.map(normalized));
  if(rows.some(row=>!verifiedRows.has(normalized(row))))throw Error('Finance values mismatch: '+table);
 }
 await query('CREATE UNIQUE INDEX IF NOT EXISTS finance_evidence_source_file_unique ON finance_evidence_registry(source_message_id,file_id)');
 await query('CREATE UNIQUE INDEX IF NOT EXISTS finance_ocr_file_unique ON finance_ocr_results(file_id)');
 console.log('Finance database tables verified; uploaded files will be verified through the private Worker binding.');
}else if(old[0].results[0].source_hash!==digest)throw Error('Finance archive snapshot changed; review migration before proceeding.');
await installAdvanceArchive(query);
const policyFiles=(await readdir(resolve(root,'app'))).filter(name=>/^donation-policy\.(?:[cm]?js|tsx?)$/.test(name));
if(policyFiles.length!==1)throw Error('Donation policy module is missing or ambiguous.');
const donationPolicy=await import(pathToFileURL(resolve(root,'app',policyFiles[0])).href);
const originalBank=(await import(pathToFileURL(resolve(root,'app/bank-statement-2026.ts')).href)).bankStatement2026;
const originalDonationIds=new Set(donationPolicy.compileDonationRecords(originalBank.mutations).map(r=>r.id));
const bankUpdates=await query('SELECT setting_value FROM finance_settings WHERE setting_key=?',['bank_statement_updates_v1']);
if(bankUpdates[0].results.length){
 let updates;try{updates=JSON.parse(bankUpdates[0].results[0].setting_value);}catch{throw Error('Invalid private bank update configuration.');}
 await applyPrivateBankUpdates(root,updates);
}
const sourceUpdates=await query('SELECT setting_value FROM finance_settings WHERE setting_key=?',['finance_source_updates_v1']);
if(sourceUpdates[0].results.length){
 let patches;try{patches=JSON.parse(sourceUpdates[0].results[0].setting_value);}catch{throw Error('Invalid private Finance source configuration.');}
 await applyPrivateSourceUpdates(root,patches);
}
// The dashboard bank tab reads the private statement directly at build time.
const bankSourcePath=resolve(root,'app/bank-statement-2026.ts');
const statement=(await import(pathToFileURL(bankSourcePath).href+'?receipt-evidence')).bankStatement2026;
const receiptLinks=[];
for(const receipt of (await query(donationDocumentsQuery))[0].results){
 const match=/^2026:(\d+)$/.exec(receipt.bankId);
 const document=receiptEvidence(receipt);
 if(!match||!document)continue;
 const rows=statement.mutations.filter(row=>row.archiveIndex===Number(match[1]) &&
  row.credit===receipt.amount && !row.debit);
 if(rows.length!==1 || rows[0].evidence?.some(item=>item.url===document.url))continue;
 receiptLinks.push({index:statement.mutations.indexOf(rows[0]),document});
}
if(receiptLinks.length){
 const source=await readFile(bankSourcePath,'utf8');
 await writeFile(bankSourcePath,source+'\nfor(const {index,document} of '+JSON.stringify(receiptLinks)+'){const row=bankStatement2026.mutations[index];row.evidence=[...(row.evidence||[]).filter(item=>item.label!==document.label),document];}\n');
}
const reconciliationUpdates=await query('SELECT setting_value FROM finance_settings WHERE setting_key=?',['finance_reconciliation_v1']);
if(reconciliationUpdates[0].results.length){
 let config;try{config=JSON.parse(reconciliationUpdates[0].results[0].setting_value);}catch{throw Error('Invalid private reconciliation configuration.');}
 const {canonicalStaffName}=await import('../src/payroll-identity.mjs');
 const linkedBank=bankUpdates[0].results.length?JSON.parse(bankUpdates[0].results[0].setting_value):[];
 for(const update of linkedBank.filter(u=>u.row.payrollRequestId)){
  const bank=update.row;
  if(config.staffAllocations.some(a=>a.index===bank.archiveIndex))continue;
  const request=(await query("SELECT period,items,total FROM yg_payroll_requests WHERE id=? AND status='approved' AND cancelled_at IS NULL",[bank.payrollRequestId]))[0].results[0];
  if(!request||request.total!==bank.debit||bank.credit!==0)throw Error('Payroll withdrawal and approved form differ.');
  const items=JSON.parse(request.items);
  if(items.reduce((sum,item)=>sum+item.net,0)!==bank.debit)throw Error('Payroll allocation total differs.');
  const rows=items.filter(item=>item.net>0).map(item=>({
   staff:canonicalStaffName(item.name),savingId:'PAYROLL-BANK-'+bank.archiveIndex+'-'+item.staff_id,expenseDate:update.asOf,monthKey:request.period,year:Number(request.period.slice(0,4)),
   sourceType:'PAYMENT_CONFIRMED',sourceUrl:'https://staff.yayasangambut.org/finance/payroll',sourceDescription:bank.description,sourceLabel:'Mutasi bank dan formulir gaji disetujui',sourceRow:'Bank '+bank.archiveIndex,
   sourceFileName:'',sourceFileId:'',sheetRow:0,location:'',amount:0,claimAmount:0,paidAmount:item.net,usageAmount:0,carryForward:0,currency:'IDR',status:'AVAILABLE',project:item.program,projectGroup:item.program,notes:'Pengeluaran gaji sesuai formulir dan mutasi bank.'
  }));
  config.staffAllocations.push({index:bank.archiveIndex,date:bank.postedAt,reference:bank.reference,debit:bank.debit,credit:0,rows,note:bank.description,payrollRequestId:bank.payrollRequestId});
 }
 config.staffAllocations.sort((first, second) => first.index - second.index);
 reconciliationUpdates[0].results[0].setting_value=JSON.stringify(config);
 await applyPrivateReconciliationUpdates(root,config);
}
const archiveFile=resolve(root,'app/closing-august-2026.json');
const archiveBase=JSON.parse(await readFile(archiveFile,'utf8'));
await applyProjectClose(root,query);
const liveClosing=JSON.parse(await readFile(archiveFile,'utf8'));
const archiveCutoff=closeProjects(archiveBase);
const {applyTransfer:applyDatedTransfer}=await import('../src/finance-project-transfer.mjs');
for(const move of liveClosing.liveTransfers||[]){
 if(move.date<=archiveCutoff.asOf)applyDatedTransfer(archiveCutoff,move);
}
const archiveAsOf=JSON.stringify(archiveCutoff);
await writeFile(archiveFile,archiveAsOf);
await applyAvailableCashDisplay(root);
await applyAdvanceBreakdown(root,reconciliationUpdates[0].results.length?JSON.parse(reconciliationUpdates[0].results[0].setting_value):{staffAllocations:[]});
await applyUmReturnIntegration(root,reconciliationUpdates[0].results.length?JSON.parse(reconciliationUpdates[0].results[0].setting_value):{});
const completedArchiveRows=await query(`SELECT f.*,
 (SELECT json_group_array(json_object('name',e.filename,'url',e.drive_url))
  FROM finance_evidence_registry e WHERE e.request_id=f.id AND e.archive_status='archived') AS evidence_files
 FROM finance_requests f WHERE (f.id LIKE 'PJUM-WORKFLOW-%' AND f.status='Disetujui')
 OR f.id IN (SELECT legacy_id FROM yg_advance_requests WHERE status='closed')`);
const liveArchive=await query('SELECT * FROM finance_requests');
const liveWorkflows=await query('SELECT * FROM yg_advance_requests ORDER BY seq');
const projected=new Map(completedArchiveRows[0].results.map(r=>[r.id,r]));
for(const row of workflowArchiveRows(liveArchive[0].results,liveWorkflows[0].results))projected.set(row.id,{...projected.get(row.id),...row,evidence_files:projected.get(row.id)?.evidence_files||row.evidence_files});
const archiveAdditions=await applyAdvanceArchiveDisplay(root,[...projected.values()]);
// Include reported email PJUM in the same project dossier as portal submissions.
const emailReports=liveArchive[0].results.filter(r=>r.type==='PJUM'&&r.id.startsWith('PJUM-EMAIL-')&&r.parent_um_id&&r.document_url&&['Dilaporkan ke Riena','Pemeriksaan Keuangan','Menunggu Persetujuan','Disetujui'].includes(r.status));
if(emailReports.length){
 const rows=emailReports.filter(r=>!projected.has(r.id));
 const yearSources=new Map();
 for(const row of rows){
  const year=String(row.submitted_at).slice(0,4);
  if(!['2025','2026'].includes(year))continue;
  const file=resolve(root,'app/gmail-'+year+'-records.ts');
  const records=(await import(pathToFileURL(file).href+'?email-archive'))['gmail'+year+'Records'];
  const shape=Object.fromEntries([...new Set(records.flatMap(r=>Object.keys(r)))].map(k=>[k,null]));
  const report={...shape,id:row.id,type:'PJUM',code:row.code,title:row.title,project:row.project,submitter:row.submitter,submittedAt:row.submitted_at,amount:row.amount,status:row.status,parentUmId:row.parent_um_id,actualAmount:row.actual_amount,advanceAmount:row.advance_amount,balance:row.balance,documentNumber:row.document_number,pjumNumber:row.document_number,documentUrl:row.document_url,documentName:row.document_name,archiveFolderUrl:row.archive_folder_url,sourceEmailId:row.source_email_id||'',notes:row.notes,submissionVerified:true};
  const config=reconciliationUpdates[0].results.length?JSON.parse(reconciliationUpdates[0].results[0].setting_value):{};
  const bankEntries=bankUpdates[0].results.length?JSON.parse(bankUpdates[0].results[0].setting_value):[];
  const returns=(config.reportedUmReturns||[]).filter(l=>l.pjumId===row.id&&l.umId===row.parent_um_id);
  for(const link of returns){
   const entry=bankEntries.find(b=>b.row.archiveIndex===link.index&&b.row.reference===link.reference&&b.row.postedAt===link.date);
   if(!entry||entry.row.credit!==link.amount||!entry.allocations.some(a=>a.bucket===link.project&&a.amount===link.amount))throw Error('Project refund does not match its bank allocation.');
  }
  if(returns.length){
   const returned=returns.reduce((sum,l)=>sum+l.amount,0);
   if(returned>row.balance||new Set(returns.map(l=>l.index)).size!==returns.length)throw Error('Invalid duplicate or excessive refund.');
   Object.assign(report,{bankStatus:'Cocok',bankAmount:returned,bankDate:returns.map(l=>l.date).join(' & '),bankNote:'Pengembalian cocok dengan mutasi bank.'});
  }
  if(!records.some(r=>r.id===row.id))archiveAdditions.push({id:row.id,type:row.type,amount:row.amount});
  const list=yearSources.get(file)||[];list.push(report);yearSources.set(file,list);
 }
 for(const [file,rows] of yearSources){
  const name='gmail'+file.match(/gmail-(\d{4})-records/)[1]+'Records';
  await writeFile(file,(await readFile(file,'utf8'))+'\nfor(const report of '+JSON.stringify(rows)+'){const found='+name+'.find(r=>r.id===report.id);if(found)Object.assign(found,report);else '+name+'.push(report as any);}\n');
 }
 const verified=resolve(root,'app/verified-pjum-reports.js');
 const source=await readFile(verified,'utf8'),anchor='),completedPjumWorkflow);';
 if(source.split(anchor).length!==2)throw Error('Email PJUM report projection changed.');
 const byId=Object.fromEntries([...yearSources.values()].flat().map(r=>[r.id,r]));
 await writeFile(verified,'const verifiedEmailReports='+JSON.stringify(byId)+';\n'+source.replace(anchor,'),completedPjumWorkflow).map(r=>verifiedEmailReports[r.id]?{...r,...verifiedEmailReports[r.id]}:r);'));
}
await applyTerminDisplay(root);
await applyPayrollBridge(root);
await applyFinanceReactShell(root);
const documentLinks=await query('SELECT setting_value FROM finance_settings WHERE setting_key=?',['finance_document_links_v1']);
await applyReviewDisplay(root,documentLinks[0].results.length?JSON.parse(documentLinks[0].results[0].setting_value):{receipts:[],records:[]});
await (await import('./finance-email-telemetry.mjs')).applyEmailTelemetry(root);
await applyFinancePresentation(root);
await applyDonationSalary(root);
await writeFile(archiveFile,JSON.stringify(liveClosing));
await applyLiveFinanceIntegration(root,query);
// Restore the as-of snapshot for the historical renderer only. The live
// register includes later internal postings and is read by the dashboard.
await writeFile(archiveFile,archiveAsOf);
await applySpmJointAdvance(root);
const penabuluDossierPath=resolve(root,'app/project-dossier.tsx');
const penabuluDossier=await readFile(penabuluDossierPath,'utf8');
const penabuluPanel=/<PenabuluLinkedPanel\b[^>]*\/>/;
if(!penabuluPanel.test(penabuluDossier))throw Error('Penabulu project panel source changed.');
const penabuluImport=/(import PenabuluLinkedPanel[^\r\n]+\r?\n)/;
if(!penabuluImport.test(penabuluDossier))throw Error('Penabulu project panel import changed.');
await writeFile(penabuluDossierPath,penabuluDossier.replaceAll('Januari–September 2026','Tahun 2026').replace(penabuluImport,"$1import {PenabuluReceipts} from './live-bank';\nimport PenabuluWorkplan from './penabulu-workplan';\n")
 .replace(penabuluPanel,panel=>'<><PenabuluReceipts/>'+panel+'<PenabuluWorkplan /></>'));
await copyFile(new URL('../finance-ui/penabulu-workplan.tsx',import.meta.url),resolve(root,'app/penabulu-workplan.tsx'));

await installRestoration(root);
await writeFile(resolve(root,'instrumentation.ts'),"export function onRequestError(error: Error) {\n const msg=String(error?.message||'');\n const identifier=msg.match(/(?:reading |^)'?([A-Za-z_$][A-Za-z0-9_$]{0,45})'?(?: is not defined| is not a function|$)/)?.[1];\n const category=/is not a function/.test(msg)?'not-a-function':/is not iterable/.test(msg)?'not-iterable':/is not defined/.test(msg)?'undefined-symbol':/reading /.test(msg)?'missing-property':/fetch failed/.test(msg)?'fetch-failed':/Cannot find module/.test(msg)?'missing-module':'unspecified';\n const frames=String(error?.stack||'').split('\\n').slice(1).map(line=>line.match(/\\/([A-Za-z0-9_.-]+\\.[cm]?js:\\d+:\\d+)\\)?$/)?.[1]).filter(Boolean).slice(0,7);\n const name=/^(TypeError|ReferenceError|RangeError|SyntaxError|Error)$/.test(error?.name)?error.name:'Error';\n console.warn('Private Finance render failure',JSON.stringify({name,category,identifier,frames}));\n}\n",{flag:'wx'});
run('npm',['run','build']);
// Verify new bank-derived donation archives independently of the fixed historical fixture.
const updatedBank=(await import(pathToFileURL(resolve(root,'app/bank-statement-2026.ts')).href+'?verified-updates')).bankStatement2026;
const addedDonations=donationPolicy.compileDonationRecords(updatedBank.mutations)
 .filter(r=>!originalDonationIds.has(r.id)).map(r=>({id:r.id,type:r.type,amount:r.amount}));
const addedArchives=[...addedDonations,...archiveAdditions];
if(addedArchives.length){
 const testPath=root+'/migration-test.mjs';
 let testSource=await readFile(testPath,'utf8');
 const countCheck=/assert\.equal\(body\.requests\.length,\s*(\d+)\)/g;
 const matches=[...testSource.matchAll(countCheck)];
 if(matches.length!==1)throw Error('Archived request-count assertion anchor changed.');
 const replacement='const expectedDonations='+JSON.stringify(addedArchives)+';'
  +'assert.equal(new Set(body.requests.map(r=>r.id)).size,body.requests.length);'
  +'for(const expected of expectedDonations){const rows=body.requests.filter(r=>r.id===expected.id);assert.equal(rows.length,1);assert.equal(rows[0].type,expected.type);assert.equal(Number(rows[0].amount),expected.amount);}'
  +'assert.equal(body.requests.filter(r=>!expectedDonations.some(p=>p.id===r.id)).length,'+Number(matches[0][1])+')';
 await writeFile(testPath,testSource.replace(countCheck,()=>replacement));
}
const integrationPath=root+'/migration-test.mjs';
const integrationSource=await readFile(integrationPath,'utf8');
await writeFile(integrationPath,integrationSource.replace("assert.equal(home.status,200);","if(home.status===500)await fs.writeFile('home-response.txt',await home.clone().text());assert.equal(home.status,200);"));
// Emit only structured error metadata during the private integration test.
const integrationDiagnostics=root+'/integration-diagnostics.mjs';
await writeFile(integrationDiagnostics,"function report(error) {\n const kind=String(error.name||'');\n if(!/^(TypeError|ReferenceError|RangeError|SyntaxError|Error)$/.test(kind))return;\n const message=String(error.message||'');\n const property=message.match(/reading '([A-Za-z_$][A-Za-z0-9_$]{0,45})'/)?.[1];\n const category=/is not a function/.test(message)?'not-a-function':/is not iterable/.test(message)?'not-iterable':/is not defined/.test(message)?'undefined-symbol':property?'missing-property':/fetch failed/.test(message)?'fetch-failed':'unspecified';\n const frames=String(error.stack||'').split('\\n').slice(1).map(line=>line.match(/\\/([A-Za-z0-9_.-]+\\.[cm]?js:\\d+:\\d+)\\)?$/)?.[1]).filter(Boolean).slice(0,6);\n process.stderr.write('Private Finance integration diagnostic '+JSON.stringify({kind,category,property,frames})+'\\n');\n}\nconst original=console.error;\nconsole.error=(...args)=>{\n for(const entry of args){if(entry instanceof Error)report(entry);}\n if(!args.some(entry=>entry instanceof Error))original(...args);\n};\nfunction responseDiagnostic(response, body) {\n if(response.status!==500)return;\n const source=String(new Error().stack||'').split('\\n').slice(2).map(line=>line.match(/\\/([A-Za-z0-9_.-]+\\.[cm]?js:\\d+:\\d+)\\)?$/)?.[1]).filter(Boolean).slice(0,8);\n const allowed=/^(?:a|an|the|of|for|at|is|are|not|found|missing|invalid|failed|cannot|could|undefined|null|error|server|internal|binding|asset|assets|module|function|configure|configured|database|d1|sqlite|table|column|permission|access|data|finance|private|request|fetch|runtime|timeout|route|render|configuration|environment|parse|syntax|build|storage|authorization|expected|unavailable|application|unsupported|service|key|cache|path|JSON|RSC|SSR|DATABASE|DB|MEDIA|ASSETS|BUCKET|FINANCE_PRIVATE_DATA)$/i;\n const message=typeof body==='string'?body.slice(0,900).split(/([^A-Za-z_]+)/).map((part,i)=>i%2?part.replace(/[0-9]/g,'#').replace(/[^ .,:;()?'\"\\n-]/g,''):allowed.test(part)?part:'_').join(''):'';\n process.stderr.write('Private Finance response construction '+JSON.stringify({source,message})+'\\n');\n}\nconst OriginalResponse=globalThis.Response;\nglobalThis.Response=new Proxy(OriginalResponse,{\n construct(target,args,newTarget){const result=Reflect.construct(target,args,newTarget);responseDiagnostic(result,args[0]);return result;},\n get(target,key,receiver){if(key==='json')return (value,init)=>{const result=target.json(value,init);responseDiagnostic(result,typeof value?.error==='string'?value.error:'');return result;};return Reflect.get(target,key,receiver);}\n});\n");
const checked=spawnSync('node',['--import',integrationDiagnostics,'migration-test.mjs'],{cwd:root,stdio:'inherit',env:{...process.env,FINANCE_PRIVATE_DATA:root+'/private'}});
if(checked.status!==0){
 const testLines=(await readFile(root+'/migration-test.mjs','utf8')).split('\n');
 const checks=testLines.slice(16,29).flatMap((line,index)=>[...line.matchAll(/assert\.equal\(([A-Za-z][A-Za-z0-9_]*)\.status,\s*(\d{3})\)/g)].map(match=>({line:index+17,check:match[1],expected:Number(match[2])})));
 console.error('Private Finance status assertions:',JSON.stringify(checks));
 const shape=JSON.parse(await readFile(root+'/app/closing-august-2026.json','utf8')).projects;
 const schema=Object.fromEntries(Object.entries(shape[0]||{}).map(([field,value])=>[field,Array.isArray(value)?'array':typeof value]));
 const appDir=resolve(root,'app');
 const snippets={};
 for(const f of await readdir(appDir)){
  if(!/\.(tsx|ts|jsx|js)$/.test(f)||/bank-statement|finance-history|archive-data/.test(f))continue;
  const lines=(await readFile(resolve(appDir,f),'utf8')).split('\n').filter(l=>/\.projects\.map|\.projects\.filter|projectMeta\[|projectLabels\[|projectInfo\[/.test(l));
  if(lines.length)snippets[f]=lines.map(l=>l.slice(0,4500)).slice(0,25);
 }
 const response=(await readFile(root+'/home-response.txt','utf8').catch(()=>'' )).slice(-4000);
 console.error('Private Finance response markers:',JSON.stringify({empty:!response,internalServerError:/Internal Server Error/i.test(response),errorDocument:/<html/i.test(response),errorDigest:/["']digest["']/i.test(response)}));
 const safeWords=new Set('a an the of for at is are not found missing invalid failed cannot could undefined null error server internal binding asset assets module function configure configured database d1 sqlite table column permission access data finance private request fetch runtime timeout route render configuration environment parse syntax build storage authorization expected unavailable application unsupported service key cache path json rsc ssr db media bucket timeout exceeded execution context worker middleware origin host check secret ledger duplicate quota limit cpu response read read-only manifest loaded resolving url storage index chunk import dynamic statement request authentication verify verifyToken valid malformed value unrecognized unauthorized argument reference pathname failed-to report unavailable worker protected'.split(' '));
 const masked=response.slice(0,1400).split(/([A-Za-z_-]+)/).map((token,index)=>index%2===1?safeWords.has(token.toLowerCase())?token.toLowerCase():'_':token.replace(/\d/g,'#').replace(/[^ .,:;<>()[\]{}'"?=\n-]/g,'')).join('');
 console.error('Private Finance response classification:',JSON.stringify({length:response.length,masked}));
 const diagnostic=JSON.stringify({testContext:testLines.slice(16,29),projectFields:schema,snippets,response});
 await query('INSERT OR REPLACE INTO finance_settings (setting_key,setting_value) VALUES (?,?)',['private_build_check_context',diagnostic]);
 throw Error('Private finance integration checks failed.');
}
const migrationFiles=[];
await mkdir(root+'/dist/client/_migration/uploads',{recursive:true});
for(const [index,file] of tables.finance_files.rows.entries()){
 const bytes=await readFile(root+'/private/uploads/'+file.id);
 if(bytes.length!==file.size_bytes)throw Error('Finance upload size mismatch.');
 await copyFile(root+'/private/uploads/'+file.id,root+'/dist/client/_migration/uploads/'+index);
 migrationFiles.push({key:file.object_key,size:file.size_bytes,mime:file.mime_type,path:'/_migration/uploads/'+index,sha:createHash('sha256').update(bytes).digest('hex')});
}
await query("CREATE TABLE IF NOT EXISTS yg_finance_upload_events (id TEXT PRIMARY KEY, result TEXT, detail TEXT, updated_at TEXT DEFAULT CURRENT_TIMESTAMP)");
await query('CREATE TABLE IF NOT EXISTS yg_finance_upload_migrations (id TEXT PRIMARY KEY, source_hash TEXT NOT NULL, file_count INTEGER NOT NULL, completed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)');
const bootstrap=`import app from './index.js';
const files=${JSON.stringify(migrationFiles)};
const migrationId='finance-2026-10-15';const sourceHash='${digest}';
async function verify(bytes,expected){const hash=await crypto.subtle.digest('SHA-256',bytes);const hex=Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');if(hex!==expected)throw Error('Finance attachment checksum mismatch');}
async function initialize(env){
 const old=await env.DB.prepare('SELECT source_hash FROM yg_finance_upload_migrations WHERE id=?').bind(migrationId).first();
 if(old){if(old.source_hash!==sourceHash)throw Error('Finance migration source changed');return;}
 for(const file of files){
  const stored=await env.BUCKET.get(file.key);
  if(stored){if(stored.size!==file.size)throw Error('Finance attachment already exists with a different size');await verify(await stored.arrayBuffer(),file.sha);continue;}
  const response=await env.ASSETS.fetch(new Request('https://finance.internal'+file.path));if(!response.ok)throw Error('Finance migration asset missing');
  const bytes=await response.arrayBuffer();if(bytes.byteLength!==file.size)throw Error('Finance attachment size mismatch');await verify(bytes,file.sha);
  await env.BUCKET.put(file.key,bytes,{httpMetadata:{contentType:file.mime}});
  const saved=await env.BUCKET.get(file.key);if(!saved||saved.size!==file.size)throw Error('Finance attachment write incomplete');await verify(await saved.arrayBuffer(),file.sha);
 }
 await env.DB.prepare('INSERT INTO yg_finance_upload_migrations(id,source_hash,file_count) VALUES(?,?,?)').bind(migrationId,sourceHash,files.length).run();
 console.log('Private finance attachment migration verified.');
}
async function scheduled(_event,env,ctx){
 ctx.waitUntil((async()=>{
  await env.DB.prepare("INSERT OR REPLACE INTO yg_finance_upload_events(id,result,detail) VALUES(?,'running','')").bind(migrationId).run();
  try{await initialize(env);await env.DB.prepare("UPDATE yg_finance_upload_events SET result='complete',updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(migrationId).run();}
  catch(error){await env.DB.prepare("UPDATE yg_finance_upload_events SET result='failed',detail=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(String(error.message),migrationId).run();throw error;}
 })());
}
async function financeFetch(req,env,ctx){
 const url=new URL(req.url);
 if(url.pathname!=='/finance/api/email-intake'||url.searchParams.get('scan')!=='1')return app.fetch(req,env,ctx);
 // Email scans can outlive the post-response waitUntil window. Keep this
 // authenticated request open until the scan has persisted its final status.
 const pending=[];
 const scanContext=new Proxy(ctx,{get(target,key){
  if(key==='waitUntil')return task=>{pending.push(Promise.resolve(task).then(()=>true,()=>false));};
  const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;
 }});
 const response=await app.fetch(req,env,scanContext);
 let failed=false;
 for(let offset=0;offset<pending.length;){
  const batch=pending.slice(offset);offset=pending.length;
  if((await Promise.all(batch)).some(ok=>!ok))failed=true;
 }
 if(failed){console.error('Finance email scan failed before completion.');return Response.json({error:'Finance email scan failed.'},{status:502});}
 return response;
}
export default {fetch:financeFetch,scheduled};
`;
await writeFile(root+'/dist/server/finance-bootstrap.js',bootstrap);
run('node',['--check','dist/server/finance-bootstrap.js']);
const built=JSON.parse(await readFile(root+'/dist/server/wrangler.json','utf8'));
Object.assign(built,{name:'yg-finance',main:'finance-bootstrap.js',account_id:account,workers_dev:false,preview_urls:false,routes:[],d1_databases:[{binding:'DB',database_name:'yg-staff',database_id:database}],r2_buckets:[{binding:'BUCKET',bucket_name:'yg-staff-media'}]});
if(built.assets){built.assets.run_worker_first=true;built.assets.binding='ASSETS';}
await writeFile(root+'/dist/server/wrangler.json',JSON.stringify(built));
run('./node_modules/.bin/wrangler',['deploy','--config','dist/server/wrangler.json']);
const schedulePath='/workers/scripts/yg-finance/schedules';
await query("INSERT OR REPLACE INTO yg_finance_upload_events(id,result,detail) VALUES(?,'waiting','')",['finance-2026-10-15']);
await cf(schedulePath,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify([{cron:'* * * * *'}])});
try{
 let verified=false;
 for(let attempt=0;attempt<210;attempt++){
  const result=await query('SELECT source_hash,file_count FROM yg_finance_upload_migrations WHERE id=?',['finance-2026-10-15']);
  if(result[0].results.length){const row=result[0].results[0];if(row.source_hash!==digest||Number(row.file_count)!==migrationFiles.length)throw Error('Finance upload migration verification failed.');verified=true;break;}
  const event=await query('SELECT result,detail FROM yg_finance_upload_events WHERE id=?',['finance-2026-10-15']);
  if(event[0].results[0]?.result==='failed')throw Error('Finance attachment initialization failed: '+event[0].results[0].detail);
  if(attempt%12===0)console.log('Waiting for private finance migration trigger; state: '+(event[0].results[0]?.result||'waiting'));
  await new Promise(resolve=>setTimeout(resolve,5000));
 }
 if(!verified)throw Error('Private finance upload migration has not completed.');
 await query('INSERT OR IGNORE INTO yg_finance_migrations(id,source_hash) VALUES(?,?)',['finance-2026-10-15',digest]);
 console.log('Finance migration complete: all table counts and uploaded file SHA256 checks verified.');
}finally{await cf(schedulePath,{method:'PUT',headers:{'Content-Type':'application/json'},body:'[]'});}
console.log('Private finance service deployed; staff session remains the only entry.');
