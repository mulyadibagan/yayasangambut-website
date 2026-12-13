import test from 'node:test';
import assert from 'node:assert/strict';
import {parseRestoration,restorationBank} from '../src/restoration.mjs';
import {wrapStatus} from '../scripts/finance-restoration.mjs';
const sample='60\nMasuk 2025|A|50\nPJUM 2025|B|49\nPJUM 2026|C|9\nDokumen|PKS|https://drive.google.com/file/d/example/view';
test('restoration data validates the contract, archive and activity amounts',()=>{
 assert.equal(parseRestoration(sample).contract,60);
 for(const bad of ['-1',sample.replace('https:','javascript:'),sample+'\nMasuk 2025|A|50',sample.replace('|49','|0')])assert.throws(()=>parseRestoration(bad));
});
test('bank receipts, outgoing UM and internal transfer stay separate',()=>{
 const e={date:'2026-04-05',credit:17,allocations:[{bucket:'RESTO',amount:10},{bucket:'OTHER',amount:7}]};
 const c={entries:[e,{...e,date:'2025-01-01'},{...e,credit:0}],transfers:[{date:e.date,from:'RESTO',to:'YG',value:2}]};
 const result=restorationBank(c);
 assert.deepEqual(result.receipts.map(r=>r.amount),[10]);
 assert.deepEqual(result.transfers.map(r=>r.amount),[2]);
});
test('only the restoration slot replaces the historical ledger',()=>{
 const source='<section className="linked-project-status"><section>x</section></section><section className="restoration-cashflow">y</section>';
 const out=wrapStatus(source);
 assert.match(out,/ledger=\{false\}/);
 assert.match(out,/ledger=\{true\}/);
 assert.equal(wrapStatus('<section>Other</section>'),'<section>Other</section>');
});

test('Mandiri month names in Indonesian and English survive year filtering',()=>{
 const entries=['26 Mei 2026','12 Dec 2026 07:05:02','2025-08-12'].map(date=>({date,credit:5,allocations:[{bucket:'RESTO',amount:5}]}));
 assert.equal(restorationBank({entries,transfers:[]}).receipts.length,2);
});
