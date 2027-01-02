import {test} from 'node:test';
import assert from 'node:assert/strict';
import {participant,scanIndex} from '../src/finance-scoped-mail.mjs';
import {staffMoves} from '../src/payroll-data.mjs';
const address='rienaprasiddha@yayasangambut.org';
test('message-level address, never display name, quoted reply or another thread participant',()=>{
 for(const name of ['From','To','Cc'])assert.equal(participant([{name,value:'Other <test@example.org>, Riena <'+address.toUpperCase()+'>'}]),true);
 for(const value of [address+'.invalid','not'+address,'"'+address+'" <test@example.org>','Riena <other@example.org>'])assert.equal(participant([{name:'To',value}]),false);
 assert.equal(participant([{name:'Subject',value:address}]),false);
});
test('metadata only, no payment or sending, scoped scan repeats without duplicate links',async()=>{
 let raw=null;
 const env={DB:{prepare(sql){assert.match(sql,/finance_settings/);return {bind(key,v){assert.equal(key,'finance_riena_index_v1');return {first:async()=>({setting_value:raw}),run:async()=>{raw=v;return {meta:{changes:1}}}}}}}}};
 const ids=['aaaaaaaaaaaa','bbbbbbbbbbbb','cccccccccccc'];
 const fetcher=async(url,options)=>{
  assert.equal(options.method||'GET','GET');
  const u=new URL(url);
  if(u.searchParams.has('q')){
   assert.ok(u.searchParams.get('q').includes('cc:'+address));
   return Response.json({messages:[...ids,ids[0]].map(id=>({id}))});
  }
  assert.equal(u.searchParams.get('format'),'metadata');
  const id=u.pathname.split('/').at(-1);
  return Response.json({id,internalDate:Date.now(),payload:{headers:[{name:'To',value:id===ids[1]?'other@example.org':address},{name:'Subject',value:id===ids[2]?'Undangan kegiatan':'Invoice kegiatan'}]}});
 };
 const run=()=>scanIndex(env,async()=>'test',fetcher);
 assert.equal((await run()).added,1);
 const repeated=await run();assert.equal(repeated.added,0);assert.equal(repeated.records.length,1);
});
test('future staff movements require a unique matching register and full distribution',()=>{
 const m={id:'2028-move',from:'P',to:'STAFF',value:123,date:'2028-01-01',recovered:0,items:[{name:'Ali',amount:123}]};
 const read=(moves,posted=[m])=>staffMoves({liveTransfers:moves,transfers:posted});
 assert.deepEqual(read([m]),[m]);assert.throws(()=>read([m,m]));assert.throws(()=>read([m],[]));
 assert.throws(()=>read([{...m,value:50}]));assert.throws(()=>read([{...m,items:[{name:'Ali',amount:10}]}]));
});