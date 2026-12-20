import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileApril} from '../src/april-reconciliation.mjs';
const tx=(id,amount,description='',funding='activities')=>({project:'APRIL',id,funding,description,credit:Math.max(amount*100,0),debit:Math.max(-amount*100,0)});
const bank=[tx('1',75000000,'RIAU ANDALAN PULP'),tx('2',-27200000),tx('3',-46350000),tx('2026:157',24971300),tx('5',195216000,'RIAU ANDALAN PULP','services'),tx('6',-162680000,'','services')];
const kpb={claim_number:2,amount:27334000,status:'submitted',expense_reference:'B1'};
const run=(claims=[],extra=[],status='pjum_submitted')=>reconcileApril({rows:[...bank,...extra]},[{total:27200000,status:'disbursed'},{total:46350000,actual:21378700,status},{total:162680000,status:'disbursed',service:true}],claims,new Map([['2026:157',2497130000]]),27334000);
test('bank, refund, reported advances and personal cash are separate',()=>{
 const v=run();
 assert.equal(v.groups.activities.balance,26421300);
 assert.equal(v.groups.activities.donor,75000000);
 assert.equal(v.groups.activities.refund,24971300);
 assert.equal(v.groups.services.balance,32536000);
 assert.equal(v.reported,21378700);
 assert.equal(v.due,0);
 assert.equal(v.projected,-912700);
 assert.equal(run([],[],'pjum_draft').reported,0);
 assert.equal(run([],[],'closed').projected,v.projected);
});
test('KPB replaces the estimate and payment reduces bank only once',()=>{
 for(const status of ['submitted','reviewed','approved'])assert.equal(run([{...kpb,status}]).projected,-912700);
 assert.equal(run([{...kpb,status:'withdrawn'}]).projected,26421300);
 assert.equal(run([{...kpb,status:'paid'}]).projected,null);
 assert.equal(run([{...kpb,status:'paid'}],[tx('7',-27334000,'KPB 02')]).projected,-912700);
 assert.equal(run([kpb],[tx('7',-27334000,'KPB 02')]).projected,null);
 assert.equal(run([kpb,kpb]).projected,null);
 assert.equal(run([],[bank[3]]).groups.activities.balance,26421300);
});
test('a shared debit is not treated as payment for two APRIL claims',()=>{
 const claims=[{...kpb,payment_reference:'7'},{...kpb,claim_number:3,expense_reference:'B2',payment_reference:'7'}];
 const v=run(claims,[tx('7',-27334000)]);
 assert.equal(v.paid,0);
 assert.equal(v.due,54668000);
 assert.equal(v.projected,null);
 assert.match(v.warnings.join(' '),/lebih dari satu KPB/);
 assert.equal(v.groups.activities.balance,-912700);
});
