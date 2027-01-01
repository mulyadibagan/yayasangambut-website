import {pendingPkuRefunds,matchPkuRefunds} from '../src/pku-refunds.mjs';
import {directorStatus} from '../scripts/finance-available-cash.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
test('only an identified pending UM credit explains cash beyond allocations',async()=>{
 const a={id:'a',paid_date:'2026-11-25',number:'01/TEST/01/2027',project:'TEST',creator_name:'Test',total:27200000,actual:21564000};
 const env={DB:{prepare:()=>({all:async()=>({results:[a]})})}};
 const r={key:'k',date:'2027-01-01',reference:'KUPS',credit:5636000,debit:0,description:'Sisa UM KUPS DARI TEST'};
 const pending=rows=>pendingPkuRefunds(env,rows,[],[]);
 const refundPending=await pending([r]);
 assert.deepEqual(refundPending,{amount:5636000,count:1});
 assert.match(matchPkuRefunds([r],[a],[],[]).get(r),/Cocok sementara/);
 for(const rows of [[{...r,source:'JV'}],[r,{...r,key:'other'}],[{...r,description:'Donasi DARI TEST'}],[{...r,description:'Sisa UM DARI OTHER'}]])assert.equal((await pending(rows)).amount,0);
 const bank={refundPending,allocationReady:true,asOf:'2026-12-31',pekanbaruDate:r.date,projects:[{key:'TEST',balance:0}],bankClosing:447813157.25,pekanbaruBalance:230840546.63,combinedBank:678653703.88,generalSaving:0,salaryReserve:0,staffAdvance:0};
 for(const d of [0,100,-100])assert.equal(directorStatus(bank,{totalCash:673017703.88-d,projectAdvance:0}).difference,d);
});