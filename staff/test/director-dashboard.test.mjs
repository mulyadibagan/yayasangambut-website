import test from 'node:test';
import assert from 'node:assert/strict';
import {availableCash,directorStatus} from '../scripts/finance-available-cash.mjs';
import {placeBankCards} from '../scripts/finance-available-display.mjs';
const b={asOf:'2026-12-21',pekanbaruDate:'2026-12-23',allocationReady:true,
 bankClosing:716287673.19,pekanbaruBalance:17200000,combinedBank:733487673.19,
 generalSaving:336492373.19,salaryReserve:392872000,staffAdvance:0,pendingStaffCash:0,
 projects:[{key:'APRIL',balance:31623300,fundAdvance:912700},{key:'PENABULU',balance:-27500000},{key:'SPMCLS',balance:0,bookedAdvance:1196000}]};
const c=availableCash(b,b.projects);
test('two accounts, restricted APRIL balance and previously booked SPM loan reconcile once',()=>{
 assert.equal(c.generalAvailable,308079673.19);
 assert.equal(c.projectAvailable,32536000);
 assert.equal(c.projectAdvance,29608700);
 assert.equal(c.totalCash,b.combinedBank);
 const status=directorStatus(b,c);
 assert.equal(status.difference,0);
 assert.deepEqual(status.advances.map(p=>p.amount),[27500000,1196000,912700]);
 assert.deepEqual(directorStatus(b,c),status);
});
test('hold incomplete snapshots, repeated project identity and inconsistent bank sums',()=>{
 for(const changed of [{allocationReady:false},{combinedBank:0},{pekanbaruDate:null},{projects:[...b.projects,{key:' april ',balance:0}]},{projects:[]}]){
  const status=directorStatus({...b,...changed},c);
  assert.equal(status.valid,false);assert.equal(status.difference,null);
 }
 assert.equal(directorStatus(null,c).valid,false);
});
test('one sen mismatch and unresolved fund classification remain visible',()=>{
 const status=directorStatus({...b,projects:b.projects.map(p=>({...p,fundReview:p.key==='APRIL'}))},{...c,totalCash:c.totalCash-.01});
 assert.equal(status.difference,.01);assert.deepEqual(status.review,['APRIL Dayun']);
});
test('single dashboard insertion, bank card and priority block, no extra requests',()=>{
 const html=placeBankCards('import {useLiveBank} from "./live-bank";\n<div className="closing-cash-grid"><a className="closing-cash-card bank">lama</a></div>');
 assert.equal(placeBankCards(html),html);
 for(const tag of ['<BankBalances','<DirectorStatus','closing-cash-grid'])assert.equal(html.split(tag).length,2);
 assert.doesNotMatch(html,/fetch\(|>lama</);
});
