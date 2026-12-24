import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const src=readFileSync(new URL('../finance-ui/april-cashflow.tsx',import.meta.url),'utf8');
const body=src.split('function advancePosition(')[1].split('){')[1].split('\n}')[0];
const position=new Function('g','reported','paid','open',body);
const g={donor:100000,refund:10000,other:0,out:115000,balance:-5000};
test('Dayun separates net cash from realization and open UM',()=>{
 const v=position(g,35000,30000,40000);
 assert.deepEqual(v,{used:65000,net:105000,remaining:35000,gap:0,available:0,support:5000});
 assert.equal(position(g,75000,30000,0).net,v.net);
 assert.equal(position(g,75000,30000,0).remaining,-5000);
 assert.equal(position(g,35000,60000,40000).gap,-30000);
});
test('New advance changes cash but not incurred cost. Incomplete figures are withheld',()=>{
 const next=position({...g,donor:120000,balance:15000},35000,30000,40000);
 assert.equal(next.available,15000);
 assert.equal(next.used,65000);
 assert.equal(next.support,0);
 assert.equal(position({...g,donor:0},0,0,0),null);
 assert.equal(position(g,undefined,0,0),null);
 assert.equal(position(g,0,-1,0),null);
});
