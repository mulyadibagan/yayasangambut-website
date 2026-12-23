import test from 'node:test';
import assert from 'node:assert/strict';
import jpeg from 'jpeg-js';
import {scanReceipt,scanBatch,receiptChecks,completeReading} from '../src/pjum-evidence.mjs';
const png=new Uint8Array(1);
const read=response=>scanReceipt({AI:{run:async()=>({response})}},png,'image/png',1);
test('recognizes grouped Indonesian totals and explicit beneficiary labels without changing names',async()=>{
 const r=await read('{"amount":4.300.000,"recipient":"Dibayar Kepada: Anita",}');
 assert.equal(r.amount,4300000);
 assert.equal(r.recipient,'Anita');
 assert.equal((await read('{"currency":"MYR","amount":1.500.000}')).amount,null);
});
test('reject duplicate fields, multiple records and damaged values',async()=>{
 for(const response of ['{"amount":1,"amount":2}','{"amount":1} {"amount":2}','{"amount":4.3.000}', '{"amount":{"amount":4}}'])assert.ok((await read(response)).error);
});
test('first read uses original JPEG and does not see expected worksheet values',async()=>{
 const pixels=new Uint8Array(600*900*4).fill(255);
 for(let i=8;i<24;i++)pixels.fill(40,(i*600+510)*4,(i*600+516)*4);
 const bytes=jpeg.encode({data:pixels,width:600,height:900},95).data;
 let first;
 const env={AI:{run:async(_,payload)=>{first=payload.messages[0].content;return {response:{receipt_no:'4',recipient:'Anita',date:'2025-01-04',amount:4000}}}}};
 const r=await scanReceipt(env,bytes,'image/jpeg',1);
 assert.equal(r.amount,4000);
 assert.equal(first[1].image_url.url,'data:image/jpeg;base64,'+Buffer.from(bytes).toString('base64'));
 assert.match(first[0].text,/Never infer/);
});
test('retry cannot silently replace a conflicting nominal',async()=>{
 let n=0;
 const env={MEDIA:{get:async()=>({arrayBuffer:()=>png.buffer})},AI:{run:async()=>({response:++n===1?{amount:50000,recipient:'Anita'}:{amount:500000,recipient:'Anita',date:'2025-01-04',receipt_no:'4'}})}};
 const [r]=await scanBatch(env,[{file_id:'x',file:{mime:'image/png'},page:1}]);
 assert.equal(r.result.amount,50000);
 assert.equal(completeReading(r.result),false);
 const checks=receiptChecks({items:[{file_id:'x',page:1,subtotal:50000,receipt_no:'4',recipient:'Anita',date:'2025-01-04'}]},[{id:'x',purpose:'pjum',pages:1}],[r]);
 assert.equal(checks.matched,0);
 assert.equal(checks.rows[0].comparisons[2].status,'Belum terbaca');
 assert.ok(r.result.amount_conflict);
});
