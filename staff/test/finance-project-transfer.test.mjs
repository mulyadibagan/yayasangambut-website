import test from 'node:test';
import assert from 'node:assert/strict';
import {planTransfer,applyTransfer,planSpmManagement,spmManagementStatus} from '../src/finance-project-transfer.mjs';
const user={email:'mulyadi@yayasangambut.org',role:'admin'};
const history={closing:{entries:[{}],transactionCount:1,bankClosing:200,difference:0,projects:[{key:'AA',balance:70,internal:0}],projectCash:70,ygCash:130,transfers:[]}};
const data={key:'AA',amount:70,reason:'Tutup buku'};
test('internal close survives rebuild, no bank movement, no duplicate',()=>{
 const c=planTransfer(history,user,data).closing;
 assert.equal(c.ygCash,200);assert.equal(c.projectCash,0);assert.equal(c.projects[0].balance,0);
 assert.equal(c.bankClosing,history.closing.bankClosing);assert.deepEqual(c.entries,history.closing.entries);
 const rebuilt=structuredClone(history.closing);applyTransfer(rebuilt,c.liveTransfers[0]);assert.deepEqual(rebuilt,c);
 assert.throws(()=>applyTransfer(rebuilt,c.liveTransfers[0]));
 assert.throws(()=>planTransfer({closing:c},user,data));
});
test('refuse stale values, missing reason and unauthorized users',()=>{
 assert.throws(()=>planTransfer(history,{...user,role:'staff'},data));
 for(const bad of [{amount:71},{reason:' '},{key:'YG'}])assert.throws(()=>planTransfer(history,user,{...data,...bad}));
});
test('positive allocation out is distinct from bank expenses',()=>{
 const h=structuredClone(history);
 Object.assign(h.closing.projects[0],{internalOut:5,outgoing:10});
 const p=planTransfer(h,user,data).closing.projects[0];
 assert.equal(p.internalOut,75);assert.equal(p.outgoing,10);
});

test('SPM-CLS allocates 29.25m using project cash and a tracked advance without changing bank cash',()=>{
 const h={rows:[],closing:{asOf:'2026-12-20',entries:[{allocations:[]}],transactionCount:1,
  bankClosing:38054000,difference:0,projects:[{key:'SPMCLS',balance:28054000,internal:0}],projectCash:28054000,
  staff:['Mulyadi','Riena Rachmatillah','Riandra Hamdani'].map(name=>({name,position:0,cash:0,claim:0})),
  staffCash:0,ygCash:10000000,transfers:[]}};
 const allocated=planSpmManagement(h,user,'spm-management-allocate');
 assert.equal(allocated.closing.projectCash,0);
 assert.equal(allocated.closing.ygCash,8804000);
 assert.equal(allocated.closing.staffCash,29250000);
 assert.deepEqual(allocated.closing.staff.map(row=>row.cash),[13500000,9000000,6750000]);
 assert.equal(spmManagementStatus(allocated).remaining,1196000);
 assert.throws(()=>planSpmManagement(allocated,user,'spm-management-allocate'));
 assert.throws(()=>planSpmManagement(allocated,user,'spm-management-repay'));
 allocated.rows.push({id:'2026:2',date:'2026-12-24',project:'SPMCLS',description:'GEC · Termin akhir',credit:3449100000,debit:0});
 allocated.closing.projects[0].balance=34491000;
 allocated.closing.projectCash=34491000;
 const repaid=planSpmManagement(allocated,user,'spm-management-repay');
 assert.equal(repaid.closing.ygCash,10000000);
 assert.equal(repaid.closing.projectCash,33295000);
 assert.equal(spmManagementStatus(repaid).remaining,0);
 assert.throws(()=>planSpmManagement(repaid,user,'spm-management-repay'));
});
