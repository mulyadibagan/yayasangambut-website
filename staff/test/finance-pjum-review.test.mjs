import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {reviewReports} from '../src/finance-pjum-review.mjs';
import {reviewedCorrespondence} from '../src/finance-integration.mjs';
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
