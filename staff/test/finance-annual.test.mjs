import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {schedule,closeAnnual} from '../src/finance-annual.mjs';
import {schema,inspect} from '../src/finance-controls.mjs';
import {accountLedger} from '../src/finance-journal.mjs';
import {readManualJournals} from '../src/finance-manual-journal.mjs';
const entries=['020','021'].map((suffix,i)=>{
 const id='PJUM-2026-EMAIL-'+suffix;
 return {posted:true,source:'JV-PJUM-'+id,date:i?'2026-02-01':'2026-02-10',amount:i?327000000:3000000000,
 requestId:'um'+i,project:i?'SPMCLS':'YG',stage:'Realisasi PJUM',debit:'1141 · Beban dibayar di muka',
 credit:'117 · Uang muka kegiatan',reports:[{id}],relatedMovements:[i?'2026:3':'2026:6']};
});
const due=(items,y)=>schedule(items).filter(r=>r.line.date===y+'-12-31'&&!r.error&&!r.posted).map(r=>r.line);
const first=due(entries,2026);
function setup(){
 const d=new DatabaseSync(':memory:');
 d.exec('CREATE TABLE finance_settings(setting_key TEXT PRIMARY KEY,setting_value TEXT)');
 for(const sql of schema)d.exec(sql);
 const db={prepare(sql){const s=d.prepare(sql);let args=[];
 return {bind(...a){args=a;return this},all(){return {results:s.all(...args)}}}},
 batch(statements){d.exec('BEGIN');try{for(const s of statements)s.all();d.exec('COMMIT')}catch(e){d.exec('ROLLBACK');throw e}}};
 return {d,db};
}
test('annual close posts one noncash line per project and the exact residual next year',async()=>{
 assert.deepEqual(first.map(e=>e.amount),[2884931507,327000000]);
 assert.equal(due(entries,2027).length,0);
 const {d,db}=setup();
 const run=()=>closeAnnual(db,'2026-12','director',0,0,first);
 await run();
 await assert.rejects(run());
 const saved=await readManualJournals({DB:db});
 assert.equal(saved.length,2);
 assert.equal(d.prepare('SELECT total FROM yg_close').get().total,2);
 const next=[...entries,...saved];
 assert.equal(due(next,2026).length,0);
 assert.equal(inspect([],next,new Map()).issues.length,0);
 const second=due(next,2027);
 assert.deepEqual(second.map(e=>e.amount),[115068493]);
 await closeAnnual(db,'2027-12','director',0,2,second);
 const all=await readManualJournals({DB:db});
 assert.equal(all.length,3);
 assert.ok(all.every(e=>!e.bankId&&!e.relatedMovements&&e.credit.startsWith('1141')));
 const ledger=accountLedger([...entries,...all]);
 const asset=ledger.find(a=>a.name.startsWith('1141'));
 assert.equal(asset.credit,asset.debit);
 assert.ok(!ledger.some(a=>a.name.startsWith('1102')));
 assert.equal(ledger.find(a=>a.name.startsWith('1131')).debit,3000000000);
 assert.equal(ledger.find(a=>a.name.startsWith('5201')).debit,327000000);
});
test('stale form or second insert failure rolls back journals, log and December lock',async()=>{
 const {d,db}=setup();
 await assert.rejects(closeAnnual(db,'2026-12','director',0,1,first));
 d.exec("CREATE TRIGGER fail_host BEFORE INSERT ON finance_settings WHEN NEW.setting_key LIKE '%HOSTING%' BEGIN SELECT RAISE(ABORT,'FAIL'); END");
 await assert.rejects(closeAnnual(db,'2026-12','director',0,0,first));
 for(const table of ['yg_close','yg_book_log','finance_settings'])assert.equal(d.prepare('SELECT count(*) n FROM '+table).get().n,0);
});
test('missing, duplicate, reclassified or previously amortized source requires review',()=>{
 for(const items of [[],[entries[0],...entries],[{...entries[0],project:'OTHER'}],[...entries,{date:'2026-08-01',project:'YG',credit:entries[0].debit,amount:100}]]){
  assert.ok(schedule(items)[0].error);
 }
});
