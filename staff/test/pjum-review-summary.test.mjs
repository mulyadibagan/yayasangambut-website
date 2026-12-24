import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../public/advances.js',import.meta.url),'utf8');
const summary=runInNewContext('('+source.match(/function pjumReviewSummary\([\s\S]*?\n\}/)[0]+')');
const row={read:true,issues:[],warnings:['Nomor kuitansi perlu diperiksa'],comparisons:[{status:'Belum terbaca'}]};
const done={...row,resolved:true,manual:{status:'matched'}};
for(let i=0;i<=20;i++){
 const rows=Array.from({length:20},(_,j)=>j<i?done:row);
 assert.equal(summary({rows},20),(20-i)+' kuitansi perlu ditinjau · '+i+' dikonfirmasi pelapor dari 20 kuitansi.');
 assert.equal(row.comparisons[0].status,'Belum terbaca');
}
for(const r of [{...done,issues:['missing']},{...done,manual:{status:'needs_fix'}},{...row,read:false},{...row,warnings:[]}]){
 assert.match(summary({rows:[r]},1),/^1 kuitansi/);
}
assert.match(summary({rows:[done],unresolved:1},1),/^1 kuitansi/);
assert.match(summary({rows:[done]},20),/^Menunggu/);
assert.match(summary({rows:[{read:true,comparisons:[{status:'Cocok'}]}]},1),/^0 kuitansi/);
