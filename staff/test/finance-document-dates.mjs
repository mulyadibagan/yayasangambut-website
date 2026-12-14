import test from 'node:test';
import assert from 'node:assert/strict';
import {journalPreview} from '../src/finance-journal.mjs';
import {applyDocumentDates} from '../src/finance-document-dates.mjs';
import {bankNoteSignature} from '../src/pjum-match.mjs';
const bank={id:'2026:1',reference:'ref',project:'ARC3',date:'2026-05-05',debit:100000,credit:0};
const text=`Tanggal dokumen PJUM | ARC3 | u
r1 | 600 | 2026-05-19 | https://docs.google.com/spreadsheets/d/abcdefghijklmnop/edit
r2 | 350 | 2026-06-02 | https://docs.google.com/spreadsheets/d/qrstuvwxyzabcdef/edit`;
const note={by:'mulyadi@yayasangambut.org',text,at:'2026-06-10',signature:bankNoteSignature([bank])};
function run(notes=[note],rows=[bank]){
 const r={id:'u',number:'UM',paid:true,paymentDate:bank.date,amount:100000,approved:95000,refund:5000,reimbursement:0,
  reports:[{id:'r1',number:'A',approved:true,amount:60000},{id:'r2',number:'B',approved:true,amount:35000}],
  settlements:[{kind:'refund',reportId:'r1',amount:3000,date:'2026-05-20'},{kind:'refund',reportId:'r2',amount:2000,date:'2026-06-02'}]};
 const project={id:'ARC3',requests:[r]};
 applyDocumentDates([project],rows,new Map([[bank.id,notes]]),'2026-12-14');
 assert.ok(r.reports.every(x=>!x.approvalDate));
 return journalPreview(project).entries;
}
test('one debit, two dated realizations, two refunds',()=>{
 const entries=run();
 assert.equal(entries.length,5);
 assert.equal(entries.filter(e=>e.stage==='Pencairan UM').length,1);
 assert.deepEqual(entries.filter(e=>e.stage==='Realisasi PJUM').map(x=>[x.source,x.date,x.amount]),[['A','2026-05-19',60000],['B','2026-06-02',35000]]);
 assert.equal(entries.reduce((s,e)=>s+e.amount,0),200000);
});
test('reject altered, ambiguous, revoked or unauthorized dates as a set',()=>{
 for(const change of [{text:text.replace('350','351')},{text:text.replace('qrstuvwxyzabcdef','abcdefghijklmnop')},{by:'other'},{signature:'old'},{text:text.replace('05-19','04-19')}])
  assert.equal(run([{...note,...change}]).length,4);
 assert.equal(run([note],[bank,bank]).length,4);
 assert.equal(run([note,{...note,at:'2026-06-11',text:text.split('\n')[0]+'\nCABUT'}]).length,4);
});
test('browser form line endings match the same reports, including later cancellation',()=>{
 for(const sep of ['\r\n','\r']){
  const form={...note,text:text.replaceAll('\n',sep)};
  assert.deepEqual(run([form]),run());
  const cancel={...note,at:'2026-06-11',text:text.split('\n')[0]+sep+'CABUT'};
  assert.equal(run([note,cancel]).length,4);
 }
});
