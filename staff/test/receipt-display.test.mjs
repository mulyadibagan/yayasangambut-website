import {test} from 'node:test';
import assert from 'node:assert/strict';
import {receiptDisplayFiles,receiptDetailView} from '../src/receipt-display.mjs';
const pdf={mime:'application/pdf',purpose:'pjum',size:3};
const files=['original','revision','different','missing'].map(id=>({...pdf,id}));
const read=async id=>{
 if(id==='missing')throw Error('unavailable');
 return new TextEncoder().encode(id==='different'?'abc':'xyz');
};
test('show only one identical PJUM PDF, keep linked ID and other proof types',async()=>{
 const all=[...files,{...pdf,id:'refund',purpose:'settlement'},{...pdf,id:'excel',mime:'application/xlsx'}];
 for(const id of ['original','revision']){
  const items=Array.from({length:23},(_,i)=>({file_id:id,page:i+1}));
  const before=structuredClone({all,items});
  const rows=await receiptDisplayFiles(all,items,read);
  assert.deepEqual(rows.filter(f=>!f.duplicate_of).map(f=>f.id),[id,'different','missing','refund','excel']);
  assert.equal(rows.find(f=>f.duplicate_of).duplicate_of,id);
  assert.deepEqual({all,items},before);
 }
});
test('prefer latest unlinked copy and never hide truncated reads',async()=>{
 const rows=await receiptDisplayFiles(files,[],read);
 assert.equal(rows[0].duplicate_of,'revision');
 assert.deepEqual(await receiptDisplayFiles(files,[],async()=>new Uint8Array(1)),files);
 let reads=0;
 await receiptDisplayFiles([files[0]],[],()=>reads++);
 assert.equal(reads,0);
});

test('GET hides unused identical PDF even on old clients and accepts stream bodies',async()=>{
 const data={files,report:{items:Array.from({length:23},(_,i)=>({file_id:'revision',page:i+1}))},checks:{matched:69},ocr:[{file_id:'original'}]};
 const snapshot=structuredClone(data);
 const get=async id=>id==='original'?{body:await read(id)}:new Response(await read(id));
 const view=await receiptDetailView(data,get);
 assert.deepEqual(view.files.map(f=>f.id),['revision','different','missing']);
 assert.equal(view.report,data.report);
 assert.equal(view.checks,data.checks);
 assert.equal(view.ocr,data.ocr);
 assert.deepEqual(data,snapshot);
 data.report.items[0].file_id='original';
 assert.equal((await receiptDetailView(data,get)).files.length,4);
});
