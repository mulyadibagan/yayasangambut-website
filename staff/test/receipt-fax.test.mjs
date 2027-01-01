import {test} from 'node:test';
import assert from 'node:assert/strict';
import {decodeG4} from '../src/receipt-fax.mjs';
import {registerTotal} from '../src/pjum-evidence.mjs';
test('CCITT Group 4 preserves both moving edges and respects BlackIs1',()=>{
 const bytes=Buffer.from('26b1dcc365adadadadadadadadadadadadadada8008008','hex');
 for(const invert of [true,false]){
  const data=decodeG4(bytes,96,16,invert);
  for(let y=0;y<16;y++)for(let x=0;x<96;x++){
   const white=x<3+y||x>=75-y;
   assert.equal(data[y*96+x],white===invert?255:0);
  }
 }
 assert.throws(()=>decodeG4(bytes.slice(0,4),96,16,true));
 assert.throws(()=>decodeG4(bytes,5000,5000,true));
});
test('numbered disbursements require consecutive full pages, one currency and no duplicate recipients by row number',()=>{
 const page=rows=>({type:'payment_list',currency:'IDR',complete:true,rows});
 const a=page('1:100000,2:75000'),b=page('3:100000');
 assert.deepEqual(registerTotal([a,b]),{count:3,sum:275000});
 for(const bad of [a,page('4:100000'),page('3:1.000'),{...b,complete:false},{...b,currency:'USD'},{...b,type:'attendance'}])
  assert.equal(registerTotal([a,bad]),null);
});
