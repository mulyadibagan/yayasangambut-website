import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {parseHTML} from 'linkedom';

function page(html){
 const {document}=parseHTML('<html><body><main>'+html+'</main></body></html>');
 // Linkedom does not provide the browser table collections.
 for(const table of document.querySelectorAll('table')){
  table.tHead=table.querySelector('thead');
  table.tBodies=table.querySelectorAll('tbody');
  for(const section of [table.tHead,...table.tBodies]){
   Object.defineProperty(section,'rows',{get:()=>section.children});
   for(const row of section.rows)row.cells=row.children;
  }
 }
 for(const s of document.querySelectorAll('select'))s.selectedIndex=0;
 let refresh;
 const context={document,window:{addEventListener(){}},location:{hash:''},MutationObserver:class{constructor(fn){refresh=fn}observe(){}},requestAnimationFrame:f=>f()};
 const run=()=>runInNewContext(readFileSync(new URL('../public/finance-cards.js',import.meta.url),'utf8'),context);
 run();run();
 return {document,refresh:()=>refresh([{target:document.body}])};
}
test('Bank list: page, search, reset, and repeat rendering never duplicate a row or detach detail',()=>{
 const rows=Array.from({length:163},(_,i)=>'<tr class="mb-row"><td>ref-'+i+'!</td><td>Mandiri</td></tr>'+(i===26?'<tr><td colspan="2">Bukti</td></tr>':'')).join('');
 const {document:d,refresh}=page('<article class="bank-list"><table><thead><tr><th>Tanggal</th><th>Uraian</th></tr></thead><tbody>'+rows+'</tbody></table></article>');
 const visible=()=>d.querySelectorAll('.mb-row:not(.yg-off-page)').length;
 assert.equal(d.querySelector('.yg-pages input'),null);
 d.querySelector('select').querySelector('option').selected=true;
 refresh();
 assert.equal(visible(),25);
 assert.equal(d.querySelectorAll('.yg-pages').length,1);
 assert.ok(d.querySelector('tbody tr:not(.mb-row)').classList.contains('yg-off-page'));
 d.querySelector('.yg-pages button:last-child').click();
 assert.ok(!d.querySelector('tbody tr:not(.mb-row)').classList.contains('yg-off-page'));
 for(const n of [50,100,0]){
  Object.defineProperty(d.querySelector('select'),'value',{value:String(n),configurable:true});
  d.querySelector('select').onchange();assert.equal(visible(),n||163);
 }
 assert.equal(d.querySelectorAll('.mb-row').length,163);
});
test('Reverse ledger presentation preserves opening, closing and running balances',()=>{
 const {document:d,refresh}=page('<details open><summary>Bank</summary><div class="table-wrap"><table><thead><tr><th>Tanggal</th><th>Jurnal</th><th>Saldo</th></tr></thead><tbody><tr><th colspan="2">Awal</th><td>5</td></tr><tr><td>2026-01-01</td><td>A</td><td>10</td></tr><tr><td>2026-02-01</td><td>B</td><td>15</td></tr></tbody><tfoot><tr><td>15</td></tr></tfoot></table></div></details>');
 refresh();
 assert.deepEqual(Array.from(d.querySelectorAll('tbody tr'),r=>r.textContent),['Awal5','2026-02-01B15','2026-01-01A10']);
 assert.equal(d.querySelector('tfoot').textContent,'15');
});

test('Non-bank lists keep their local search and reset pagination',()=>{
 const cards=Array.from({length:31},(_,i)=>'<div>ref-'+i+'!</div>').join('');
 const {document:d}=page('<article class="document-archive">'+cards+'</article>');
 const search=d.querySelector('.yg-pages input');
 d.querySelector('select option').selected=true;
 search.value='ref-30!';search.oninput();
 assert.equal(d.querySelectorAll('.document-archive>div:not(.yg-off-page)').length,1);
 search.value='';search.oninput();
 assert.equal(d.querySelectorAll('.document-archive>div:not(.yg-off-page)').length,25);
});
