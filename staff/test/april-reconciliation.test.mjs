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

test('APRIL share of cheque 699042 reconciles only once against the complete journal',()=>{
 const date='2026-12-21';
 const parts=['APRIL','PENABULU','YG'].map((project,i)=>({
  project,date,bankId:'2026:159',amount:[2733400000,4530000000,1091320000][i],
  requestId:'check-699042-'+project,source:'JV-699042-'+project,posted:true,
  archiveBatch:true,splitCount:3,debit:'5201 · Beban kegiatan program',credit:'1102 · Bank'
 }));
 const split={...tx('2026:159:2',-27334000,'UM Penabulu Q3 dan KPB1 dan 2 CA Cash Withdrawal 699042'),date};
 const claim={...kpb,id:3,status:'paid',payment_date:date};
 const calc=(postings,request=claim,extra=[])=>reconcileApril({rows:[...bank,split,...extra]},
  [{total:27200000,status:'disbursed'},{total:46350000,actual:21378700,status:'closed'},
   {total:162680000,status:'disbursed',service:true}],[request],new Map([['2026:157',2497130000]]),27334000,postings);
 const v=calc(parts);
 assert.equal(v.settled,true);assert.deepEqual(v.warnings,[]);
 assert.equal(v.paid,27334000);assert.equal(v.due,0);assert.equal(v.reported,21378700);
 assert.equal(v.projected,-912700);assert.equal(v.groups.services.balance,32536000);
 assert.equal(v.groups.activities.balance+v.groups.services.balance,31623300);
 assert.equal(calc(parts,claim,[split]).groups.activities.balance,-912700);
 for(const invalid of [calc([]),calc(parts.slice(1)),calc([...parts,parts[0]]),
  calc(parts,{...claim,status:'approved'}),calc(parts,{...claim,id:8}),
  calc(parts.map(p=>({...p,posted:false}))),calc(parts,{...claim,payment_date:'2026-12-22'})]){
  assert.equal(invalid.settled,false);assert.equal(invalid.projected,null);
 }
});
