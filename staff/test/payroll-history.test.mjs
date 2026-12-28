import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const script=readFileSync(new URL('../public/payroll-report.js',import.meta.url),'utf8');
const {historySection,staffEvidence}=runInNewContext(script.split('async function load()')[0]+';({historySection,staffEvidence})');
const oct={id:'oct',period:'2026-10',date:'2026-10-27',source:'JV-GAJI-ARSIP-2026:129',amount:34000000,check:'699034',bankId:'2026:129'};
const nov={id:'nov',period:'2026-11',date:'2026-11-30',source:'JV-GAJI-ARSIP-2026:145',amount:43000000,check:'699040',bankId:'2026:145'};
test('collective archive appears only in payroll history and once per journal',()=>{
 const dash=readFileSync(new URL('../finance-ui/disbursement.tsx',import.meta.url),'utf8');
 assert.doesNotMatch(dash,/report\.collective|Gaji kolektif sudah dibukukan/);
 const html=historySection([oct,nov,oct]);
 assert.equal(html.match(/data-archive=/g).length,2);
 assert.match(html,/77\.000\.000/);
 assert.match(html,/699034/);assert.match(html,/699040/);
 assert.equal(historySection([]),'');
});
test('collective withdrawal never counts as individual evidence',()=>{
 const r={...oct,total:oct.amount,archiveLocked:true,collective:oct,items:[{name:'A',staff_id:'a',net:20000000},{name:'B',staff_id:'b',net:14000000}],payments:[],files:[{id:'f',purpose:'payment',filename:'transfer.pdf'}]};
 const html=staffEvidence(r,oct);
 assert.equal(html.match(/Belum tertaut/g).length,2);
 assert.match(html,/belum dipasangkan/);
 assert.throws(()=>staffEvidence(r,nov));
 r.payments=[{allocations:[{staff_id:'a'}],proof_ids:['f']}];
 const evidence=staffEvidence(r,oct);
 assert.equal(evidence.match(/Belum tertaut/g).length,1);
 assert.equal(evidence.match(/transfer.pdf/g).length,1);
});
