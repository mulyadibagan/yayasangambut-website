import test from 'node:test';
import assert from 'node:assert/strict';
import {disbursement,payoutSummary} from '../src/disbursement.mjs';
const um={kind:'UM',id:'a',number:'07/YG_X/12/26',amount:100,status:'submitted',from:'2026-12-01'};
const claim={...um,kind:'KPB',number:2,status:'approved'};
const debit={id:'1',date:'2026-12-02',credit:0,debit:10000,description:'UM 07/YG_X/12/2026'};
const run=(items,bank=[])=>disbursement(items,bank,'2026-12-03');
test('unique stages and paid or inactive copies',()=>{
 const r=run([um,{...um,id:'email',number:'07/YG_X/12/2026'},claim,{...claim,number:3,status:'submitted',direct:true},
 {...um,number:'other',status:'pjum_submitted'},{...claim,number:4,status:'returned'}]);
 assert.deepEqual([r.review.UM,r.director.KPB,r.ready.KPB,r.total],[100,100,100,300]);
 assert.equal(run([um,{...um,status:'checked'},claim,{...claim,status:'reviewed'}]).director.count,1);
 assert.equal(run([um,{...um,paid:true},claim,{...claim,status:'paid'}]).total,0);
});
test('unique physical debit, exact document, amount and date',()=>{
 assert.equal(run([um,claim],[debit,debit]).total,100);
 assert.equal(run([claim],[{...debit,description:'KPB-02'}]).total,0);
 for(const changes of [{description:'KPB 20'},{credit:100},{debit:10100},{date:'2026-11-30'},{dateIssue:true},{date:'2026-12-04'}])
  assert.equal(run([um,claim],[{...debit,...changes}]).total,200);
});
test('ambiguous payments are flagged outside payable totals',()=>{
 const r=run([um,claim],[{...debit,description:debit.description+' KPB 2'}]);
 assert.deepEqual([r.total,r.verify],[0,2]);
 assert.equal(run([um],[debit,{...debit,id:'2'}]).verify,1);
 assert.equal(run([um,{...um,amount:101}]).verify,1);
});

test('drilldown uses only the same unpaid records as its stage total',()=>{
 const r=run([um,{...um,id:'copy'},claim,{...claim,id:3,number:3,status:'paid'}]);
 assert.deepEqual(r.review.items.map(i=>i.id),[um.id]);
 assert.equal(r.review.items[0].number,um.number);
 assert.deepEqual(r.ready.items.map(i=>i.number),[2]);
 assert.equal(r.director.items.length,0);
 assert.equal(run([um],[debit]).review.items.length,0);
 assert.equal([...r.review.items,...r.ready.items].reduce((n,i)=>n+i.amount,0),r.total);
});

import {reconcileSplit} from '../src/disbursement.mjs';
test('split withdrawal needs exact components and removes one financial need only',()=>{
 const item={...um,project:'P'},day='2026-12-02';
 const rule={project:'P',date:day,debit:13000,balance:1000,description:'check',number:item.number,
  allocations:[{bucket:'P',amount:-100},{bucket:'B',amount:-30}]};
 const row={...rule,credit:0,parts:[{key:'P',amount:-10000},{key:'B',amount:-3000}]};
 const paid=reconcileSplit([item],[row],rule,day);
 assert.equal(paid.length,1);
 assert.equal(run([item,...paid]).total,0);
 assert.equal(item.status,'submitted');
 for(const rows of [[row,row],[{...row,parts:[]}],[{...row,debit:10000}],[{...row,description:'other'}]])
  assert.equal(reconcileSplit([item],rows,rule,day).length,0);
});

test('payroll only counts outstanding approved amounts against both accounts',()=>{
 const salary={id:'s',period:'2026-12',status:'approved',total:43000000,realized:0};
 const make=(requests,bank=17200000)=>payoutSummary(run([{...um,status:'approved',amount:25650000}]),requests,716287673.19,bank);
 const all=make([salary,{...salary}]);
 assert.deepEqual([all.ready.count,all.ready.Gaji,all.total,all.projected],[2,43000000,68650000,664837673.19]);
 const pending=make([{...salary,status:'submitted'}]);
 assert.equal(pending.director.Gaji,43000000);
 assert.equal(pending.projected,707837673.19);
 assert.equal(make([{...salary,realized:13000000}]).ready.Gaji,30000000);
 for(const changes of [{realized:43000000},{cancelled_at:'today'},{status:'draft'},{status:'returned'}])
  assert.equal(make([{...salary,...changes}]).total,25650000);
 assert.equal(make([salary,{...salary,id:'other'}]).verify,1);
 assert.equal(make([salary],null).projected,null);
 const mixed=payoutSummary(run([claim,um]),[salary],100,20);
 assert.equal(mixed.ready.total,43000100);
 assert.equal(mixed.projected,-42999980);
});

test('prior payroll and bank candidates are separate from payable sums',()=>{
 const rows=['2026-10','2026-11','2026-12'].map(period=>({id:period,period,total:100,realized:0,status:'approved'}));
 const make=bank=>payoutSummary(run([claim]),rows,900,100,bank,'2026-12-21');
 const summary=make([]);
 assert.deepEqual([summary.total,summary.projected,summary.payrollReview.length],[200,800,2]);
 const review=make([{date:'2026-12-28',project:'Gaji staf',credit:0,debit:10000}]);
 assert.equal(review.payrollReview.length,3);
 assert.equal(review.ready.Gaji,0);
 assert.equal(review.projected,900);
});
