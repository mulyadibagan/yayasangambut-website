import test from 'node:test';
import assert from 'node:assert/strict';
import {attachEmailEvidence} from '../src/um-email-evidence.mjs';
const r=(id,amount=10000)=>({id,amount,paid:true,reports:[]});
const link=(id,archived=100,covered=100,file=id)=>({setting_key:'um_report_evidence:'+id,setting_value:JSON.stringify({archived,covered,actual:90,file,message:'abcdef1234567890'})});
test('distinct attachments can cover zero-value archive rows and parts of a combined request',()=>{
 const requests=[r('a',0),r('b'),r('c')];
 attachEmailEvidence([{requests}],[link('a',0),link('b',100,80),link('c')]);
 assert.deepEqual(requests.map(x=>x.emailEvidence.remaining),[0,20,0]);
 assert.deepEqual(requests.map(x=>x.amount),[0,10000,10000]);
 assert.ok(requests.every(x=>!x.reports.length));
});
test('skip duplicate files, changed amounts, unpaid and already submitted requests',()=>{
 const requests=[r('a'),r('b'),r('c',12000),{...r('d'),paid:false},{...r('e'),reports:[{submitted:true}]}];
 attachEmailEvidence([{requests}],[link('a'),link('b',100,100,'a'),link('c'),link('d'),link('e')]);
 assert.ok(requests.every(x=>!x.emailEvidence));
});
