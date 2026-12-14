import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../src/finance-journal.mjs', import.meta.url),'utf8');
const code=source.slice(source.indexOf('function showOpeningTotals('),source.indexOf("openingActivate?.addEventListener("));
for(const [id,label,disabled] of [[null,/Draf belum dibukukan/,false],['a',/ini sudah aktif/,true],['b',/versi saldo awal lain/,true]]){
 test('opening draft a with active version '+id,()=>{
  const context={activeId:id,openingActivate:{},openingSaved:{},openingStatus:{},renderOpeningRows(){},
   rupiahOpening:new Intl.NumberFormat('id-ID'),draft:{id:'a',rows:[{code:'117'}],debit:10,credit:10,savedAt:'2026-01-01'}};
  runInNewContext(code+';showSavedDraft(draft,activeId)',context);
  assert.match(context.openingStatus.textContent,label);
  assert.equal(context.openingActivate.disabled,disabled);
 });
}
