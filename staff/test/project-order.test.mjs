import test from 'node:test';
import assert from 'node:assert/strict';
import {activeProjectsFirst,isProjectClosed,projectKey} from '../finance-ui/project-order.js';

test('fund position and project cash use the same active-first ordering without changing source rows',()=>{
 const rows=Object.freeze([
  {key:'RESTO',balance:0,closeoutToYG:90},
  {key:'OPEN',balance:0},
  {key:'APRIL',balance:1},
  {key:'SPMCLS',balance:0,fundingPosition:{outstanding:500}},
  {key:'PENABULU',balance:-55},
  {key:'MAEARTH',balance:0,closeoutToYG:30},
  {key:'ARC3',balance:90},
 ].map(Object.freeze));
 const expected=['ARC3','PENABULU','SPMCLS','APRIL','OPEN','RESTO','MAEARTH'];
 const sorted=activeProjectsFirst(rows,'2026-12-25');
 assert.deepEqual(sorted.map(x=>x.key),expected);
 assert.equal(new Set(sorted).size,rows.length);
 assert.equal(rows[0].key,'RESTO');
 assert.deepEqual(activeProjectsFirst(rows.map(({closeoutToYG,...p})=>({...p,closeout:closeoutToYG})),'2026-12-25').map(x=>x.key),expected);
 assert.deepEqual(activeProjectsFirst(rows,'2028-01-01').slice(-2).map(x=>x.key),['RESTO','MAEARTH']);
});
test('preserve unclosed projects and distinguish transfers from closure',()=>{
 for(const p of [{balance:0},{balance:-1},{balance:1,closeout:4},{balance:0,closeout:4,fundingPosition:{outstanding:1}},{balance:0,closeout:4,funds:{advance:1}},{balance:0,closeout:4,closed:false}]){
  assert.equal(isProjectClosed(p),false);
 }
 assert.equal(isProjectClosed({status:'closed'}),true);
 assert.equal(projectKey('__APRIL'),'APRIL');
 assert.equal(projectKey('AK_CORE_2025'),'CORE25');
});

test('confirmed SPM25 and BPDPKS closures remain visible and never mask outstanding funds',()=>{
 for(const key of ['SPM25','BPDPKS']){
  const p=Object.freeze({key,balance:0});
  assert.equal(isProjectClosed(p),true);
  for(const override of [{balance:1},{balance:-1},{closed:false},{status:'active'},{fundAdvance:1},{funds:{advance:1}},{fundingPosition:{outstanding:1}}])
   assert.equal(isProjectClosed({...p,...override}),false);
 }
 const rows=['SPM25','BPDPKS','SPMCLS','CORE26','PENABULU','APRIL','JPIK-GCI-2027'].map(key=>({key,balance:0}));
 const ordered=activeProjectsFirst(rows,'2027-01-01');
 assert.equal(ordered.filter(p=>!isProjectClosed(p)).length,5);
 assert.deepEqual(ordered.slice(-2).map(p=>p.key),['SPM25','BPDPKS']);
});
