import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spmAllocationId} from '../src/finance-project-transfer.mjs';
import {projectRegister} from '../src/project-register.mjs';
import {reconcileBankUpdates} from '../src/finance-bank-reconcile.mjs';

const keys=['ARC3','SPM25','SPMCLS','PPCF','PENABULU','APRIL','BPDPKS','CORE25','CORE26','RESTO','MAEARTH'];
const zero=()=>({asOf:'2026-01-01',entries:[],projects:keys.map(key=>({key,incoming:0,outgoing:0,balance:0,opening:0})),bankOpening:0,bankClosing:0,bankCredit:0,bankDebit:0,projectCash:0,transactionCount:0,calculated:0});
test('a new sheet import updates each project once with no rebuild',()=>{
 let snapshot=zero(),bank={mutations:[],closingBalance:0};
 for(const [archiveIndex,key] of keys.entries()){
  const row={archiveIndex,postedAt:'02 Jan 2026 10:00:00',description:'Pencairan hibah',reference:key,credit:1.25,debit:0,balance:bank.closingBalance+1.25};
  ({snapshot,bank}=reconcileBankUpdates(bank,snapshot,[{expectedCount:archiveIndex,expectedBalance:bank.closingBalance,asOf:'2026-01-02',source:'test',period:'test',note:'test',row,allocations:[{bucket:key,amount:1.25}]}]));
  const r=projectRegister({closing:snapshot});
  assert.equal(r.projects.reduce((s,p)=>s+p.balance,0),row.balance*100);
  assert.equal(r.projects[archiveIndex].rows[0].kind,'Penerimaan proyek');
  assert.ok(r.projects.every(p=>p.matched&&p.rows.length<=1));
 }
});
test('shared payment, return and internal transfer stay distinct',()=>{
 const c=zero();
 c.entries=[{date:c.asOf,index:0,credit:10,debit:0,description:'Sisa UM hibah',allocations:[{bucket:'PENABULU',amount:4},{bucket:'ARC3',amount:6}]},
 {date:c.asOf,index:1,credit:0,debit:3,description:'UM',allocations:[{bucket:'PENABULU',amount:-3}]},
 {date:c.asOf,index:2,credit:10,debit:0,description:'Donasi APRIL',allocations:[{bucket:'STAFF_PENDING',amount:10}]}];
 Object.assign(c.projects.find(p=>p.key==='PENABULU'),{incoming:4,outgoing:3,closeoutToYG:1});
 const {projects}=projectRegister({closing:c});
 const p=projects.find(p=>p.key==='PENABULU');
 assert.deepEqual(p.rows.map(r=>r.amount),[400,-300]);
 assert.deepEqual([p.rows[0].kind,p.closeout,p.internal,p.balance,p.matched],['Pengembalian UM',100,0,0,true]);
 assert.equal(projects.find(p=>p.key==='APRIL').rows.length,0);
 assert.equal(projects[0].matched,false);
 c.entries.push(c.entries[0]);assert.throws(()=>projectRegister({closing:c}),/Duplicate/);
});

test('SPM-CLS shows debt once outside cash and clears it on repayment',()=>{
 const closing=zero();
 const p=closing.projects.find(project=>project.key==='SPMCLS');
 Object.assign(p,{incoming:310734000,outgoing:243680000,balance:0});
 const read=()=>projectRegister({closing}).projects.find(project=>project.key==='SPMCLS');
 assert.deepEqual(read().fundingPosition,{outstanding:0,net:0});
 closing.transfers=[{id:spmAllocationId,advance:1196000}];
 const outstanding=read();
 assert.deepEqual(outstanding.fundingPosition,{outstanding:119600000,net:-119600000});
 assert.equal(outstanding.balance,0);
 assert.equal(outstanding.internal,-6705400000);
 assert.equal(outstanding.rows.length,0);
 assert.equal(projectRegister({closing}).projects.find(project=>project.key==='APRIL').fundingPosition,undefined);
 closing.transfers.push({id:spmAllocationId+':repayment',value:1196000});
 p.balance=33295000;
 assert.deepEqual(read().fundingPosition,{outstanding:0,net:3329500000});
});

test('SPM-CLS management limit uses the posted gross allocation only once',()=>{
 const closing=zero();
 const read=()=>projectRegister({closing}).projects.find(p=>p.key==='SPMCLS');
 assert.deepEqual(read().managementBudget,{budget:9750000000,allocated:3900000000,remaining:5850000000});
 const move={id:spmAllocationId,from:'SPMCLS',to:'STAFF',value:29250000,advance:1196000};
 closing.transfers=[move];
 const after={budget:9750000000,allocated:6825000000,remaining:2925000000};
 assert.deepEqual(read().managementBudget,after);
 assert.equal(read().fundingPosition.outstanding,119600000);
 closing.transfers.push({...move},{id:spmAllocationId+':repayment',from:'SPMCLS',to:'YG',value:1196000});
 assert.deepEqual(read().managementBudget,after);
 assert.equal(read().fundingPosition.outstanding,0);
});
