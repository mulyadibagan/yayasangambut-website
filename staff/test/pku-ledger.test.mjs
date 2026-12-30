import test from 'node:test';
import assert from 'node:assert/strict';
import {paymentRef,appendRows,proposal,businessDelta,mainBank,overlayProjects} from '../src/pku-ledger.mjs';
import {businessBank} from '../src/business-bank.mjs';
const date='2026-12-22',reference='12345678',deposit={date,time:'12:00:00',credit:100,debit:0,balance:100,description:'Deposit',reference,key:'one'};
const debit={...deposit,time:'13:00:00',credit:0,debit:10,balance:90,reference:'98765432',key:'two'};
const defaultPlan={entries:[],payments:[],bank:[],projects:new Set(['APRIL'])};
test('Pekanbaru opening receipt replay never reposts',()=>{
 const first=appendRows([],[deposit],date);
 assert.equal(appendRows(first,[deposit,debit],date).length,2);
 assert.throws(()=>appendRows(first,[{...debit,balance:0}],date));
 assert.throws(()=>appendRows(first,[{...debit,reference}],date));
 const donation={date,amount:10000,businessAccount:'test',donationId:'id',source:'JV-1',reference};
 const result=proposal(deposit,{...defaultPlan,entries:[donation]});
 assert.equal(result.link,'JV-1');assert.equal(result.debit,undefined);
});
test('paired transfers preserve cash in both directions and require one main bank leg',()=>{
 for(const row of [deposit,debit]){
  const b={date,reference:row.reference,project:'YG',id:'2026:200',credit:row.debit*100,debit:row.credit*100};
  const t=proposal(row,{...defaultPlan,bank:[b]});
  assert.deepEqual(new Set([t.credit,t.debit]),new Set([mainBank,businessBank]));
  assert.equal(businessDelta([t])+b.credit-b.debit,0);
  assert.equal(proposal(row,{...defaultPlan,bank:[b,b]}),null);
  assert.equal(proposal(row,{...defaultPlan,bank:[b],entries:[{bankId:b.id}]}),null);
 }
});
test('pay only a single exact project match and show one project movement',()=>{
 assert.equal(paymentRef('BTR','123456'),'123456');
 assert.throws(()=>paymentRef('BTR','PKU:123456'));
 for(const kind of ['UM','KPB']){
  const p={project:'APRIL',date,amount:1000,kind,number:1,id:'id',url:'/finance/advances',ref:paymentRef('PKU',debit.reference)};
  const e=proposal(debit,{...defaultPlan,payments:[p]});
  assert.equal(e.credit,businessBank);assert.equal(e.debit.split(' ')[0],kind==='UM'?'117':'5201');
  assert.equal(proposal(debit,{...defaultPlan,payments:[p,p]}),null);
  assert.equal(proposal(debit,{...defaultPlan,payments:[{...p,amount:1}]}),null);
  const posted={...e,source:'JV',cashKey:'APRIL'};
  const project={key:'APRIL',rows:[],balance:1500,outgoing:0};
  overlayProjects({projects:[project]},[posted,posted]);assert.equal(project.rows.length,1);assert.equal(project.balance,500);
 }
});

test('one JPIK receipt increases cash once, even on replay',()=>{
 const key='JPIK-GCI-2027';
 const entry={source:'fixture',date,project:key,cashKey:key,pkuKey:'fixture',debit:businessBank,amount:500000000,posted:true};
 const register={asOf:date,projects:[]};
 overlayProjects(register,[entry,entry]);overlayProjects(register,[entry]);
 assert.equal(register.projects.length,1);
 const [p]=register.projects;
 assert.equal(p.rows.length,1);
 assert.equal(p.incoming,500000000);
 assert.equal(p.outgoing,0);
 assert.equal(p.balance,businessDelta([entry,entry]));
});
