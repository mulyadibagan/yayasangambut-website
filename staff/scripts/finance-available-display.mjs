import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
function replace(source,from,to){if(source.includes(to))return source;if(source.split(from).length!==2)throw Error('Cash display source drift; private content not logged.');return source.replace(from,()=>to);}
export function placeBankCards(source){
 if(source.includes('<BankBalances bank={liveBank} />'))return source;
 const grid=/<div\s+className=["']closing-cash-grid["']\s*>/;
 const card=/<(a|Link|div)\b[^<]*?className=["']closing-cash-card bank["'][\s\S]*?<\/\1>/g;
 if(!source.includes("import {useLiveBank}")||!grid.test(source)||[...source.matchAll(card)].length!==1)
  throw Error('Expected a single bank card in the cash allocation section.');
 return source.replace("import {useLiveBank}", "import {BankBalances,DirectorStatus} from './donation-balance-summary';\nimport {useLiveBank}")
  .replace(card,'')
  .replace(/<span className=["']closing-eyebrow["']>[\s\S]*?<\/span>/,'<span className="closing-eyebrow">KAS YAYASAN · DUA REKENING</span>')
  .replace(grid,'<BankBalances bank={liveBank} /><DirectorStatus status={control} pending={position.pendingStaffCash??0} general={cash.generalAvailable} /><h3 style={{fontSize:16,margin:"0 0 10px"}}>Alokasi dana dan talangan</h3><div className="closing-cash-grid" style={{gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,215px),1fr))"}}>');
}
export async function applyAvailableCashDisplay(root){
 const read=async file=>(await readFile(resolve(root,file),'utf8')).replace(/\r\n/g,'\n');
 const helper=await readFile(new URL('./finance-available-cash.mjs',import.meta.url),'utf8');
 let summary=await read('app/closing-august-panel.tsx');
 summary=replace(summary,"import PendingStaffAllocation", "import {availableCash,directorStatus} from './available-cash.js';\nimport PendingStaffAllocation");
 summary=replace(summary,' const rienaPosition=', ' const cash=availableCash(linked,a.projects);\n const rienaPosition=');
 summary=summary.replace(/\):-[\d_]+;/, "):(a.staff.find(s=>s.name==='Riena Rachmatillah')?.position??0);");
 summary=replace(summary,'<span>Saving umum YG</span><strong>{money(linked.generalSaving)}</strong><small>Dihitung dari jurnal Saving Umum</small>','<span>Saving umum YG tersedia</span><strong>{money(cash.generalAvailable)}</strong><small>Setelah talangan</small>');
 summary=replace(summary,'<span>Kas proyek</span><strong>{money(linked.projectCash)}</strong><small>Rincian per proyek</small>','<span>Dana proyek tersedia</span><strong>{money(cash.projectAvailable)}</strong><small>Sesuai peruntukan proyek</small>');
 summary=replace(summary,'<span>Talangan gaji aktif</span><strong>{money(linked.ygAdvance)}</strong><small>Piutang Saving Umum · bukan kas staf</small>','<span>Talangan yang belum kembali</span><strong>{money(cash.projectAdvance+linked.ygAdvance)}</strong><small>Proyek {money(cash.projectAdvance)} · gaji {money(linked.ygAdvance)} · di luar total kas</small>');
 const start=summary.indexOf(' <div className="closing-total-saving">'),end=summary.indexOf(' <details><summary>Talangan dan catatan pemeriksaan',start);
 if(start<0||end<0)throw Error('Cash summary anchors missing');
 summary=summary.slice(0,start)+` <div className="closing-total-saving"><span>Total kas teralokasi <small>· saving umum + saving gaji + dana proyek{linked.pendingStaffCash ? " + alokasi tertunda" : ""}</small></span><strong>{money(cash.totalCash)}</strong></div>
 <details className="closing-calculation"><summary><span>Dasar pembagian saldo</span><span>{control.valid?"Rincian alokasi":"Menunggu data kedua rekening"}</span></summary><p>Saving umum tersedia {money(cash.generalAvailable)} + saving gaji {money(linked.salaryReserve)} + dana proyek positif {money(cash.projectAvailable)}{linked.pendingStaffCash ? <> + alokasi tertunda {money(linked.pendingStaffCash)}</> : null} = {money(cash.totalCash)}.</p><p>Total saving tersedia (umum + gaji) {money(cash.savingAvailable)}. Talangan gaji sudah dikurangi dalam jurnal saving umum. Talangan proyek {money(cash.projectAdvance)} mencakup talangan yang sudah dibukukan. Hanya bagian yang belum tercermin di saving umum yang dikurangkan. Ketika penerimaan proyek sudah tercatat di mutasi dan dialokasikan ke proyek terkait, dana itu memulihkan talangannya terlebih dahulu; hanya sisanya menjadi dana proyek tersedia. Pengajuan atau janji pencairan belum menambah kas.</p></details>
`+summary.slice(end);

 summary=replace(summary,"import PendingStaffAllocation","import {useLiveBank} from './live-bank';\nimport PendingStaffAllocation");
 const cashAnchor=' const cash=availableCash(linked,a.projects);';
 const cashAt=summary.indexOf(cashAnchor);
 if(cashAt<0)throw Error('Live cash summary anchor missing.');
 const liveSummary=[
  ' const liveBank=useLiveBank();',
  ' const position=liveBank?{...linked,bank:liveBank.bankClosing,projectCash:liveBank.projectCash,salaryReserve:liveBank.salaryReserve,generalSaving:liveBank.generalSaving,pendingStaffCash:liveBank.pendingStaffCash,ygAdvance:liveBank.staffAdvance}:linked;',
  ' const cash=availableCash(position,liveBank?.projects??a.projects);',
  ' const control=directorStatus(liveBank,cash);',
 ].join('\n');
 summary=summary.slice(0,cashAt)+liveSummary+summary.slice(cashAt+cashAnchor.length)
  .replace(/POSISI KAS ·/g,'POSISI KAS · BINTARO PER')
  .replace(/\blinked\./g,'position.').replace(/\ba\.asOf\b/g,'(liveBank?.asOf??a.asOf)').replace(/\ba\.transactionCount\b/g,'(liveBank?.transactionCount??a.transactionCount)');
 let details=await read('app/fund-balance-details.tsx');
 details=replace(details,"import PendingStaffAllocation", "import {availableCash} from './available-cash.js';\nimport PendingStaffAllocation");
 details=replace(details,' const staffRows=', ' const cash=availableCash(connected,(connected as typeof connected & {projects?:typeof audit.projects}).projects??audit.projects);\n const staffRows=');
 details=replace(details,'<h2>Saving umum YG</h2></div><strong>{money(connected.generalSaving)}</strong>','<h2>Saving umum YG tersedia</h2></div><strong>{money(cash.generalAvailable)}</strong>');
 details=replace(details,'Nilai talangan dicatat sebagai piutang, bukan sebagai biaya YG.','Talangan tetap dicatat sebagai piutang, tetapi sudah mengurangi kas tersedia. Saldo jurnal {money(connected.generalSaving)} − talangan proyek {money(cash.projectAdvance)} = saving umum tersedia {money(cash.generalAvailable)}. Talangan gaji sudah tercermin di jurnal dan tidak dikurangi lagi.');
 details=details.replaceAll('<tr><th>Saldo akhir</th>','<tr><th>Saldo jurnal sebelum talangan proyek</th>');
 details=replace(details,'<h2>Dana proyek</h2><strong>{money(connected.projectCash)}</strong>','<h2>Dana proyek tersedia</h2><strong>{money(cash.projectAvailable)}</strong>');
 details=replace(details,'Setelah hak Penabulu Rp1.000.000 dan MaEarth Rp3.000.000; gaji September belum dirinci','Sudah memperhitungkan pembayaran dan pemulihan hak staf yang teralokasi');
 let salary=await read('app/salary-balance-enhancer.tsx');
 salary=replace(salary,'import { linkedSystemPosition }', 'import {availableCash} from "./available-cash.js";\nimport { linkedSystemPosition }');
 salary=replace(salary,'generalSaving: linked?.generalSaving ?? reconciliation.ygCash,','generalSaving: availableCash({generalSaving:linked?.generalSaving ?? reconciliation.ygCash,salaryReserve:0},reconciliation.projects).generalAvailable,');
 salary=replace(salary,'generalSavingAfterPlan: (linked?.generalSaving ?? reconciliation.ygCash) - targetGap,','generalSavingAfterPlan: availableCash({generalSaving:linked?.generalSaving ?? reconciliation.ygCash,salaryReserve:0},reconciliation.projects).generalAvailable - targetGap,');
 summary=placeBankCards(summary);
 let workspace=await read('app/reconciliation-workspace.tsx');
 workspace=replace(workspace,"import PendingStaffAllocation", "import {availableCash} from './available-cash.js';\nimport PendingStaffAllocation");
 workspace=replace(workspace,' const linked=linkedSystemPosition(salaryRows);',' const linked=linkedSystemPosition(salaryRows);\n const cash=availableCash(linked,audit.projects);');
 workspace=replace(workspace,'<span>Saving umum YG</span><b>{money(linked.generalSaving)}</b>','<span>Saving umum YG tersedia</span><b>{money(cash.generalAvailable)}</b>');
 workspace=replace(workspace,'<span>Kas proyek</span><b>{money(linked.projectCash)}</b>','<span>Dana proyek tersedia</span><b>{money(cash.projectAvailable)}</b>');
 workspace=replace(workspace,'<span>{status}</span></summary><p>{next}</p>','<span>{name==="Riena"?`Talangan tercatat ${money(linked.ygAdvance)}`:status}</span></summary><p>{name==="Riena"?"Pembayaran dan pemulihan hak staf yang teralokasi sudah diperhitungkan. Talangan sudah mengurangi saving umum dan tidak dikurangi lagi.":next}</p>');

 if(!/^\s*['"]use client['"]/.test(summary))summary="'use client';\n"+summary;
 let projectTable=await read('app/project-cash-audit-panel.tsx');
 projectTable=replace(projectTable,' const rows=audit.projects.filter(', ' const liveBank=useLiveBank();\n const sourceProjects=(liveBank?.projects as typeof audit.projects|undefined)??audit.projects;\n const selectProjects=(include:(p:typeof sourceProjects[number])=>unknown)=>sourceProjects.filter(p=>p.key===\"APRIL\"||include(p));\n const rows=selectProjects(');
 // Apply the presentation order after any legacy filter or amount sort.
 if(/\brows\.map\(/.test(projectTable))projectTable=projectTable.replace(/\brows\.map\(/g,'activeProjectsFirst(rows).map(');
 else projectTable=projectTable.replace('=>sourceProjects.filter(p=>','=>activeProjectsFirst(sourceProjects).filter(p=>');
 if(!/^\s*['"]use client['"]/.test(projectTable))projectTable="'use client';\n"+projectTable;
 const importAt=projectTable.match(/^\s*['"]use client['"];?/)?.[0].length??0;
 projectTable=projectTable.slice(0,importAt)+"\nimport {useLiveBank} from './live-bank';\nimport {activeProjectsFirst} from './project-order.js';\n"+projectTable.slice(importAt);
 await writeFile(resolve(root,'app/project-cash-audit-panel.tsx'),projectTable);
 for(const [file,value] of Object.entries({'app/available-cash.js':helper,'app/closing-august-panel.tsx':summary,'app/fund-balance-details.tsx':details,'app/salary-balance-enhancer.tsx':salary,'app/reconciliation-workspace.tsx':workspace}))await writeFile(resolve(root,file),value);
}
