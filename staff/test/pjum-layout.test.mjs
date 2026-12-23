import test from 'node:test';
import assert from 'node:assert/strict';
import {pageKind} from '../src/pjum-layout.mjs';
import {mapReceipts,processPjumPair} from '../public/pjum-pair.js';
import {parseReading,receiptChecks,scanBatch} from '../src/pjum-evidence.mjs';
const items=Array.from({length:26},(_,index)=>({receipt_no:String(index+1)}));
const kinds=items.flatMap((_,i)=>[5,9,21].includes(i)?['receipt','spk','continuation']:['receipt']);
test('separate contract headings and linked continuations without inferring from count',()=>{
 assert.equal(pageKind('SURAT PERJANJIAN KONTRAK (SPK)'),'spk');
 assert.equal(pageKind('Pasal 3 PIHAK PERTAMA PIHAK KEDUA'),'continuation');
 assert.equal(pageKind('KWITANSI PEMBAYARAN sesuai SPK'),'receipt');
 assert.equal(pageKind('Surat Perintah Kerja INVOICE'),'unknown');
 const m=mapReceipts(kinds,items);
 assert.deepEqual(m.pages,[1,2,3,4,5,6,9,10,11,12,15,16,17,18,19,20,21,22,23,24,25,26,29,30,31,32]);
 assert.equal(m.links.length,6);
 for(const k of ['unknown','continuation','receipt'])assert.equal(mapReceipts(kinds.with(6,k),items),null);
});
test('unknown extra page stops before saving, classification runs in bounded batches',async()=>{
 const file={filename:'a.pdf',mime:'application/pdf',size:5,purpose:'pjum',id:'p',pages:32};
 const row={files:[file]};let saves=0;
 const args={excel:{name:'a.xlsx'},receipts:{name:file.filename,size:5},selected:row,preview:async()=>({items}),upload:async()=>row,save:async(r,report)=>{saves++;return report},background:async r=>r};
 await assert.rejects(processPjumPair({...args,classify:async()=>['unknown']}),/Jumlah halaman/);
 assert.equal(saves,0);
 const result=await processPjumPair({...args,classify:async(r,f,n)=>kinds.slice(n,n+3)});
 assert.equal(saves,1);assert.equal(result.items[25].page,32);assert.match(result.notes,/28 untuk kuitansi 22/);
});
test('unit rate is not a total, hotel dates in conflict stay unresolved',()=>{
 assert.equal(parseReading({amount:'1.000.000',unit_price:1000000,units:4}).amount,null);
 assert.equal(parseReading({amount:'4.000.000',unit_price:1000000,units:4}).amount,4000000);
 assert.equal(parseReading({amount:100,paid_total:200}).amount,null);
 assert.equal(parseReading({date:'2026-12-08',date_text:'11.12.2026'}).date,null);
});
test('role suffix only, not arbitrary names',()=>{
 const item={receipt_no:'1',recipient:'Sari',file_id:'f',page:1,date:'2025-10-12',subtotal:100};
 const match=recipient=>receiptChecks({items:[item]},[{id:'f',purpose:'pjum',pages:1}],[{...item,result:{...item,recipient,amount:100}}]).matched;
 assert.equal(match('Sari (Ketua Kelompok Tani)'),1);
 assert.equal(match('Sari (orang lain)'),0);
});
test('contract never supplies a payment, even with a nominal and date',async()=>{
 const env={MEDIA:{get:async()=>({arrayBuffer:()=>new ArrayBuffer(1)})},AI:{run:async()=>({document_type:'spk',amount:1000,date:'2025-01-01'})}};
 const [scan]=await scanBatch(env,[{file_id:'p',file:{mime:'image/png'},page:1}]);
 assert.match(scan.result.error,/SPK/);assert.equal(scan.result.amount,undefined);
});
test('short OCR output, no truncated answer accepted as a match',async()=>{
 const inputs=[];
 const env={MEDIA:{get:async()=>({arrayBuffer:()=>new ArrayBuffer(1)})},AI:{run:async(_,input)=>{
  inputs.push(input);
  return {choices:[{finish_reason:inputs.length===1?'length':'stop',message:{content:JSON.stringify({date:'2025-01-01',amount:inputs.length===1?1:2000,recipient:'Warung',receipt_no:'5'})}}]};
 }}};
 const [row]=await scanBatch(env,[{file_id:'f',file:{mime:'image/png'},page:1}]);
 assert.equal(inputs.length,2);
 assert.ok(inputs.every(i=>i.chat_template_kwargs.enable_thinking===false));
 assert.equal(row.result.amount,2000);
});
