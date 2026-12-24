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
    assert.ok(result.kpb<=500,'Claims exceed the only bank allocation');
    assert.ok(result.unmappedClaims>0,'Ambiguous bank allocation must be flagged');
   }
  });
 }
}
