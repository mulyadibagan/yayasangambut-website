import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../src/april-project-cash.mjs',import.meta.url),'utf8');
const trace=runInNewContext('('+source.match(/function dayunSalaryTrace\([\s\S]*?\n\}/)[0]+')');
const closing={asOf:'2026-12-20',bankClosing:100};
const d={id:'a',date:'2026-12-01',amount:50,bankMatched:true,allocations:[{kind:'salary',cluster:'APRIL',amount:30},{kind:'salary',cluster:'OTHER',amount:20}]};
const report={sourceAsOf:closing.asOf,bankBalance:100,salaryReserve:90,donations:[d,{...d,id:'b'}]};
test('only matched APRIL salary portions count, once per receipt',()=>{
 const result=trace(report,closing);
 assert.equal(result.total,60);
 assert.equal(result.lines.length,2);
 assert.equal(result.lines[0].amount,30);
 assert.equal(report.bankBalance,100);
});
test('duplicate, unmatched, incomplete and stale records do not show a false total',()=>{
 for(const changed of [{id:'a'},{bankMatched:false},{amount:10},{date:'2026-12-30'}])assert.equal(trace({...report,donations:[d,{...d,id:'b',...changed}]},closing),null);
 for(const change of [{sourceAsOf:'2026-12-19'},{bankBalance:80},{salaryReserve:null},{donations:[]}])assert.equal(trace({...report,...change},closing),null);
});
