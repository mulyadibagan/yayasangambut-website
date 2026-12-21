import test from 'node:test';
import assert from 'node:assert/strict';
import {pjumRegister} from '../public/pjum-register.js';

test('combines the current workflow and email reports without counting mirrored records',()=>{
 const native=[{id:'one',number:'UM 01',status:'pjum_draft',actual:55,payload:{project_id:'APRIL',activity:'Kegiatan'},
  report:{report_number:'PJUM 01'}}];
 const archives={projects:[{id:'APRIL',requests:[{id:'um',number:'UM 01',title:'Kegiatan',reports:[
  {id:'PJUM-WORKFLOW-one',number:'PJUM 01',workflowStatus:'pjum_draft',status:'Draf',amount:5500},
  {id:'claim',number:'KPB 2',amount:4000},
  {id:'email',number:'PJUM 02',status:'Disetujui',amount:2000}
 ]}]}],records:[
  {id:'um',type:'UM',sourceEmailId:'1a23147a3523e601'},
  {id:'PJUM-WORKFLOW-one',type:'PJUM',workflowId:'one'},
  {id:'email',type:'PJUM',parentUmId:'um'},
  {id:'copy',type:'PJUM',archiveCopyOf:'email'},
  {id:'claim',type:'KPB',parentUmId:'um',amount:40},
  {id:'unlinked',type:'PJUM',status:'Pemeriksaan Keuangan',amount:40}
 ]};
 const rows=pjumRegister(native,archives);
 assert.equal(rows.length,2);
 assert.ok(rows.every(r=>r.um&&r.number!=='unlinked'&&r.number!=='KPB 2'));
 assert.deepEqual(Object.fromEntries(rows.map(r=>[r.number,[r.group,r.amount,r.um?.number]])),{
  'PJUM 01':['draft',5500,'UM 01'],'PJUM 02':['done',2000,'UM 01']});
 assert.match(rows.find(r=>r.number==='PJUM 02').um.url,/1a23147a3523e601$/);
 assert.equal(pjumRegister(native,null).length,1);
});

import {attachEmailEvidence} from '../src/um-email-evidence.mjs';
test('one matching Drive report covers the residual only and never adds a ledger amount',()=>{
 const original={id:'u',paid:true,amount:10000,reports:[]};
 const doc={id:'drive-1',number:'01/TEST/04/25',title:'Repair',project:'YG',submitter:'Finance',date:'2025-04-11',fileId:'abcdefghijklmnopqrstuvw',amount:20};
 const data={projects:[{id:'P',requests:[original]}],records:[]};
 const apply=amount=>attachEmailEvidence(data.projects,[{setting_key:'um_report_evidence:u',setting_value:JSON.stringify({
  message:'abcdef1234567890',file:'main.xlsx',covered:80,archived:100,actual:85,driveReport:{...doc,amount}})}]);
 apply(19);assert.equal(original.emailEvidence.remaining,20);assert.equal(pjumRegister([],data).length,0);
 apply(20);apply(20);
 assert.equal(original.emailEvidence.remaining,0);
 assert.equal(original.amount,10000);assert.equal(original.reports.length,0);
 const result=pjumRegister([],data);assert.equal(result.length,1);
 assert.equal(result[0].amount,2000);assert.equal(result[0].um.id,'u');
 data.records.push({type:'PJUM',id:'other-id',documentUrl:result[0].url,amount:20});
 assert.equal(pjumRegister([],data).length,1);
});
