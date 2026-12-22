import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {reviewReports} from '../src/finance-pjum-review.mjs';
import {reviewedCorrespondence,integrateFinance} from '../src/finance-integration.mjs';
import {controls,install} from '../src/finance-controls.mjs';

function fixture(){
 const report={id:'PJUM-2026-EMAIL-017',number:'01',amount:9900,date:'17 Feb 2026',approved:true,url:'https://example.org/report'};
 const request={id:'um1',number:'01',paid:true,amount:10000,approved:9900,refund:100,reports:[report]};
 const account='117 · Uang muka kegiatan',bank='1102 · Bank';
 const entries=[{date:'2026-02-05',bankId:'2026:21',amount:10000,debit:account,credit:bank},{date:'2026-02-17',bankId:'2026:24',amount:100,debit:bank,credit:account}].map(e=>({...e,project:'ARC3',posted:true}));
 return {report,request,register:{projects:[{id:'ARC3',requests:[request]}]},entries,rows:entries.map(e=>({date:e.date,id:e.bankId,project:e.project,credit:e.debit===bank?e.amount:0,debit:e.credit===bank?e.amount:0})),documents:new Map(entries.map(e=>[e,new Set(['doc'])]))};
}
test('manual advance and refund permit only one noncash expense',()=>{
 const input=fixture(),[item]=reviewReports(input);
 assert.equal(item.line.amount,9900);
 assert.equal(item.line.bankId,undefined);
 assert.equal(item.line.credit,'117 · Uang muka kegiatan');
 input.entries.push(item.line);
 assert.equal(reviewReports(input)[0].journal,item.line.source);
 assert.equal(reviewReports(input)[0].line,undefined);
});
test('do not post disputed, partial, wrong-account, reused or unapproved reports',()=>{
 for(const change of [v=>v.entries.pop(),v=>v.documents.clear(),v=>v.entries[0].amount++,v=>v.entries[1].project='YG',
 v=>v.entries[1].credit='1102 · Bank',v=>v.report.date='2026-01-02',v=>v.report.approved=false,
 v=>v.request.reports.push({...v.report}),v=>v.request.id='UM-2025-001',v=>v.entries.push({...v.entries[0]}),
 v=>v.entries.push({credit:'117 · Uang muka kegiatan',project:'ARC3',amount:9900})]){
  const input=fixture();change(input);assert.ok(reviewReports(input).every(x=>!x.line));
 }
});
test('reviewed correspondence is identified by both record and message and never overrides an existing UM',()=>{
 const r={id:'MAIL-1A25BBA2C98F977A',sourceEmailId:'1a25bba2c98f977a',type:'PJUM'};
 assert.ok(reviewedCorrespondence(r).claim);
 assert.equal(reviewedCorrespondence({...r,sourceEmailId:'other'}),null);
 assert.equal(reviewedCorrespondence({...r,parentUmId:'um1'}),null);
});
test('only director can book once and no bank record changes',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE finance_settings(setting_key TEXT PRIMARY KEY,setting_value TEXT)');
 const DB={batch:async stmts=>stmts.map(s=>s.run()),prepare(sql){const s=db.prepare(sql);let a=[];
 return {first:()=>s.get(...a),all:()=>({results:s.all(...a)}),bind(...args){a=args;return this},run:()=>({meta:s.run(...a)})}}};
 await install(DB);
 const input=fixture(),origin='https://example.org',line=reviewReports(input)[0].line;
 const submit=(owner,l)=>controls(new Request(origin+'/finance/controls',{method:'POST',headers:{origin},body:new URLSearchParams({action:'pjums',line:JSON.stringify(l),rev:0})}),{DB,APP_ORIGIN:origin},{email:'director'},owner,()=>input);
 assert.equal((await submit(false,line)).status,403);
 assert.equal((await submit(true,{...line,amount:10000})).status,409);
 assert.equal((await submit(true,line)).status,303);
 assert.equal((await submit(true,line)).status,409);
 assert.deepEqual(db.prepare('SELECT setting_key FROM finance_settings').all().map(x=>x.setting_key),['journal_pjum_posting:um1']);
 assert.equal(db.prepare('SELECT actor FROM yg_book_log').get().actor,'director');
});
test('a residual opening is settled by the existing receipt only',()=>{
 const v=fixture();
 v.request.id='UM-2025-022';v.report.id='PJUM-2025-020';v.entries[1].bankId='2026:0';v.entries[1].source='receipt';
 v.register.opening={rows:[{date:'2026-01-01',code:'117',d:1,c:0,notes:v.request.id}]};
 assert.equal(reviewReports(v)[0].settled,'receipt');
 assert.equal(reviewReports(v)[0].line,undefined);
 v.register.opening.rows[0].d=100;
 assert.equal(reviewReports(v)[0].settled,undefined);
});
test('combined opening requires both confirmed allocations, separate projects and no prior expense',()=>{
 const v=fixture(),r=v.request;
 r.id='UM-2025-023';r.amount=30000;r.approved=29700;r.refund=300;
 v.report.id='PJUM-2026-EMAIL-022';v.report.date='22 Jan 2026';
 r.reports.push({...v.report,id:'PJUM-2025-SPM25-04',date:'8 Jan 2026',amount:19800,url:'https://example.org/second'});
 v.register.opening={rows:['PPCF','SPM'].map((name,i)=>({date:'2026-01-01',code:'117',d:100*(i+1),c:0,notes:r.id,name}))};
 v.entries=['PPCF','SPM25'].map((project,i)=>({...v.entries[1],date:'2026-01-22',bankId:'2026:'+[8,2][i],amount:100*(i+1),project}));
 v.documents=new Map(v.entries.map(e=>[e,new Set(['proof'])]));
 const pair=reviewReports(v);
 assert.deepEqual(pair.map(x=>x.line?.project),['PPCF','SPM25']);
 v.entries.push(...pair.map(x=>x.line));
 assert.ok(reviewReports(v).every(x=>x.journal&&!x.line));
 v.entries.length=1;
 assert.ok(reviewReports(v).every(x=>!x.line));
});
test('equal prior expense requires distinct, documented funding and report',()=>{
 const v=fixture();
 v.entries[0].stage='Pencairan UM '+v.request.number;
 const a={...v.entries[0],bankId:'2026:1',requestId:'prior',stage:'Pencairan UM',date:'2026-01-02',amount:9900,advance:'other'};
 const e={posted:true,requestId:'prior',project:'ARC3',source:'old',stage:'Realisasi PJUM',credit:a.debit,date:'2026-01-22',amount:a.amount,reports:[{id:'old-report',url:'https://example.org/old'}]};
 v.entries.push(a,e);
 assert.equal(reviewReports(v)[0].line,undefined);
 v.documents.set(a,new Set(['proof']));
 assert.ok(reviewReports(v)[0].line);
 e.reports[0].url=v.report.url;
 assert.equal(reviewReports(v)[0].line,undefined);
 e.reports[0].url='https://example.org/old';
 a.bankId=v.entries[0].bankId;
 assert.equal(reviewReports(v)[0].line,undefined);
});
test('bulk approval is retained for verified non-Mandiri correspondence',()=>{
 const r={id:'PJUM-2026-EMAIL-012',sourceEmailId:'19cd47d29218fae1',code:'10/YG_PF/II/2026',advanceAmount:55732000,amount:55610000,type:'PJUM',status:'Disetujui'};
 assert.match(reviewedCorrespondence(r).note,/BRKS/);
 assert.equal(r.status,'Disetujui');
 assert.equal(reviewedCorrespondence({...r,amount:12}),null);
});

test('SPM25 reconciles a split receipt once and preserves source and cash',()=>{
 const um={type:'UM',id:'UM-2025-015B',project:'SPM25',amount:41410000,status:'Dicairkan'};
 const p={type:'PJUM',parentUmId:um.id,id:'PJUM-2025-015B',amount:41310000,status:'Disetujui',bankDate:'2025-11-19',bankAmount:100000};
 const reg=integrateFinance([um,p],[],null);
 for(const register of [reg,integrateFinance(reg.records,[],null)]){
  const r=register.projects[0].requests[0];
  assert.equal(r.approved,4140000000);
  assert.equal(r.refund,1000000);
  assert.equal(r.outstanding,0);
  assert.equal(r.settlements.length,1);
  assert.equal(register.records[1].bankAmount,100000);
  assert.equal(register.totals.cashIn,0);
  const [item]=reviewReports({register,entries:[],documents:new Map()});
  assert.match(item.reason,/donasi/);
  assert.equal(item.line,undefined);
 }
 assert.equal(p.amount,41310000);
 assert.equal(integrateFinance([um,{...p,bankAmount:90000}],[],null).records[1].amount,41310000);
});
test('BRKS source and amount must agree even for normalized document numbers',()=>{
 const p={id:'PJUM-2026-EMAIL-012',sourceEmailId:'19cd47d29218fae1',documentNumber:'10 / YG-PF / II / 2026',amount:55610000,type:'PJUM',status:'Disetujui'};
 assert.match(reviewedCorrespondence(p).note,/BRKS/);
 for(const patch of [{advanceAmount:123},{sourceEmailId:'other'},{parentUmId:'other'},{amount:123}]){
  assert.equal(reviewedCorrespondence({...p,...patch}),null);
 }
});

test('audit labels require the same historical project, report and amount',()=>{
 const report={id:'PJUM-2025-014A',approved:true,amount:6379740000};
 const p={id:'ARC3',requests:[{id:'UM-2025-014',reports:[report]}]};
 const review=()=>reviewReports({register:{projects:[p]},entries:[]})[0];
 assert.match(review().reason,/sesuai GL/);
 assert.equal(review().line,undefined);
 p.id='ARC2';
 assert.doesNotMatch(review().reason,/sesuai GL/);
 p.id='ARC3';report.amount++;
 assert.doesNotMatch(review().reason,/sesuai GL/);
});

test('exact BRKS attachment with legacy operational label never creates a Mandiri entry',()=>{
 const p={type:'PJUM',id:'PJUM-2026-EMAIL-012',status:'Disetujui',code:'-',project:'Operasional YG',
  title:'Pembelian Peralatan dan Persiapan Kegiatan',amount:55610000,document_url:'https://mail.google.com/mail/u/0/#all/19cd47d29218fae1'};
 const reg=integrateFinance([p],[],null);
 assert.match(reg.correspondence[0].note,/122.000/);
 assert.equal(reg.records[0].project,'YG_PF · BRKS');
 assert.equal(reg.projects.length,0);
 assert.equal(reg.warnings.length,0);
 for(const bad of [{amount:1},{sourceEmailId:'other'},{document_url:p.document_url+'x'},{advanceAmount:5000}]){
  const data=integrateFinance([{...p,...bad}],[],null);
  assert.equal(data.correspondence.length,0);
  assert.equal(data.warnings.length,1);
 }
});
test('archive controls still flag conflicts and duplicate IDs',async()=>{
 const {inspect}=await import('../src/finance-controls.mjs');
 const report={id:'PJUM-2025-014A',number:'first',approved:true,amount:6379740000};
 const request={id:'UM-2025-014',reports:[report]};
 const register={projects:[{id:'ARC3',requests:[request]}]};
 const issues=()=>inspect([],[],new Map(),x=>x,register).issues;
 assert.equal(issues().length,0);
 report.amount++;
 assert.equal(issues().length,1);
 report.amount--;
 request.reports.push({...report});
 assert.equal(issues().length,2);
});
test('BRKS references reconcile without a journal or a second project receipt',async()=>{
 const {renderReview}=await import('../src/finance-pjum-review.mjs');
 const row={id:'PJUM-2026-EMAIL-012',sourceEmailId:'19cd47d29218fae1',title:'Pembelian Peralatan dan Persiapan Kegiatan',amount:55610000,type:'PJUM',status:'Disetujui'};
 const reg=integrateFinance([row,row],[],null);
 const [pf]=reg.correspondence;
 assert.equal(reg.correspondence.length,1);
 assert.equal(pf.advance,pf.actual+pf.refund);
 assert.match(renderReview([],reg.correspondence,false,'',[]),/Mutasi BRKS dan kas PF/);
 assert.equal(reg.totals.cashIn,0);
 assert.equal(reg.totals.cashOut,0);
 assert.equal(reg.totals.pjumApproved,0);
});
