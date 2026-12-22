import test from 'node:test';
import assert from 'node:assert/strict';
import {receiptChecks,parseReading,scanBatch} from '../src/pjum-evidence.mjs';
const item={file_id:'pdf',page:1,date:'2026-11-29',receipt_no:'05',recipient:'Warung',subtotal:85000,description:'Konsumsi'};
function check(fields){
 const report={items:[item]};
 return receiptChecks(report,[{id:'pdf',purpose:'pjum',pages:1}],[{file_id:'pdf',page:1,result:{recipient:'Warung',description:'Konsumsi',...fields}}]).rows[0];
}
test('APRIL date conflict and vendor references cannot pass by agreement with Excel',()=>{
 const a=parseReading({date_text:'29 November 2026',date:'2026-05-29',receipt_no:'611693556721',amount:85000,currency:'IDR'});
 assert.equal(a.date,null);assert.ok(a.date_conflict);assert.equal(a.receipt_no,null);assert.equal(a.vendor_reference,'611693556721');
 assert.equal(parseReading({date_text:'31/02/2026'}).date,null);
 assert.equal(parseReading({date_text:'29 Nov 2026'}).date,item.date);
 const b=check(parseReading({date_text:'29/11/2026',receipt_no:'5',vendor_reference:'611693556721',amount:'Rp 85.000'}));
 assert.equal(b.warnings.length,0);
 assert.ok(b.comparisons.every(c=>c.status==='Cocok'));
});
test('GEC foreign totals and unknown currencies never become rupiah',()=>{
 for(const amount of ['RM 135.00','RM130','MYR 135',130]){
  const a=parseReading({currency:'MYR',amount,receipt_no:'A-A6UEELUWWMHJAV'});
  assert.equal(a.receipt_no,null);assert.equal(a.amount,null);assert.equal(a.currency,'MYR');
  assert.ok(check(a).warnings.length);
 }
 assert.equal(parseReading({currency:null,amount:135}).amount,null);
 const old=check({amount:135,receipt_no:'A-A6UEELUWWMHJAV'});
 assert.equal(old.result.amount,null);assert.equal(old.result.original_amount,135);
});
test('retry cannot overwrite foreign totals or inconsistent dates',async()=>{
 let n=0;
 const env={MEDIA:{get:async()=>({arrayBuffer:()=>new ArrayBuffer(1)})},AI:{run:async()=>({response:++n===1?
 {amount:135,currency:'MYR',date:'2026-05-29'}:{amount:135,currency:'IDR',date:'2026-11-29',receipt_no:'05'}})}};
 const [a]=await scanBatch(env,[{file_id:'pdf',page:1,file:{mime:'image/png',storage_key:'test'}}]);
 assert.equal(a.result.amount,null);assert.equal(a.result.date,null);assert.ok(a.result.date_conflict);
});
