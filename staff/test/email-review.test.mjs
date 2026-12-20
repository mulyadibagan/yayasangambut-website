import {test} from 'node:test';
import assert from 'node:assert/strict';
import {integrateFinance} from '../src/finance-integration.mjs';

test('email review replaces the empty archive amount without paying or duplicating it',()=>{
 const archive=[{type:'UM',id:'source',amount:0,advanceAmount:0,title:'Project',project:'-',status:'Arsip'}];
 const payload={project_id:'PENABULU',legacy:{id:'source',number:'01/YG_PPR/01/26',amount:125,date:'2026-01-03'},emailIntake:{key:'source'},activity:'Project'};
 const row={id:'request',status:'submitted',creator_name:'Applicant',total:125,payload:JSON.stringify(payload),legacy_id:'source'};
 for(const status of ['submitted','checked','approved','disbursed']){
  const data=integrateFinance(archive,[{...row,status}],null);
  assert.equal(data.records.length,1);
  const project=data.projects.find(p=>p.id==='PENABULU');
  assert.equal(project.requests.length,1);
  assert.equal(project.requests[0].number,payload.legacy.number);
  assert.equal(project.requests[0].amount,12500);
  assert.equal(project.umPaid,status==='disbursed'?12500:0);
 }
 assert.equal(archive[0].amount,0);
 const conflict=integrateFinance([{...archive[0],advanceAmount:333}],[row],null);
 assert.ok(conflict.warnings.some(w=>w.id===row.id));
});
