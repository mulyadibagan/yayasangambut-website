import test from 'node:test';
import assert from 'node:assert/strict';
import {businessDelta,overlayProjects,pkuEntries} from '../src/pku-ledger.mjs';
import {projectRegister} from '../src/project-register.mjs';
import {spmAllocationId} from '../src/finance-project-transfer.mjs';
import {activitySummary} from '../src/project-activity.mjs';
import {availableCash} from '../scripts/finance-available-cash.mjs';
const e={source:'JV-A',pkuKey:'pk-a',cashKey:'SPMCLS',date:'2026-12-23',amount:500,posted:true};
const db=items=>({DB:{prepare:()=>({all:async()=>({results:items.map(x=>({setting_value:JSON.stringify(x)}))})})}});
test('PKU debit after SPM allocation — register, net, activity debt and dashboard agree',async()=>{
 const project={key:e.cashKey,incoming:0,outgoing:0,balance:0};
 const transfers=[{id:spmAllocationId,advance:12,value:50,from:e.cashKey,to:'STAFF'}];
 const register=projectRegister({closing:{asOf:'2026-12-21',entries:[],projects:[project],transfers}});
 const replay=[e,{...e}];
 assert.equal((await pkuEntries(db(replay))).length,1);
 const delta=businessDelta(replay,e.cashKey);
 assert.equal(delta,-500);
 overlayProjects(register,replay);
 const p=overlayProjects(register,replay).projects[0];
 assert.equal(p.balance,delta);
 assert.equal(p.fundingPosition.net,-1700);
 const queue={review:{items:[]},director:{items:[]},ready:{items:[]}};
 const draft=activitySummary({project:p,activities:[],requests:[],workflows:[],records:[],queue,claimIds:new Set()});
 const cash=availableCash({generalSaving:88,salaryReserve:0},[{balance:delta/100,bookedAdvance:12}]);
 assert.equal(cash.projectAdvance*100,draft.debt);
 assert.equal(cash.projectAdvance*100,-p.fundingPosition.net);
 assert.equal(cash.totalCash,83);
});
test('conflicting PKU identity fails before any allocation changes',async()=>{
 for(const change of [{source:'other'},{pkuKey:'another'},{amount:501},{cashKey:'APRIL'}]){
  const entries=[e,{...e,...change}];
  const register={projects:[{key:e.cashKey,rows:[],balance:0,outgoing:0}]};
  await assert.rejects(pkuEntries(db(entries)),/bertentangan/);
  assert.throws(()=>businessDelta(entries),/bertentangan/);
  assert.throws(()=>overlayProjects(register,entries),/bertentangan/);
  assert.equal(register.projects[0].rows.length,0);
 }
});
