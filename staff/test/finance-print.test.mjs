import test from 'node:test';
import assert from 'node:assert/strict';
import {parseHTML} from 'linkedom';
import {reportView,renderReport,activityCSV,cashCSV,portfolioCSV} from '../finance-ui/cash-control.js';
const asOf='2026-12-21';
const p={key:'APRIL',opening:0,incoming:3162330000,outgoing:0,balance:3162330000,matched:true,
 rows:[{date:asOf,id:'one',description:'<script>alert(1)</script>'+' panjang'.repeat(40),kind:'Masuk',amount:3162330000}]};
const totals={budget:2000000000,reported:2137870000,review:0,reserved:0,pending:0};
const d={...totals,asOf,key:p.key,balance:p.balance,warnings:['Periksa pagu'],rows:[{...totals,code:'A',name:'Coaching'}]};
for(const kind of ['cash','portfolio','activity'])test('print and CSV use the same validated cells · '+kind,()=>{
 const data=kind==='portfolio'?[p]:p;
 const csv=kind==='portfolio'?portfolioCSV(data,asOf):kind==='cash'?cashCSV(p,asOf):activityCSV(p,asOf,d);
 const view=reportView(kind,data,asOf,d);
 const {document}=parseHTML('<html><head></head><body></body></html>');
 renderReport(document,view);
 assert.equal(document.querySelectorAll('tbody tr').length,view.rows.length);
 assert.equal(document.querySelectorAll('script').length,0);
 assert.match(document.querySelector('style').textContent,/A4 landscape/);
 assert.ok(document.body.textContent.includes(asOf));
 for(const row of view.rows)for(const cell of row)assert.ok(csv.includes(String(cell)));
 if(kind==='activity'){
  assert.equal(document.querySelectorAll('tr.total').length,1);
  assert.equal(document.querySelector('.total .neg').textContent,'-1.378.700,00');
  assert.ok(document.body.textContent.includes('Periksa pagu'));
 }else assert.ok(document.body.textContent.includes('31.623.300,00'));
});
test('no preview for stale, duplicate or unmapped inputs',()=>{
 assert.throws(()=>reportView('cash',{...p,rows:[...p.rows,...p.rows]},asOf));
 assert.throws(()=>reportView('portfolio',[p,p],asOf));
 assert.throws(()=>reportView('activity',p,asOf,{...d,unmappedClaims:1}));
 assert.throws(()=>reportView('activity',p,asOf,{...d,asOf:'2026-12-20'}));
});
