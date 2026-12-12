import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {closeProjects} from '../scripts/finance-project-close.mjs';
const digest=createHash('sha256').update('1200,300').digest('hex');
const source={asOf:'2026-12-12',difference:0,transactionCount:156,entries:Array.from({length:156},()=>({allocations:[]})),transfers:[],projectCash:20,ygCash:10.44,bankClosing:30.44,projects:[{key:'RESTO',balance:12,internal:0},{key:'MAEARTH',balance:3,internal:0},{key:'OTHER',balance:5}]};
test('two internal donations conserve cash, unchanged register, replay safe',()=>{
 const c=closeProjects(source,digest);
 assert.equal(c.ygCash,25.44);assert.equal(c.projectCash,5);
 assert.equal(c.bankClosing,source.bankClosing);assert.deepEqual(c.entries,source.entries);
 assert.deepEqual(c.projects.map(p=>p.balance),[0,0,5]);
 assert.deepEqual(c.transfers.map(t=>t.value),[12,3]);
 assert.deepEqual(closeProjects(c,digest),c);
 assert.equal(source.transfers.length,0);
});
test('reject drift and partial close without touching source',()=>{
 assert.throws(()=>closeProjects(source));const c=closeProjects(source,digest);
 c.transfers.pop();assert.throws(()=>closeProjects(c,digest));
});
test('subsequent bank movement stays in the project',()=>{
 const s=structuredClone(source);s.entries.push({allocations:[{bucket:'RESTO',amount:6}]});s.transactionCount++;s.projects[0].balance+=6;s.projectCash+=6;s.bankClosing+=6;
 const c=closeProjects(s,digest);assert.equal(c.projects[0].balance,6);assert.equal(c.ygCash,25.44);
});
