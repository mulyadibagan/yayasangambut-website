import test from 'node:test';
import assert from 'node:assert/strict';
import {explicitRecipient} from '../src/pjum-excel.mjs';
import {scanBatch,retryImage} from '../src/pjum-evidence.mjs';
import jpeg from 'jpeg-js';
test('only explicit non-conflicting recipient labels',()=>{
 for(const prefix of ['a.n.','a/n','atas nama','Penerima:'])assert.equal(explicitRecipient('Transport '+prefix+' Sari Desa Dayun'),'Sari');
 assert.equal(explicitRecipient('Transport','Rasid Siregar'),'Rasid Siregar');
 for(const line of ['Transport Dayun','Transport a.n. A a.n. B','Transport A.Nasir','Pembelian 500 buah'])assert.equal(explicitRecipient(line),'');
 assert.equal(explicitRecipient('a.n. Ani','Sari'),'');
});
test('retry keeps original, bounds longest edge and preserves page proportions',()=>{
 const bytes=jpeg.encode({width:800,height:1600,data:new Uint8Array(800*1600*4).fill(255)},90).data;
 const copy=bytes.slice(0);const result=retryImage({bytes,mime:'image/jpeg'});
 const output=jpeg.decode(result.bytes);
 assert.equal(output.width,720);assert.equal(output.height,1440);assert.deepEqual(bytes,copy);
});
test('truncated output never passes even with JSON and errors omit provider details',async()=>{
 const env={MEDIA:{get:async()=>({arrayBuffer:()=>new ArrayBuffer(1)})},AI:{run:async()=>({choices:[{finish_reason:'length',message:{content:'{"recipient":"A","amount":1,"receipt_no":"1","date":"2026-12-01"}'}}]})}};
 const pages=[{file_id:'f',page:1,file:{mime:'image/png',storage_key:'test'}}];
 const [row]=await scanBatch(env,pages);
 assert.ok(row.result.retried);assert.match(row.result.error,/terpotong/);
 env.AI.run=async()=>{throw Error('private')};
 const [failed]=await scanBatch(env,pages);assert.doesNotMatch(failed.result.error,/private/);
});
