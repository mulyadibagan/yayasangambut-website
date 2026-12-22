import test from 'node:test';
import assert from 'node:assert/strict';
import {archiveView} from '../src/finance-archive-gl.mjs';
import {inspect} from '../src/finance-controls.mjs';
import {isoDate} from '../scripts/finance-history-policy.mjs';

test('archive dates require calendar validity and matching short year',()=>{
 assert.equal(isoDate('06-May-25',2025),'2025-05-06');
 assert.equal(isoDate('13 Agt 24',2024),'2024-08-13');
 assert.equal(isoDate('31-Dec-23',2023),'2023-12-31');
 assert.throws(()=>isoDate('32-Aug-23',2023));
 assert.throws(()=>isoDate('31-Dec-22',2023));
});
test('unverified GL labels cannot exempt a partial register or adjust balances',async()=>{
 const h={rows:[{id:'2025:0',year:2025,date:'2025-01-15',debit:100,credit:0,glReference:{}}],coverage:[{year:2025,difference:5}]};
 const view=await archiveView(h);
 assert.equal(view.coverage[0].difference,5);
 assert.equal(inspect(view.rows,[],new Map()).issues[0].reason,'Belum ada jurnal bank');
 assert.ok(h.rows[0].glReference);
});
test('a GL link cannot conceal a competing bank posting or an uncertain source date',()=>{
 const row={id:'2024:80',date:'2024-10-23',project:'YG',credit:0,debit:100,glReference:{checkDate:true}};
 const e={source:'JV',date:row.date,bankId:row.id,amount:100,credit:'1102 · Bank',debit:'117',project:'YG'};
 const result=inspect([row],[e],new Map([[e,new Set(['doc'])]]));
 assert.equal(result.issues.length,2);
 assert.match(result.issues[0].reason,/duplikasi/);
 assert.match(result.issues[1].reason,/tanggal GL/);
});
