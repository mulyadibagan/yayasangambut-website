import test from 'node:test';
import assert from 'node:assert/strict';
import {refundReview,writeArchiveJournal} from '../src/finance-journal.mjs';
import {applyDocumentDates} from '../src/finance-document-dates.mjs';
import {bankNoteSignature} from '../src/pjum-match.mjs';
const url=i=>'https://docs.google.com/spreadsheets/d/abcdefghijklmnop'+i+'/edit';
const days=['2026-05-05','2026-05-20','2026-06-02'];
const rows=days.map((date,i)=>({id:'2026:'+i,project:'ARC3',date,reference:'99101',credit:[0,3000,2000][i],debit:i?0:100000,evidence:[{url:url(i)}]}));
const text=['Tanggal dokumen PJUM | ARC3 | u','a | 600 | 2026-05-19 | '+url(1),'b | 350 | 2026-06-02 | '+url(2)].join('\r\n');
const note={by:'mulyadi@yayasangambut.org',text,at:'2026-06-03',signature:bankNoteSignature([rows[0]])};
const r={id:'u',number:'U',paid:true,paymentDate:days[0],amount:100000,approved:95000,refund:5000,reimbursement:0,
 reports:[{id:'a',number:'A',approved:true,amount:60000},{id:'b',number:'B',approved:true,amount:35000}],
 settlements:[{kind:'refund',reportId:'a',amount:3000,date:days[1]},{kind:'refund',reportId:'b',amount:2000,date:days[2]}]};
const projects=[{id:'ARC3',requests:[r]}];
const plan=(history=rows,existing=[],id='2026:1')=>refundReview(projects,history,existing,id)?.plan||[];
assert.equal(plan().length,0);
applyDocumentDates(projects,rows,new Map([['2026:0',[note]]]),'2026-12-14');
test('one plan from either refund, no double use',()=>{
 const lines=plan();
 assert.equal(lines.length,5);
 assert.deepEqual(lines,plan(rows,[],'2026:2'));
 assert.deepEqual(lines.map(x=>x.amount),[100000,60000,3000,35000,2000]);
 for(const entry of lines)assert.equal(plan(rows,[entry]).length,0);
 assert.equal(plan([...rows,{...rows[2],id:'2026:3'}]).length,0);
 for(const change of [{evidence:[]},{dateIssue:true},{credit:1},{reference:'-'},{project:'RESTO'}])
  assert.equal(plan([rows[0],rows[1],{...rows[2],...change}]).length,0);
});
test('one atomic batch with three bank keys and one two-line report key',async()=>{
 let batch;
 const env={DB:{prepare:()=>({bind:raw=>({run:async()=>({meta:{changes:(batch=JSON.parse(raw)).length}})})})}};
 assert.ok(await writeArchiveJournal(env,plan(),'raw',0,'owner'));
 assert.equal(batch.length,4);
 assert.equal(new Set(batch.map(x=>x[0])).size,4);
 const group=JSON.parse(batch.find(x=>x[0]==='journal_pjum_posting:u')[1]);
 assert.deepEqual(group.map(x=>x.reports[0].id),['a','b']);
});