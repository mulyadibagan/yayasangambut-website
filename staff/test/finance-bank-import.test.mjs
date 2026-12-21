import test from 'node:test';
import assert from 'node:assert/strict';
import {parseMandiriPaste,planBankRows,appendLiveBank} from '../src/finance-bank-import.mjs';

const entry={index:0,date:'1 Dec 2026 10:00:00',debit:0,credit:1500,balance:2500,reference:'a',allocations:[{bucket:'APRIL',amount:1500}]};
const closing={asOf:'2026-12-01',entries:[entry],projects:[{key:'APRIL',balance:1500,incoming:1500,outgoing:0}],bankOpening:1000,bankDebit:0,bankCredit:1500,bankClosing:2500,staffCash:0,ygCash:1000,projectCash:1500,pendingStaffCash:0,calculated:2500,findings:[]};
const input=[
 '| Date | Remark | Reference No. | Debit | Credit | Balance |',
 '| --- | :--- | --- | --- | --- | --- |',
 '| &#x20;01 Dec 2026 10:00:00&#x20; | Opening fixture | a | 0.00 | 1,500.00 | 2,500.00 |',
 '| 09 Dec 2026 13:16:41 | UM fixture | b | 1,200.00 | 0.00 | 1,300.00 |',
 '| 09 Dec 2026 13:54:48 | Donate fixture | c | 0.00 | 800.00 | 2,100.00 |',
].join('\n');
test('pasted Mandiri rows reconcile, preserve project clusters and can be replayed without duplicates',()=>{
 const rows=parseMandiriPaste(input);
 const plan=planBankRows(rows,closing,'2026-12-09');
 assert.deepEqual(plan.map(r=>r.status),['duplicate','new','new']);
 const newRows=plan.slice(1);
 const report={to:'2026-12-01',closing,coverage:[{year:'2026',opening:100000,ending:250000,incoming:150000,outgoing:0,transactions:1,difference:0}],rows:[{id:'2026:0:0',year:'2026',date:'2026-12-01',project:'APRIL Group',credit:150000,debit:0}]};
 const result=appendLiveBank(report,newRows,{[newRows[0].key]:'APRIL_SERVICES',[newRows[1].key]:'STAFF_PENDING'},'fixture');
 assert.equal(result.history.closing.bankClosing,2100);
 assert.equal(result.history.closing.projects[0].balance,300);
 assert.equal(result.history.closing.pendingStaffCash,800);
 assert.equal(result.history.coverage[0].transactions,3);
 assert.equal(result.history.rows.find(r=>r.id==='2026:1:0').funding,'services');
 assert.deepEqual(planBankRows(rows,result.history.closing,'2026-12-09').map(r=>r.status),['duplicate','duplicate','duplicate']);
 assert.equal(report.closing.entries.length,1);
});
test('missing bank entries, malformed amounts and cross-year transactions are rejected',()=>{
 const rows=parseMandiriPaste(input);
 assert.throws(()=>planBankRows(rows.slice(2),closing,'2026-12-09'),/Saldo tidak cocok/);
 assert.throws(()=>parseMandiriPaste(input.replace('1,200.00','1,20.00')),/nominal/);
 assert.throws(()=>planBankRows([{...rows[1],date:'2027-01-01'}],closing,'2027-01-01'),/periode/);
});

test('check 699042 stays one bank debit with three cash allocations',()=>{
 const [row]=parseMandiriPaste('21 Dec 2026 14:06:45\tUM Penabulu Q3 dan KPB1 dan 2 CA Cash Withdrawal 699042\t-\t83,547,200.00\t0.00\t716,287,673.19');
 const start=799834873.19;
 const initial={...closing,asOf:'2026-12-20',bankClosing:start,bankOpening:start-1500,calculated:start,
  ygCash:start-19300000,projectCash:19300000,projects:[{...closing.projects[0]},
  {key:'PENABULU',balance:17800000,incoming:17800000,outgoing:0}]};
 const report={to:initial.asOf,closing:initial,rows:[{id:'2026:0:0',year:'2026',date:'2026-12-01',project:'APRIL Group',credit:150000,debit:0}],coverage:[{year:'2026',opening:79983337319,
  ending:79983487319,incoming:150000,outgoing:0,transactions:1,difference:0}]};
 const result=appendLiveBank(report,planBankRows([row],initial,'2026-12-21'),{[row.key]:'CHECK_699042'},'fixture');
 assert.equal(result.history.closing.bankClosing,716287673.19);
 assert.equal(result.history.coverage[0].transactions,2);
 assert.deepEqual(result.history.closing.entries.at(-1).allocations,[
  {bucket:'PENABULU',amount:-45300000},{bucket:'YG',amount:-10913200},{bucket:'APRIL',amount:-27334000}]);
 assert.equal(planBankRows([row],result.history.closing,'2026-12-21')[0].status,'duplicate');
});
