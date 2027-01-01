import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const js=readFileSync(new URL('../public/advances.js',import.meta.url),'utf8');
const {priorReceiptVersions,visibleFiles}=vm.runInNewContext(js.slice(js.indexOf('function priorReceiptVersions('),js.indexOf('function receiptFile('))+';({priorReceiptVersions,visibleFiles})');
const files=['proof.pdf','proof_Revisi.pdf','other.pdf','cash.pdf'].map((filename,id)=>({id:String(id),filename,purpose:id===3?'settlement':'pjum'}));
const record={files,report:{items:Array.from({length:23},(_,i)=>({file_id:'1',page:i+1}))}};
test('only inactive original moves to history while all 23 links remain selected',()=>{
 const before=structuredClone(record);
 assert.deepEqual(priorReceiptVersions(record),[files[0]]);
 for(const row of record.report.items)assert.deepEqual(visibleFiles(record,row.file_id),files.slice(1));
 assert.deepEqual(visibleFiles(record),files.slice(1));
 assert.deepEqual(record,before);
});
test('never suppress active versions or partially linked evidence',()=>{
 for(const extra of ['0','missing',null]){
  const report={items:[...record.report.items,{file_id:extra}]};
  assert.deepEqual(visibleFiles({files,report}),files);
 }
 assert.deepEqual(visibleFiles({files}),files);
 assert.deepEqual(visibleFiles(record,'0'),files);
 assert.deepEqual(visibleFiles({files,report:{items:[{file_id:'0'}]}}),files);
});
