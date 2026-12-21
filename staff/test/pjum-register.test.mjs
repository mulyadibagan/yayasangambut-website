import test from 'node:test';
import assert from 'node:assert/strict';
import {pjumRegister} from '../public/pjum-register.js';

test('combines the current workflow and email reports without counting mirrored records',()=>{
 const native=[{id:'one',number:'UM 01',status:'pjum_draft',actual:55,payload:{project_id:'APRIL',activity:'Kegiatan'},
  report:{report_number:'PJUM 01'}}];
 const archives={projects:[{id:'APRIL',requests:[{id:'um',number:'UM 01',title:'Kegiatan',reports:[
  {id:'PJUM-WORKFLOW-one',number:'PJUM 01',workflowStatus:'pjum_draft',status:'Draf',amount:5500},
  {id:'email',number:'PJUM 02',status:'Disetujui',amount:2000}
 ]}]}],records:[
  {id:'um',type:'UM',sourceEmailId:'1a23147a3523e601'},
  {id:'PJUM-WORKFLOW-one',type:'PJUM',workflowId:'one'},
  {id:'email',type:'PJUM',parentUmId:'um'},
  {id:'copy',type:'PJUM',archiveCopyOf:'email'},
  {id:'unlinked',type:'PJUM',status:'Pemeriksaan Keuangan',amount:40}
 ]};
 const rows=pjumRegister(native,archives);
 assert.equal(rows.length,3);
 assert.deepEqual(Object.fromEntries(rows.map(r=>[r.number,[r.group,r.amount,r.um?.number]])),{
  'PJUM 01':['draft',5500,'UM 01'],'PJUM 02':['done',2000,'UM 01'],unlinked:['review',4000,undefined]});
 assert.match(rows.find(r=>r.number==='PJUM 02').um.url,/1a23147a3523e601$/);
 assert.equal(pjumRegister(native,null).length,1);
});
