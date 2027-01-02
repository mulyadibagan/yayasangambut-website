import test from 'node:test';
import assert from 'node:assert/strict';
import {resolve,review,exact} from '../src/finance-document-mail.mjs';
import {invoiceCorrespondence} from '../src/finance-integration.mjs';
const docs=['UM:01/YG-A/12/2026','PJUM:01/YG-A/12/2026','KPB:1','KPB:2','KPB:01/2027'].map((key,i)=>({id:String(i),key}));
const id='abcdef1234567890',messages=[{id,title:'Bukti'}];
test('typed full document numbers only, no lifetime alias guessing',()=>{
 assert.deepEqual(exact('Re: PJUM - 01/YG-A/12/2026',docs),[docs[1]]);
 assert.deepEqual(exact('KPB 01/2027 diajukan',docs),[docs[4]]);
 assert.deepEqual(exact('KPB 1',docs),[]);
 assert.deepEqual(exact('UM 01/YG-A/12/2026',[...docs,docs[0]]),[]);
});
test('one shared receipt, two register links, repeat safe and conflict closed',()=>{
 const input='KPB:1|KPB:2 '+id,links=review(input,messages,docs,{},'now');
 assert.deepEqual(review(input,messages,docs,links,'later'),links);
 assert.throws(()=>review('KPB:2 '+id,messages,docs,links,'later'));
 assert.throws(()=>review(input+'f',messages,docs,{},'later'));
 const [g]=resolve([...messages,...messages],docs,links);
 assert.equal(g.items.length,1);assert.equal(g.targets.length,2);
 assert.equal(resolve(messages,docs.slice(0,3),links)[0].targets.length,0);
});
test('only an unassigned mail copy with verified invoice can become correspondence',()=>{
 const row={id:'MAIL-'+id.toUpperCase(),type:'PJUM',sourceEmailId:id},map=new Map([[id,{id:'one',number:'test'}]]);
 assert.equal(invoiceCorrespondence(row,map).target,'INVOICE:one');
 for(const change of [{parentUmId:'um'},{bankReference:'paid'},{workflowId:'w'},{status:'Disetujui'},{sourceEmailId:'other'}])assert.equal(invoiceCorrespondence({...row,...change},map),null);
});
