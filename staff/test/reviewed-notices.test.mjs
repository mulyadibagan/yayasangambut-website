import test from 'node:test';
import assert from 'node:assert/strict';
import {evidenceReply} from '../src/finance-integration.mjs';
test('submission notices require exact workflow, original UM and amount',()=>{
 const workflowId='7b2e3f59-f74a-4e0e-9196-1822e5d67f79',target='PJUM-WORKFLOW-'+workflowId;
 const mail={id:'MAIL-1A2D2D87A152437C',type:'PJUM',sourceEmailId:'1a2d2d87a152437c'};
 const um={type:'UM',workflowId,amount:25650000,documentNumber:'04/YG-APRDYN/12/2026'};
 const records=new Map([['u',um],[target,{workflowId,type:'PJUM',parentUmId:'u',actualAmount:23186700,documentNumber:'02/YG-APRDYN/01/2027'}]]);
 assert.equal(evidenceReply(mail,records)?.target,target);
 assert.equal(evidenceReply({...mail,bankReference:'x'},records),null);
 um.amount++;
 assert.equal(evidenceReply(mail,records),null);
});