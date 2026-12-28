import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {placeBankCards} from '../scripts/finance-available-display.mjs';
test('cash panel replaces one legacy card and keeps allocations and routes each balance to its register',()=>{
 const old=`import {useLiveBank} from './live-bank';
 <section><span className="closing-eyebrow">POSISI KAS · BINTARO PER {date}</span><h2>Posisi kas dan alokasi dana</h2><div className="closing-cash-grid"><a className="closing-cash-card bank" href="/finance"><span>Saldo rekening Mandiri</span></a><a className="closing-cash-card project" href="#rincian-project">Dana proyek</a></div></section>`;
 const panel=placeBankCards(old);
 assert.equal(placeBankCards(panel),panel);
 assert.equal(panel.split('<BankBalances bank={liveBank} />').length,2);
 assert.ok(panel.indexOf('<BankBalances')>panel.indexOf('</h2>'));
 assert.ok(panel.indexOf('<BankBalances')<panel.indexOf('closing-cash-grid'));
 assert.ok(panel.includes('#rincian-project'));
 assert.doesNotMatch(panel,/closing-cash-card bank/);
 assert.throws(()=>placeBankCards(old+old));
 const ui=readFileSync(new URL('../finance-ui/donation-balance-summary.tsx',import.meta.url),'utf8');
 assert.doesNotMatch(ui,/view=bank-balances|<BankBalances/);
 for(const href of ['/finance/bank?rekening=ALL','/finance/bank?rekening=BTR','/finance/bank?rekening=PKU'])
  assert.equal(ui.split("'"+href+"'").length,2);
 assert.match(ui,/Mandiri Bintaro[^\n]+rekening=BTR/);
 assert.match(ui,/Mandiri Pekanbaru[^\n]+rekening=PKU/);
 assert.match(ui,/Total dua rekening[^\n]+rekening=ALL/);
 assert.match(ui,/href="\/finance\/journal\/pekanbaru"/);
});