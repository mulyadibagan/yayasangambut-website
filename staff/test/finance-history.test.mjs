import test from 'node:test';
import assert from 'node:assert/strict';
import {compileHistory,summarize,category,isoDate,summarizeProjectReceipts} from '../scripts/finance-history-policy.mjs';
import {professionalCopy,replaceProjectIncomeCard} from '../scripts/finance-presentation.mjs';
import {applyFinancePresentation} from '../scripts/finance-presentation.mjs';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
test('full cash history preserves exact totals, prior years, legitimate repeats and split allocations',()=>{
 const sources=[{year:2025,bank:{openingBalance:100,closingBalance:115.25,mutations:[{date:'15 Jan 2025',description:'Pencairan donor',reference:'A',debit:0,credit:20.25,balance:120.25},{date:'2025-12-30',description:'UM kegiatan',reference:'B',debit:5,credit:0,balance:115.25}]}},{year:2026,bank:{openingBalance:115.25,closingBalance:145.25,mutations:[{archiveIndex:0,postedAt:'2026-01-02',description:'Donasi staf',reference:'C',debit:0,credit:40,balance:155.25},{archiveIndex:1,postedAt:'2026-01-03',description:'Gaji',reference:'D',debit:5,credit:0,balance:150.25},{archiveIndex:2,postedAt:'2026-01-03',description:'Gaji',reference:'D',debit:5,credit:0,balance:145.25}]}}];
 const closing={entries:[{index:0,debit:0,credit:40,allocations:[{bucket:'STAFF',amount:25},{bucket:'YG',amount:15}]}]};
 const before=JSON.stringify({sources,closing}),report=compileHistory(sources,closing);
 assert.equal(JSON.stringify({sources,closing}),before);assert.equal(report.rows.length,6);assert.equal(report.coverage.length,2);
 assert.equal(report.coverage[0].difference,0);assert.equal(report.coverage[1].difference,0);assert.equal(report.coverage[1].carryDifference,0);
 for(const group of ['project','category','year','month']){const out=summarize(report.rows,group);assert.equal(out.reduce((n,r)=>n+r.incoming,0),6025);assert.equal(out.reduce((n,r)=>n+r.outgoing,0),1500);}
 assert.equal(summarize(report.rows,'year').reduce((n,r)=>n+r.count,0),5);
 assert.throws(()=>compileHistory([...sources,sources[0]],closing),/duplicated/);
 const invalid=structuredClone(closing);invalid.entries[0].credit=39;assert.throws(()=>compileHistory(sources,invalid),/link mismatch/);
});
test('internal reallocation is never counted as additional cash',()=>{
 const report=compileHistory([{year:2026,bank:{openingBalance:0,closingBalance:10,mutations:[{date:'2026-01-01',description:'Sisa UM',debit:0,credit:10,balance:10}]}}],{entries:[{index:0,debit:0,credit:10,allocations:[{bucket:'YG',amount:30},{bucket:'STAFF',amount:-20}]}]});
 assert.equal(report.rows.length,1);assert.equal(report.rows[0].credit,1000);assert.equal(report.rows[0].category,'Pengembalian uang muka');
});
test('uncertain classification remains explicit; cash receipts are not all donor income',()=>{
 assert.equal(category({credit:10,description:'Donasi ARC3'}),'Donasi');
 assert.equal(category({credit:10,description:'Angsuran tahap 8'}),'Pelunasan piutang');
 assert.equal(category({credit:10,description:'Bunga bank'}),'Bunga bank');
 assert.equal(category({credit:10,description:'Tidak jelas'}),'Penerimaan lain / perlu klasifikasi');
 assert.equal(category({debit:10,description:'Tarik tunai gaji dan peralatan kantor'}),'Pengeluaran gabungan');
 assert.equal(isoDate('13 November 2026'),'2026-11-13');assert.throws(()=>isoDate('yesterday'));
});
test('undated legacy rows remain in cash totals without an invented date',()=>{
 const legacy={year:2022,allowUncertainDates:true,bank:{openingBalance:0,closingBalance:25,mutations:[{date:'tanggal tidak terbaca',description:'Pencairan',debit:0,credit:25,balance:25}]}};
 const report=compileHistory([legacy]);assert.equal(report.rows.length,1);assert.equal(report.rows[0].date,'');assert.equal(report.rows[0].rawDate,'tanggal tidak terbaca');assert.equal(report.coverage[0].incoming,2500);assert.equal(report.coverage[0].uncertainDates,1);
 assert.throws(()=>compileHistory([{...legacy,allowUncertainDates:false}]));assert.throws(()=>isoDate('2022-02-31'));
 assert.equal(isoDate('13/11/2026'),'2026-11-13');
 assert.equal(isoDate('3 Okt 22',2022),'2022-10-03');
});
test('presentation changes preserve numerical expressions and financial identifiers',()=>{
 const source='<button>Cashflow Project</button><p>Belum dilaporkan ke Riena</p><strong>{idr(view.projectedMonthlyPayroll)}</strong>';const changed=professionalCopy(source);
 assert.ok(changed.includes('Arus Kas Proyek'));assert.ok(changed.includes('Bagian Keuangan'));assert.ok(changed.includes('{idr(view.projectedMonthlyPayroll)}'));assert.equal(professionalCopy(changed),changed);
});
test('presentation/report generation leaves source data byte-for-byte intact',async()=>{
 const root=await mkdtemp(join(tmpdir(),'yg-history-'));
 try{
  const app=join(root,'app');await mkdir(app);await writeFile(join(root,'package.json'),'{"type":"module"}');
  const bank=year=>`export const bankStatement${year}={openingBalance:1,closingBalance:2,mutations:[{date:'${year}-01-01',description:'test',debit:0,credit:1,balance:2}]};`;
  const ledger='{"entries":[{"index":0,"debit":0,"credit":1}],"bankClosing":2,"unchanged":true}',policy='export const STAFF_POLICY={active:true,monthlySalary:123};';
  for(const [p,s] of Object.entries({'multi-year-source.json':JSON.stringify({years:[{year:2022,rows:[{opening:true,balance:0},{date:'2022-01-01',description:'test',incoming:1,outgoing:0,balance:1}]},{year:2025,rows:[{opening:true,balance:1},{date:'2025-01-01',description:'test',incoming:1,outgoing:0,balance:2}]}]}),'multi-year-reconciliation.js':'export const rowProjectKey=(year,row)=>row.project||"Belum dialokasikan";','bank-statement-2026.js':bank(2026),'closing-august-2026.json':ledger,'policy.ts':policy,'finance-staff-tools.tsx':'export default ()=> <nav><div><a href="/finance/invoices">Invoice</a></div></nav>;','finance-archive-dashboard.tsx':"import PayrollPaymentsPanel from './payroll-payments-panel';\nexport default ()=> <main><PayrollPaymentsPanel /><a id=\"finance-invoice-entry\" href=\"/finance/invoices\">Invoice</a><h1>Cashflow Project</h1></main>;",'salary-balance-enhancer.tsx':"import PendingStaffAllocation from './pending';\nexport default ()=> <main><PendingStaffAllocation /></main>;"}))await writeFile(join(app,p),s);
  const cached=await import(pathToFileURL(join(app,'bank-statement-2026.js')).href);cached.bankStatement2026.mutations[0].credit=999;
  await applyFinancePresentation(root);
  assert.equal(await readFile(join(app,'closing-august-2026.json'),'utf8'),ledger);assert.equal(await readFile(join(app,'policy.ts'),'utf8'),policy);
  assert.equal(await readFile(join(app,'bank-statement-2026.js'),'utf8'),bank(2026));
  assert.equal(JSON.parse(await readFile(join(app,'multi-year-source.json'),'utf8')).years[0].rows.length,2);
  const output=JSON.parse(await readFile(join(app,'finance-history.json'),'utf8'));assert.equal(output.rows.length,3);assert.equal(output.from,'2022-01-01');
  const page=await readFile(join(app,'finance-archive-dashboard.tsx'),'utf8');assert.ok(!page.includes('PayrollPaymentsPanel'));assert.ok(!page.includes('finance-invoice-entry'));assert.ok(page.includes('Arus Kas Proyek'));
  assert.ok((await readFile(join(app,'salary-balance-enhancer.tsx'),'utf8')).includes('<PayrollPaymentsPanel />'));
 }finally{await rm(root,{recursive:true,force:true});}
});

test('project receipts follow reconciled bank allocations across recorded years',()=>{
 const old={year:2025,bank:{openingBalance:0,closingBalance:40,mutations:[
  {date:'2025-01-01',project:'ARC3',description:'Dana dari donor',debit:0,credit:40,balance:40}
 ]}};
 const current={year:2026,bank:{openingBalance:40,closingBalance:172,mutations:[
  {date:'2026-11-13',description:'Kredit GEC',debit:0,credit:100,balance:140},
  {date:'2026-11-14',description:'Sisa UM',debit:0,credit:10,balance:150},
  {date:'2026-11-15',description:'Donasi proyek',debit:0,credit:10,balance:160},
  {date:'2026-11-16',description:'Bunga bank',debit:0,credit:2,balance:162},
  {date:'2026-11-17',description:'Kredit tanpa proyek',debit:0,credit:10,balance:172}
 ]}};
 const closing={entries:[
  {index:0,debit:0,credit:100,bankAllocations:[{bucket:'ARC3',amount:80},{bucket:'SPMCLS',amount:20}],allocations:[{bucket:'YG',amount:100}]},
  {index:1,debit:0,credit:10,allocations:[{bucket:'ARC3',amount:10}]},
  {index:2,debit:0,credit:10,allocations:[{bucket:'ARC3',amount:10}]},
  {index:3,debit:0,credit:2,allocations:[{bucket:'ARC3',amount:2}]}
 ]};
 const report=compileHistory([old,current],closing);
 const all=summarizeProjectReceipts(report),latest=summarizeProjectReceipts(report,'2026');
 assert.deepEqual(all.years.map(r=>[r.year,r.incoming,r.count]),[['2025',4000,1],['2026',10000,1]]);
 assert.equal(all.incoming,14000);
 assert.equal(latest.incoming,10000);
 assert.equal(latest.count,1);
 assert.deepEqual(latest.projects.map(r=>[r.label,r.incoming]),[['Aramco Phase 3',8000],['SPM-CLS',2000]]);
 assert.equal(report.coverage[1].incoming,13200);
});
test('replaces the project income section while retaining adjacent dashboard items',()=>{
 const original=`'use client';
 export default function Page(){return <main><section className="project-income">
 <div><p>PENERIMAAN PROYEK · 2026</p><strong>{total}</strong></div>
 <p>{count} transaksi teridentifikasi</p><div>{projects.map(p=><article>{p.name}</article>)}</div>
 </section><section>Saldo bank</section></main>;}`;
 const changed=replaceProjectIncomeCard(original);
 assert.match(changed,/^'use client';\s*import \{ProjectIncomeSummary\}/);
 assert.match(changed,/<ProjectIncomeSummary \/><section>Saldo bank<\/section>/);
 assert.ok(!changed.includes('transaksi teridentifikasi'));
});

test('receipt donor rollup keeps transaction values, merges aliases and counts a split once',()=>{
 const rows=[
  ['2026:1:0','ARC3',100],['2026:1:1','Aramco Phase 1 dan 2',50],
  ['2024:2','SPMGEC24',200],['2026:3','SPM-CLS',300],
  ['2020:1','TAKE-SMPEM',400],['2025:5','Core Fund 2025',500],
  ['2026:6','Aliansi Kolibri · Core Fund 2026',600],['2026:7','PPCF',700],
 ].map(([id,project,credit])=>({id,project,credit,debit:0,year:id.slice(0,4),projectIncome:true}));
 const report={coverage:[],rows};
 const result=summarizeProjectReceipts(report);
 assert.deepEqual(Object.fromEntries(result.donors.map(x=>[x.label,[x.incoming,x.count]])),
  {'Aliansi Kolibri':[1100,2],GEC:[900,3],PPCF:[700,1],Aramco:[150,1]});
 assert.equal(result.incoming,2850);
 assert.equal(result.count,7);
 assert.deepEqual(summarizeProjectReceipts(report,'2024').donors.map(x=>[x.label,x.incoming]),[['GEC',200]]);
 assert.equal(rows[0].project,'ARC3');
});

test('historical CDP and other partner projects count as GEC without changing receipt records',()=>{
 const names=['CDP','CDP 2022','MAHFSA Training','FCP Mangrove','Sagu','IUCN Peat Auger','RSPO','RSPO BMPs Distribution','RSPO BMPs Kalteng'];
 const rows=names.map((project,index)=>({id:'2022:'+index,project,credit:100,debit:0,year:'2022',projectIncome:true}));
 rows.push({id:'2022:9',project:'PPCF',credit:200,debit:0,year:'2022',projectIncome:true});
 const result=summarizeProjectReceipts({coverage:[],rows},'2022');
 assert.deepEqual(result.donors.map(({label,incoming,count})=>[label,incoming,count]),[['GEC',900,9],['PPCF',200,1]]);
 assert.equal(result.incoming,1100);
 assert.deepEqual(rows.slice(0,9).map(row=>row.project),names);
});
