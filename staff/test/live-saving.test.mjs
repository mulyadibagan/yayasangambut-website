import test from 'node:test';
import assert from 'node:assert/strict';
import {preciseOpening} from '../src/opening-precision.mjs';
import {availableCash} from '../scripts/finance-available-cash.mjs';
import {installLiveSaving} from '../scripts/live-saving.mjs';
import {mkdtemp,writeFile,readFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
test('precision bridge respects original, remains balanced and cannot repeat',()=>{
 const date='2026-01-01';
 const o={year:2026,debit:4000,credit:4000,rows:[{code:'1102',date,d:4000,c:0,notes:'GL revisi menunjukkan satu saldo rekening eksternal Rp3.999,65.'},{code:'3101',date,d:0,c:4000}]};
 const p=preciseOpening(o);
 assert.equal(p.rows[0].d,3999.65);
 assert.equal(p.rows[1].c,p.rows[0].d);
 assert.equal(o.rows[0].d,4000);
 assert.equal(preciseOpening(p),p);
 for(const other of [{...o,year:2025},{...o,rows:o.rows.slice(0,1)},{...o,rows:[{...o.rows[0],notes:''},o.rows[1]]}])assert.equal(preciseOpening(other),other);
});
test('one refund, one project advance, no additional PJUM cash movement',()=>{
 const p={generalSaving:800.19,salaryReserve:70};
 const cash=()=>availableCash(p,[{balance:-20}]).generalAvailable;
 assert.equal(cash(),780.19);
 p.generalSaving+=125;
 assert.equal(cash(),905.19);
 assert.equal(cash(),905.19);
});
test('workspace patch preserves navigation, live balances and historical section',async()=>{
 const root=await mkdtemp(tmpdir()+'/yg-fixture-');
 try{
 await mkdir(root+'/app');
 const w=root+'/app/reconciliation-workspace.tsx',d=root+'/app/fund-balance-details.tsx';
 await writeFile(w,'import PendingStaffAllocation from "./a"; function W(){ const linked=linkedSystemPosition(salaryRows); const cash=availableCash(linked,audit.projects);return <main className="recon-workspace" data-tab={tab}>{audit.entries.map(f)}</main>}');
 await writeFile(d,'import PendingStaffAllocation from "./a";function D(){return <><section><div><h2>Saving gaji tercatat</h2></div><table>Total saldo positif staf</table></section><section><div><h2>Saving umum YG tersedia</h2></div><table>Saldo jurnal sebelum talangan proyek</table></section></>}');
 await installLiveSaving(root);
 await installLiveSaving(root);
 assert.match(await readFile(w,'utf8'),/bankSnapshot\?\.entries/);
 assert.ok((await readFile(d,'utf8')).includes('<LiveStaffSaving />'));
 assert.match(await readFile(d,'utf8'),/<LiveSaving><div>/);
 }finally{await rm(root,{recursive:true,force:true})}
});
