import test from 'node:test';
import assert from 'node:assert/strict';
import {stripTypeScriptTypes} from 'node:module';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

// Exercise the UI's own non-JSX filter and download with a memory-only Blob sink.
const source=readFileSync(new URL('../finance-ui/unified-bank.tsx',import.meta.url),'utf8');
function segment(start,end){
 const a=source.indexOf(start),b=source.indexOf(end,a);
 assert.ok(a>=0&&b>a,start);
 return source.slice(a,b);
}
const code=stripTypeScriptTypes([
 segment('const states=', 'type Review'),
 segment('const names:', 'export default function UnifiedBank'),
 segment('const both=', 'const reset='),
 'csv();({count:rows.length,canExport})'
].join('\n'));
const sample=Array.from({length:163},(_,i)=>({
 id:'row-'+i,account:i<160?'BTR':'PKU',date:'2026-01-01',time:'12:00',
 reference:'REF-'+i,description:'Test',projects:['QA'],incoming:10000,outgoing:0,balance:10000,
 status:'Cocok dengan jurnal',review:{journals:['JV-test-'+i]}
}));
async function check(options,count,expected=count){
 let blob,clicks=0;
 const result=runInNewContext(code,{
  data:sample,tab:'ALL',start:'',end:'',query:'',project:'',status:'',kind:'',proof:'',checks:{},...options,
  Blob,URL:{createObjectURL:b=>{blob=b;return 'blob:test'}},setTimeout:()=>{},
  document:{createElement:()=>({click:()=>clicks++})}
 },{timeout:2000});
 assert.equal(result.count,count);
 assert.equal(result.canExport,expected>0);
 assert.equal(clicks,Number(expected>0));
 if(!expected)return;
 const lines=(await blob.text()).split('\r\n').slice(1);
 assert.equal(lines.length,expected);
 assert.equal(new Set(lines.map(l=>l.split(';')[3])).size,expected);
 return lines;
}
test('CSV uses all filtered rows across pages, never the unfiltered register',async()=>{
 assert.equal((source.match(/type="search"/g)||[]).length,1);
 assert.match(source,/onClick=\{csv\} disabled=\{!canExport\}/);
 await check({},163);
 await check({tab:'BTR'},160);
 await check({tab:'PKU'},3);
 assert.match((await check({query:'JV-test-162'},1))[0],/REF-162/);
 await check({query:'REF-162',tab:'BTR'},0);
 await check({query:'REF-162',project:'QA'},1);
 await check({query:'REF-162',start:'2026-01-02'},0);
 await check({query:'REF-162',kind:'out'},0);
 await check({query:'REF-162',status:'review'},0);
 await check({query:'not-present'},0);
});
test('One internal transfer exports both unique legs. Ambiguous exports stay blocked',async()=>{
 const out={...sample[0],incoming:0,outgoing:10000,pair:sample[162].id};
 const incoming={...sample[162],pair:out.id};
 await check({data:[out,incoming],tab:'TR',query:'REF-162'},1,2);
 await check({data:[out]},1,0);
 await check({data:[sample[0],sample[0]]},2,0);
});
