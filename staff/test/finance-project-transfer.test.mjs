import test from 'node:test';
import assert from 'node:assert/strict';
import {planTransfer,applyTransfer} from '../src/finance-project-transfer.mjs';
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
