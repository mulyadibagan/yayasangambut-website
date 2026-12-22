import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {placeBankCards} from '../scripts/finance-available-display.mjs';
test('cash panel replaces one legacy card and keeps allocations and journal links',()=>{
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
 for(const href of ['/finance/closing-2026#temuan-rekonsiliasi','/finance/journal?view=rekonsiliasi-bank&mutasi=semua','/finance/journal/pekanbaru'])
  assert.equal(ui.split("'"+href+"'").length,2);
});
