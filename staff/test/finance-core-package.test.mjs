import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const source=fs.readFileSync(new URL('../src/finance-journal.mjs',import.meta.url),'utf8');
const code=source.slice(source.indexOf("const coreGroup="),source.indexOf('async function renderJournalWorkspace')).replace('export ','');
const db=new DatabaseSync(':memory:');
db.exec('CREATE TABLE finance_settings(setting_key TEXT PRIMARY KEY, setting_value TEXT)');
const put=db.prepare('INSERT INTO finance_settings VALUES(?,?)');
put.run('journal_opening_active:2026',JSON.stringify({approvedAt:'yes',year:2026,rows:[{code:'2131',c:85000000,d:0}]}));
put.run('finance_bank_history_v1','{"to":"2026-12-31"}');
const entries=[{date:'2026-01-30',debit:'1102 · Bank',credit:'2131 · Pendapatan',amount:1500000000},{date:'2026-02-03',debit:'117 · UM',credit:'1102 · Bank',amount:1499977000}].map(e=>({...e,project:'AK_CORE_2025'}));
const env={DB:{prepare(sql){const q=db.prepare(sql);return {first:()=>q.get(),bind:(...a)=>({first:()=>q.get(...a),run:()=>({meta:q.run(...a)})})}}}};
const posted=()=>db.prepare("SELECT setting_value FROM finance_settings WHERE setting_key GLOB 'journal_manual:*'").all().map(x=>JSON.parse(x.setting_value));
const route=Function('repaymentSetting','postedJournalSources','preciseOpening','financeOwner','money','dateWib',code+';return corePackageRoute')(
  (_,k)=>db.prepare('SELECT setting_value FROM finance_settings WHERE setting_key=?').get(k).setting_value,
  ()=>({entries:entries.concat(posted())}),x=>x,u=>u.role==='owner',n=>String(n/100),{format:()=> '2026-12-31'});
const call=(data={step:'preview'},role='owner',verify=true)=>route(new Request('https://example.org/finance/journal/core-package',{method:'POST',headers:{Origin:'https://example.org'},body:new URLSearchParams(data)}),env,{role,email:'test@example.org'},async()=>verify);
assert.equal((await call(undefined,'staff')).status,403);
assert.equal((await call(undefined,'owner',false)).status,409);
for(const e of [{credit:'1209 · Akumulasi'},{debit:'2131 · Pendapatan'},{credit:'4111 · Hibah',amount:10000000000}]){
 entries.push({...e,date:'2026-12-31'});assert.equal((await call()).status,409);entries.pop();
}
const preview=await call();assert.equal(preview.status,200);
const html=await preview.text();
const data={step:'post',confirm:'BUKUKAN CORE 2025',review:'yes',policy:'yes',token:html.match(/name="token" value="(\w+)"/)[1],until:html.match(/name="until" value="(\d+)"/)[1]};
assert.equal((await call({...data,policy:''})).status,409);
assert.equal((await call({...data,token:'bad'})).status,409);
entries.push({date:'2026-11-01',amount:100});assert.equal((await call(data)).status,409);entries.pop();
assert.equal(posted().length,0);
db.exec("CREATE TRIGGER stop BEFORE INSERT ON finance_settings WHEN NEW.setting_key LIKE '%-A3-%' BEGIN SELECT RAISE(ABORT,'test rollback'); END");
await assert.rejects(call(data),/test rollback/);assert.equal(posted().length,0);db.exec('DROP TRIGGER stop');
assert.deepEqual((await Promise.all([call(data),call(data)])).map(x=>x.status).sort(),[303,409]);
assert.equal((await call(data)).status,409);
const rows=posted();assert.equal(rows.length,7);assert.equal(new Set(rows.map(x=>x.part)).size,5);
const net=acct=>rows.reduce((s,e)=>s+e.amount*(Number(e.debit.startsWith(acct))-Number(e.credit.startsWith(acct))),0)/100;
assert.deepEqual(['117 ','1201 ','1209 ','2121 ','2131 ','4111 ','3101 ','1102 '].map(net),[-99999770,43059050,-18891058,0,100000000,-100000000,65067015,0]);
assert.ok(rows.every(e=>e.posted&&!e.bankId&&e.amount>0&&!/1102/.test(e.credit+e.debit)));
