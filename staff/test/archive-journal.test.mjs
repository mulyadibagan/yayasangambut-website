import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {archiveJournalPlan,writeArchiveJournal,postBankNote} from '../src/finance-journal.mjs';

const date='2026-07-20',paid='2026-07-01';
const rows=[
 {id:'2026:1:0',project:'ARC3',debit:10000,credit:0,date:paid,reference:'CK1'},
 {id:'2026:1:1',project:'PENABULU',debit:3000,credit:0,date:paid,reference:'CK1'},
 {id:'2026:2',project:'PENABULU',debit:7000,credit:0,date:paid,reference:'CK2'},
 {id:'2026:3',project:'PENABULU',credit:1000,debit:0,date,reference:'-'}
];
const projects=['ARC3','PENABULU'].map((id,i)=>{
 const actual=i?90:100,refund=i?1000:0;
 const payments=(i?[30,70]:[100]).map((share,j)=>({bank:'2026:'+(j+1),key:id,actual,share,date,paid}));
 const report={id:'R'+i,amount:actual*100,approved:true,url:'https://example.org/report/'+i,
  autoApproval:{source:'archive_bank_match',payments,refund:i?'2026:3':null}};
 return {id,requests:[{id:'U'+i,number:'UM'+i,paid:true,reports:[report],amount:10000,approved:report.amount,refund,
  settlements:i?[{kind:'refund',reportId:report.id,amount:refund,date,reference:'-'}]:[]}]};
});
const plan=archiveJournalPlan(projects,rows,[],'2026:1');
test('one cheque plus a second installment clears each UM once and links the return by id',()=>{
 assert.equal(plan.length,6);
 assert.deepEqual(plan,archiveJournalPlan(projects,rows,[],'2026:2'));
 for(const id of ['U0','U1']){
  const lines=plan.filter(e=>e.requestId===id);
  assert.equal(lines.filter(e=>e.kind==='pjum').length,1);
  assert.equal(lines.reduce((n,e)=>n+(e.debit.startsWith('117 ')?1:-1)*e.amount,0),0);
 }
 assert.equal(plan.filter(e=>e.bankId==='2026:1').reduce((n,e)=>n+e.amount,0),13000);
 for(const entry of [...plan,{date:paid,credit:'1102 · Bank',amount:13000}]){
  assert.deepEqual(archiveJournalPlan(projects,rows,[entry],'2026:1'),[]);
 }
 for(const missing of rows)assert.deepEqual(archiveJournalPlan(projects,rows.filter(b=>b!==missing),[],'2026:1'),[]);
 assert.deepEqual(archiveJournalPlan(projects.slice(1),rows,[],'2026:2'),[]);
});
test('D1-compatible insert refuses stale snapshots and never partially posts a group',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE finance_settings(setting_key TEXT PRIMARY KEY,setting_value TEXT); INSERT INTO finance_settings VALUES('finance_bank_history_v1','bank')");
 const env={DB:{prepare:sql=>({bind:(...args)=>({run:async()=>({meta:db.prepare(sql).run(...args)})})})}};
 const save=(version,bank='bank')=>writeArchiveJournal(env,plan,bank,version,'director');
 assert.equal(await save(0,'changed'),false);
 db.exec("INSERT INTO finance_settings VALUES('journal_pjum_posting:U1','[]')");
 assert.equal(await save(0),false);
 await assert.rejects(save(1),/UNIQUE/);
 assert.equal(db.prepare("SELECT count(*) AS n FROM finance_settings").get().n,2);
 db.exec("DELETE FROM finance_settings WHERE setting_key='journal_pjum_posting:U1'");
 assert.equal(await save(0),true);
 assert.equal(await save(0),false);
 const posted=db.prepare("SELECT setting_value FROM finance_settings WHERE setting_key GLOB 'journal_*'").all().flatMap(x=>JSON.parse(x.setting_value));
 assert.equal(posted.length,6);
 assert.equal(posted.filter(e=>e.kind==='pjum').reduce((n,e)=>n+e.amount,0),19000);
 db.close();
});
test('posting verified groups is restricted to the finance owner',async()=>{
 const req=new Request('https://example.org/finance/journal/bank-note',{method:'POST',headers:{Origin:'https://example.org'},body:new URLSearchParams({archiveBank:'2026:1'})});
 assert.equal((await postBankNote(req,{},{})).status,403);
});
