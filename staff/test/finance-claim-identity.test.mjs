import test from 'node:test';
import assert from 'node:assert/strict';
import {claimActivity} from '../src/activity-claims.mjs';

// Each bank row already represents the aggregate for ONE project.
// Distinct journal IDs do not prove that two different bank allocations exist.
for(const key of ['APRIL','PPCF','SPMCLS']){
 for(const separate of [false,true]){
  test(key+' — two equal claims against '+(separate?'distinct allocations':'one allocation'),()=>{
   const date='2026-12-23';
   const rows=(separate?[700,701]:[700]).map(i=>({id:'2026:'+i,date,amount:-500}));
   const project={key,matched:true,rows};
   const summary={warnings:[],rows:['A','B'].map(code=>({code,budget:1000,reported:0,review:0}))};
   const claims=['A','B'].map((code,i)=>({id:i+10,claim_number:i+10,payment_reference:'REF'+i,
    payment_date:date,allocation:key+' · '+code,amount:5}));
   const entries=claims.map((c,i)=>({source:'JV-'+c.id,claimId:c.id,project:key,bankId:rows[separate?i:0].id,
    amount:500,posted:true,debit:'5201 · Biaya',date}));
   const result=claimActivity(summary,project,claims,entries);
   if(separate){
    assert.equal(result.kpb,1000);
    assert.equal(result.unmappedClaims,0);
   }else{
    assert.equal(result.kpb,0);
    assert.equal(result.unmappedClaims,2);
   }
  });
 }
}

import {activityCSV} from '../finance-ui/cash-control.js';
import {overlayProjects} from '../src/pku-ledger.mjs';
import {accountLedger} from '../src/finance-journal.mjs';
import {availableCash} from '../scripts/finance-available-cash.mjs';
import {businessBank} from '../src/business-bank.mjs';

for(const collision of [true,false])test('PKU — '+(collision?'same statement, different journals':'two independent receipts')+' in both input orders',()=>{
 const key='PPCF',date='2026-12-23';
 const claims=['A','B'].map((code,i)=>({id:10+i,claim_number:10+i,payment_reference:'PKU:REF'+(collision?0:i),
  payment_date:date,allocation:key+' · '+code,amount:5}));
 const entries=claims.map((c,i)=>({source:'JV-'+i,claimId:c.id,project:key,cashKey:key,pkuKey:'row'+(collision?0:i),
  reference:c.payment_reference.slice(4),amount:500,posted:true,debit:'5201 · Biaya',credit:businessBank,date}));
 const valid=collision?entries.slice(0,1):entries;
 const p={key,opening:2000,incoming:0,outgoing:0,matched:true,balance:2000,rows:[]};
 overlayProjects({asOf:date,projects:[p]},valid);
 const totals={reported:0,review:0,pending:0,reserved:0};
 const summary={...totals,asOf:date,key,balance:p.balance,budget:2000,warnings:[],
  rows:['A','B'].map(code=>({...totals,code,name:code,budget:1000}))};
 const before=structuredClone({summary,p,claims,entries});
 for(const order of [claims,[...claims].reverse()]){
  const report=claimActivity(summary,p,order,entries);
  assert.equal(report.unmappedClaims,collision?2:0);
  assert.equal(report.kpb,collision?0:1000);
  if(collision)assert.throws(()=>activityCSV(p,date,report),/KPB/);
  else assert.ok(activityCSV(p,date,report));
 }
 assert.deepEqual({summary,p,claims,entries},before);
 const account=accountLedger(valid).find(a=>a.name===businessBank);
 assert.equal(p.balance,p.opening-account.credit);
 const cash=availableCash({generalSaving:10,salaryReserve:15},[{balance:p.balance/100}]);
 assert.equal(cash.totalCash,45-account.credit/100);
});
