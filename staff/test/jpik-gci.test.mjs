import test from 'node:test';
import assert from 'node:assert/strict';
import {jpikId,jpikBudget,jpikCash,jpikAccess} from '../src/jpik-gci.mjs';
import {projectSource,advanceProjects,linkAdvanceProject,projectCommitments} from '../src/advance-projects.mjs';
const pic={email:'zamharier@yayasangambut.org'};
test('JPIK GCI: one master, three ceilings, no advances created',async()=>{
 assert.equal(advanceProjects.filter(p=>p.id===jpikId).length,1);
 assert.deepEqual(jpikBudget().map(a=>a.budget),[5000000,50000000,1000000]);
 const source=await projectSource({},pic,jpikId);
 const summary=projectCommitments(source,[]);
 assert.equal(summary.activities.flatMap(a=>a.detailLines).length,9);
 assert.ok(summary.activities.every(a=>a.remaining===a.budget&&!a.pending&&!a.disbursed&&!a.draft));
 assert.equal(jpikAccess({...pic,disabled:true}),false);
 await assert.rejects(projectSource({},{email:'other@example.org'},jpikId));
 const data={project_id:jpikId,items:[{activity_code:'GCI-A',subtotal:5000000}]};
 await assert.rejects(linkAdvanceProject({},{email:'rienaprasiddha@yayasangambut.org'},data));
 const payload=await linkAdvanceProject({},pic,data);
 assert.equal(projectCommitments(source,[{id:'test-a',payload,status:'submitted'}]).activities[0].remaining,0);
 const html=await jpikCash({cashAvailable:true,projects:[]},summary).text();
 assert.match(html,/Saldo tercatat<strong>Rp0/);
 assert.match(html,/Rp56.000.000/);
});test('GCI group previews have nine distinct items and explicit units',()=>{
 const groups=jpikBudget();
 assert.deepEqual(groups.map(a=>a.detailLines.length),[3,5,1]);
 const lines=groups.flatMap(a=>a.detailLines);
 assert.equal(new Set(lines.map(l=>l.description.split(' ')[0])).size,9);
 for(const l of lines){
  assert.equal(l.frequencyUnit,'kali');
  assert.equal(l.durationUnit,'hari');
 }
});

test('combined choices keep the original ceilings and allocation codes',async()=>{
 const item=(code,subtotal)=>({activity_code:'GCI-'+code,subtotal});
 const link=items=>linkAdvanceProject({},pic,{project_id:jpikId,items});
 const a=item('A',5000000),b=item('B',50000000),c=item('C',1000000);
 for(const items of [[a,b],[a,b,c]]){
  const data=await link(items);
  assert.deepEqual(data.allocations.map(r=>r.code),items.map(r=>r.activity_code));
  assert.ok(data.allocations.every(r=>r.budget===r.amount));
 }
 await assert.rejects(link([a,c]));
 await assert.rejects(link([a,b,item('A',1)]));
});

test('Ariel: UM A+B then PJUM A+B+C reserves C once, including before settlement',async()=>{
 const {checkJpikCommitment}=await import('../src/advance-projects.mjs');
 const source=await projectSource({},pic,jpikId);
 const items=jpikBudget().map(g=>({activity_code:g.code,subtotal:g.budget}));
 const link=items=>linkAdvanceProject({},pic,{project_id:jpikId,items});
 const payload=await link(items.slice(0,2)),report={items,total:56000000},c=await link(items.slice(2));
 checkJpikCommitment(source,[],payload,report);
 assert.equal(payload.allocations.reduce((n,a)=>n+a.amount,0),55000000);
 for(const status of ['pjum_submitted','pjum_checked','settlement','closed']){
  const row={id:'ariel',status,payload,report};
  const summary=projectCommitments(source,[row]);
  assert.deepEqual(summary.activities.map(a=>a.remaining),[0,0,0]);
  assert.deepEqual(summary.activities.map(a=>a.reported),[5000000,50000000,1000000]);
  assert.equal(summary.activities.reduce((sum,a)=>sum+a.disbursed,0),55000000);
  assert.throws(()=>checkJpikCommitment(source,[row],c,null),/GCI-C/);
 }
 assert.throws(()=>checkJpikCommitment(source,[{id:'other',payload:c,status:'submitted'}],payload,report),/GCI-C/);
 assert.throws(()=>checkJpikCommitment(source,[],payload,{items:[{subtotal:1}]}),/Pilih paket/);
 assert.throws(()=>checkJpikCommitment(source,[],payload,{items:[...items,items[2]]}),/GCI-C/);
});
