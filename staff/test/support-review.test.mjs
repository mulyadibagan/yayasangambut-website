import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewKey,linkKey,checkSupport} from '../src/support-review.mjs';
import {supportRegister} from '../src/support-register.mjs';
const row={id:'2026:700',account:'BTR',date:'2026-02-01',time:'08:00:01',incoming:0,outgoing:5000,balance:7000,status:'Cocok dengan jurnal',allocations:[['P',-3000],['Q',-2000]]};
const urls=['https://drive.google.com/file/d/synthetic-file-01/view','https://docs.google.com/spreadsheets/d/synthetic-file-02/edit'];
const docs=new Map(urls.map(u=>[u,{}]));
const src={matched:true,id:row.id,documents:docs,matches:row.allocations.map(([source,n])=>({amount:-n,date:row.date,source}))};
const reg=new Map([[reviewKey(row),['split',urls.map(linkKey)]]]);
test('review requires both documents, a balanced ledger, exact allocations and distinct postings',()=>{
 const check=(r={},s={},bank=true,book=true)=>checkSupport({...row,...r},{...src,...s},bank,book,reg);
 assert.ok(check());
 assert.ok(check({allocations:[...row.allocations].reverse()}));
 for(const change of [{account:'PKU'},{date:'2026-02-02'},{id:'2026:701'},{balance:7001},{incoming:1},{time:'09:00:01'},{allocations:[['P',-2000],['Q',-3000]]},{status:'Perlu verifikasi'}])assert.ok(!check(change));
 for(const change of [{documents:new Map([[urls[0],{}]])},{matched:false},{matches:[src.matches[0],src.matches[0]]},{matches:[{...src.matches[0],amount:5000}]}])assert.ok(!check({},change));
 assert.ok(!check({},{},false));
 assert.ok(!check({},{},true,false));
 assert.equal(docs.size,2);
});
test('only recognized source links participate in dated review',()=>{
 assert.equal(linkKey(urls[0]),linkKey(urls[0]+'?usp=sharing'));
 assert.ok(!linkKey('https://other.invalid/file/d/synthetic-file-01/view'));
 assert.ok(!linkKey('http://drive.google.com/file/d/synthetic-file-01/view'));
 assert.ok(linkKey('https://mail.google.com/mail/u/0/#all/0123456789abcdef'));
 for(const [k,[type,ids]] of supportRegister){
  assert.match(k,/^[a-f0-9]{64}$/);
  assert.ok(type&&ids.length&&ids.every(id=>/^[a-f0-9]{64}$/.test(id)));
  assert.equal(ids.length,new Set(ids).size);
 }
});
