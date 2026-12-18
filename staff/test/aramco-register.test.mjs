import test from 'node:test';
import assert from 'node:assert/strict';
import {parseHTML} from 'linkedom';
import {aramcoRegister,readAramco} from '../src/aramco-register.mjs';
import {archiveReceipts,combineReceipts,allocationBreakdown} from '../finance-ui/aramco-policy.js';

function entry(index,description,amount,bucket='ARC3'){
 return {date:'2026-01-02',index,description,credit:Math.max(0,amount),debit:Math.max(0,-amount),allocations:[{bucket,amount}]};
}
const closing={asOf:'2026-01-02',projects:[{key:'ARC3',opening:0,incoming:128.25,outgoing:10,balance:98.25}],
 entries:[entry(0,'GEC',25),entry(1,'Sisa UM GEC',3),entry(2,'Pembayaran',-10),entry(3,'Final payment of agreement (grant)',100.25),entry(4,'GEC',80,'APRIL')]};
const archive=[{date:'2025-12-03',usd:100,amount:1000},{date:'2026-01-02',usd:250,amount:2500}];
test('one register snapshot, final invoice via journal and archive without double counting',async()=>{
 const db={prepare:sql=>({all:async()=>({results:sql.includes('yg_invoices')?
  [{id:'abc',number:'01/YG-GEC/26',total:500,data:JSON.stringify({description:'Final balance for Aramco Phase III – test',billing_basis:'final_balance',contract_amount:10})}]:
  [{id:'2026:3',stage:'Pelunasan akhir hibah · Invoice 01/YG-GEC/26'}]})})};
 const d=await readAramco(db,closing);
 assert.deepEqual([d.balance,d.internal,d.incoming,d.outgoing,d.rows.length],[9825,-2000,12825,1000,4]);
 const r=combineReceipts(archive,[...d.rows,...d.rows]);
 assert.deepEqual([r.receipts.length,r.total,r.usd,r.final,r.contract],[3,13525,850,true,1000]);
 assert.equal(r.receipts.at(-1).links[0].href,'/finance/invoices/print/abc');
});
test('a new allocated credit changes balance without guessing USD or counting refunds as grants',()=>{
 const c=structuredClone(closing);
 const split=entry(5,'GEC grant',4);
 split.allocations=[{bucket:'ARC3',amount:2},{bucket:'APRIL',amount:2}];
 c.entries.push(split,entry(6,'Refund GEC',1),entry(7,'Donasi',2));
 c.projects[0].incoming+=5;c.projects[0].balance+=5;
 const d=aramcoRegister(c),r=combineReceipts(archive,d.rows);
 assert.equal(d.balance,10325);assert.equal(r.total,13725);assert.equal(r.usd,null);
 c.entries.push(split);assert.throws(()=>aramcoRegister(c),/Duplicate/);
});
test('archive adapter preserves private links, dates and allocation breakdown',()=>{
 const {document}=parseHTML('<section class="funding-history"><table><tbody><tr><th>Termin 1</th><td>3 Desember 2025</td><td>USD 1.234,50</td><td>—</td><td>Rp 12.345,67</td><td><a href="/proof">Invoice</a></td></tr></tbody></table></section><div class="aramco-cash-table-wrap"><table><tbody><tr><td>s.d. 1 Jan</td><td>Saving gaji</td><td>test</td><td>—</td><td>Rp 20</td></tr></tbody></table></div>');
 const [r]=archiveReceipts(document);
 assert.deepEqual([r.usd,r.amount,r.date,r.links[0].label],[123450,1234567,'2025-12-03','Invoice']);
 assert.equal(allocationBreakdown(document,-2000)[0].label,'Saving gaji');
 assert.equal(allocationBreakdown(document,-5000)[0].value,-5000);
});
