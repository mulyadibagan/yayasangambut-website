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

import {projectEvidence,archiveSummary} from '../src/restoration.mjs';
test('project evidence requires unique ID, amount, date and project and never duplicates a link',()=>{
 const r={id:'2026:7:0',date:'2026-06-03',credit:100000,debit:0,project:'Restorasi Imbo Putui'};
 const doc={label:'Invoice I · Rp1.000 · Mutasi 2026:7 (2026-06-03)',url:'https://drive.google.com/file/d/example/view'};
 const record={docs:[doc]},original={rows:[r]};
 const next=projectEvidence(original,record);
 assert.equal(next.rows[0].evidence[0].url,doc.url);
 assert.equal(projectEvidence(next,record).rows[0].evidence.length,1);
 assert.equal(r.evidence,undefined);
 for(const edit of [{credit:1},{date:'2026-01-01'},{project:'YG'},{debit:20},{dateIssue:true},{id:'2026:8'}]){
  assert.equal(projectEvidence({rows:[{...r,...edit}]},record).rows[0].evidence,undefined);
 }
 assert.equal(projectEvidence({rows:[r,r]},record).rows[0].evidence,undefined);
 assert.equal(projectEvidence(original,{docs:[doc,doc]}).rows[0].evidence,undefined);
});
test('archived realization excludes donor receipts and is not a workflow approval',()=>{
 assert.deepEqual(archiveSummary(parseRestoration(sample)),{prior:49,current:9,reports:[]});
});
