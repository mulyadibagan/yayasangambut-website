import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';

test('concurrent dashboard reads share one GET only until settlement',async()=>{
 const source=readFileSync(new URL('../finance-ui/live-bank.tsx',import.meta.url),'utf8');
 const js=stripTypeScriptTypes(source.slice(source.indexOf('const bankReads='),source.indexOf('export function useRegisterFeed')));
 let calls=0,ok=true;
 const read=Function('fetch',js+';return readBankFeed')(async(url,options)=>{
  calls++;
  assert.equal(options.cache,'no-store');
  assert.equal(options.method,undefined);
  return {ok,json:async()=>url};
 });
 const path='/finance/bank/api';
 const batch=Array.from({length:12},()=>read(path));
 assert.equal(calls,1);
 await Promise.all([...batch,read(path+'?view=history')]);
 assert.equal(calls,2);
 ok=false;
 await assert.rejects(read(path));
 ok=true;
 assert.equal(await read(path),path);
 assert.equal(calls,4);
});
