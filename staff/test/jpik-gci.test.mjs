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
