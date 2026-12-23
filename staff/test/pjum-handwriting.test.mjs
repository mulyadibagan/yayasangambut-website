import test from 'node:test';
import assert from 'node:assert/strict';
import jpeg from 'jpeg-js';
import {parseReading,withMargin,receiptChecks} from '../src/pjum-evidence.mjs';

test('ink inset is separate from source; blank margins stay unchanged',()=>{
 const width=600,height=900,data=new Uint8Array(width*height*4).fill(255);
 const encode=()=>({mime:'image/jpeg',bytes:jpeg.encode({width,height,data},95).data});
 const blank=encode();
 assert.equal(withMargin(blank),blank);
 for(let y=8;y<28;y++)for(let x=540;x<544;x++)data.fill(170,(y*width+x)*4,(y*width+x)*4+3);
 const img=encode(),original=Uint8Array.from(img.bytes);
 const result=jpeg.decode(withMargin(img).bytes);
 assert.deepEqual(Uint8Array.from(img.bytes),original);
 assert.equal(result.width,width);
 assert.ok(result.height>height);
 assert.ok(result.data.slice(0,width*(result.height-height)*4).some(x=>x<120));
});
test('printed rental payment requires both totals and unit arithmetic; no fabricated payment',()=>{
 const rental={document_type:'rental',currency:'IDR',amount:'Rp 950.000',unit_price:'950.000',units:3,paid_total:'Rp 2.850.000,-',jumlah:'2.850.000',departure_date:'7 Desember 2026'};
 const read=extra=>parseReading({...rental,...extra});
 assert.equal(read({}).amount,2850000);
 assert.equal(read({}).date,'2026-12-07');
 for(const extra of [{jumlah:null},{paid_total:null},{units:4},{currency:'MYR'},{amount:'500.000'},{jumlah:1000000},{document_type:'receipt'}])assert.equal(read(extra).amount,null);
 assert.equal(read({date:'2026-12-08'}).date,null);
 assert.equal(parseReading({document_type:'lodging',checkout_date:'11.12.2026'}).date,'2026-12-11');
 assert.equal(parseReading({document_type:'lodging',checkout_date:'11.12.2026',payment_date:'10.12.2026'}).date,'2026-12-10');
});
test('different spellings stay distinct and missing receipt numbers never follow page order',()=>{
 const item={recipient:'Sari',file_id:'f',page:2,receipt_no:'2',date:'2025-10-01',subtotal:100};
 const proof={...item,amount:100,recipient:'Sara',receipt_no:null};
 const checks=receiptChecks({items:[item]},[{id:'f',purpose:'pjum',pages:2}],[{file_id:'f',page:2,result:proof}]);
 assert.equal(checks.matched,0);
 assert.deepEqual(checks.rows[0].comparisons.map(c=>c.status),['Belum terbaca','Berbeda','Cocok','Cocok']);
});
