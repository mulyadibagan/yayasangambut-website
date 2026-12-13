import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {journalSheet,postSheet} from '../src/finance-sheet-journal.mjs';
import {financeJournalRoute} from '../src/finance-journal.mjs';
const user={role:'admin',email:'mulyadi@yayasangambut.org'};
function setup(out=false,amount=1044){
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE finance_settings(setting_key TEXT PRIMARY KEY,setting_value TEXT);CREATE TABLE finance_requests(id TEXT);CREATE TABLE yg_advance_requests(seq INTEGER);CREATE TABLE yg_advance_events(request_id TEXT,created_at TEXT,action TEXT,version INTEGER)');
 const env={DB:{prepare(sql){
  const bind=(...args)=>({first:()=>db.prepare(sql).get(...args),all:()=>({results:db.prepare(sql).all(...args)}),run:()=>({meta:db.prepare(sql).run(...args)})});
  return {...bind(),bind};
 }}};
 const date='2026-12-12',debit=out?amount:0,credit=out?0:amount;
 const r={date,year:'2026',reference:'abc',id:'2026:0:0',description:'Transaksi uji',debit,credit,project:'YG',evidence:[]};
 const history={rows:[r],coverage:[{year:'2026',opening:2000,ending:2000+credit-debit,from:date,to:date,difference:0,incoming:credit,outgoing:debit,transactions:1}],closing:{asOf:date,entries:[{...r,index:0,debit:debit/100,credit:credit/100,balance:(2000+credit-debit)/100,allocations:[{bucket:'YG',amount:(credit-debit)/100}]}]}};
 const raw=JSON.stringify(history);
 const save=(key,val)=>db.prepare('INSERT OR REPLACE INTO finance_settings VALUES (?,?)').run(key,JSON.stringify(val));
 save('finance_bank_history_v1',history);
 save('journal_opening_active:2026',{rows:[{code:'1102',d:20,c:0,name:'Bank'}]});
 const get=()=>journalSheet(env,user,history,raw);
 const post=async (updates={},actor=user)=>postSheet(env,actor,history,raw,{action:'journal',revision:(await get()).revision,id:'2026:0',stage:'Uji kas',proof:'https://drive.google.com/file/d/test/view',confirm:true,account:(out?'6101 · Biaya administrasi bank':'4211 · Hibah / donasi dengan pembatasan'),...updates});
 return {env,db,history,raw,save,get,post};
}
for(const out of [false,true])test('sheet to journal, ledger and reconciliation '+(out?'debit':'credit'),async()=>{
 const {env,db,post,raw,get}=setup(out);
 const attempts=await Promise.allSettled([post(),post()]);
 assert.equal(attempts.filter(a=>a.status==='fulfilled').length,1,JSON.stringify(attempts));
 const result=JSON.parse(db.prepare("SELECT setting_value FROM finance_settings WHERE setting_key='journal_bank_posting:2026:0'").get().setting_value);
 assert.equal(result.amount,1044);assert.equal(result[out?'credit':'debit'],'1102 · Bank');
 assert.equal((await get()).rows[0].journal.source,result.source);
 assert.equal(db.prepare("SELECT setting_value FROM finance_settings WHERE setting_key='finance_bank_history_v1'").get().setting_value,raw);
 for(const view of ['rekonsiliasi-bank','jurnal','buku-besar']){
  const page=await financeJournalRoute(new Request('https://staff.example/finance/journal?view='+view+'&mutasi=semua'),env);
  const html=await page.text();
  assert.ok(html.includes(view==='rekonsiliasi-bank'?'Cocok dengan jurnal':result.source),view);
 }
});
test('reject role, unconfirmed posting, bad account, stale data, missing evidence and manual overlap',async()=>{
 const {post,save}=setup();
 await assert.rejects(post({},{...user,role:'staff'}),{status:403});
 for(const invalid of [{confirm:false},{account:'1102 · Bank'},{revision:'old'},{proof:''},{proof:'javascript:void(0)'},{id:'2026:4'}])await assert.rejects(post(invalid));
 save('journal_manual:old',{date:'2026-12-12',amount:1044,debit:'1102 · Bank'});
 await assert.rejects(post(),{status:409});
});
test('reserve staff repayment and split rows',async()=>{
 const {post,history,get,save}=setup();
 history.rows.push({...history.rows[0],id:'2026:0:1'});
 assert.ok((await get()).rows[0].journal.reason);
 history.rows.pop();
 save('journal_staff_repayments_2026_18_25',{number:'legacy',rows:[{id:'2026:0:0'}]});
 await assert.rejects(post(),{status:409});
});
test('incomplete donation cannot supply evidence for a different amount',async()=>{
 const {db,post,get}=setup();
 db.exec('CREATE TABLE yg_donations(id TEXT,seq INTEGER,payload TEXT,created_at TEXT,version INTEGER)');
 const gift={bankId:'2026:0',date:'2026-12-12',amount:10.44,allocations:[{kind:'salary',amount:10}]};
 db.prepare('INSERT INTO yg_donations VALUES (?,?,?,?,?)').run('sample',1,JSON.stringify(gift),'2026-12-12',1);
 const initial=await get();
 assert.equal(initial.rows[0].donationId,undefined);
 await assert.rejects(post({proof:''}));
});
test('donation receipt, amount, allowed accounts and version are checked',async()=>{
 const {db,post,get}=setup(false,1000);
 db.exec('CREATE TABLE yg_donations(id TEXT,seq INTEGER,payload TEXT,created_at TEXT,version INTEGER)');
 const gift={bankId:'2026:0',date:'2026-12-12',amount:10,allocations:[{kind:'salary',cluster:'APRIL',amount:10}]};
 db.prepare('INSERT INTO yg_donations VALUES (?,?,?,?,?)').run('sample',1,JSON.stringify(gift),'2026-12-12',1);
 const initial=await get();
 assert.equal(initial.rows[0].journal.accounts.length,2);
 db.exec('UPDATE yg_donations SET version=2');
 await assert.rejects(post({revision:initial.revision}),{status:409});
 await post({proof:''});
 const entry=JSON.parse(db.prepare("SELECT setting_value FROM finance_settings WHERE setting_key='journal_bank_posting:2026:0'").get().setting_value);
 assert.equal(entry.reports[0].url,'/finance/donations/sample/receipt');
});

for(const account of ["6102 · Beban pajak bunga bank","6103 · Beban meterai"])test('expense only '+account,async()=>{
 const {post,db}=setup(true,3000475);
 await post({account});
 const journal=JSON.parse(db.prepare("SELECT setting_value FROM finance_settings WHERE setting_key='journal_bank_posting:2026:0'").get().setting_value);
 assert.equal(journal.debit,account);
 assert.equal(journal.credit,'1102 · Bank');
 assert.equal(journal.amount,3000475);
 await assert.rejects(setup(false).post({account}));
});

import {controlReport,writeContract,groupFlows} from '../src/finance-control.mjs';
import {sha} from '../src/core.mjs';
test('shared control distinguishes a balanced cash split from unposted bank transactions',async()=>{
 const {env,history,save,post}=setup();
 const actor={...user,id:'owner'};
 const original=JSON.stringify(history);
 history.closing.projects=[{key:'ARC3',balance:0}];history.closing.difference=0;history.closing.transfers=[];
 save('finance_bank_history_v1',history);
 const get=()=>controlReport(env,actor,history,JSON.stringify(history));
 const before=await get();
 assert.equal(before.allocationDifference,0);
 assert.equal(before.bank.difference,1044);
 assert.equal(before.bank.remaining,1);
 assert.equal(before.bank.months[0].incoming,1044);
 await assert.rejects(controlReport(env,{},history,original));
 save('finance_bank_history_v1',JSON.parse(original));
 await post();
 save('finance_bank_history_v1',history);
 const after=await get();
 assert.equal(after.bank.difference,0);
 assert.equal(after.bank.remaining,0);
 save('journal_opening_active:2026',{rows:[{code:'1102',d:20.35,c:0}]});
 const changed=await get();
 assert.equal(changed.bank.openingDifference,-35);
 assert.equal(changed.bank.difference,-35);
 assert.equal(changed.bank.openNet,0);
});
test('contract writes require owner, evidence and a current revision, preserve both versions',async()=>{
 const {env,db}=setup();
 db.exec('CREATE TABLE audit(actor TEXT,action TEXT,target TEXT,created_at TEXT)');
 env.DB.batch=async ops=>ops.map(o=>o.run());
 const actor={...user,id:'owner'},closing={projects:[{key:'ARC3'}]};
 const contract={number:'T1',donor:'Example',amount:'120.50',currency:'USD',start:'2026-01-01',end:'2026-12-31',url:'https://drive.google.com/file/d/example/view'};
 const data={key:'ARC3',contract,revision:await sha('')};
 await assert.rejects(writeContract(env,{},data,closing));
 await assert.rejects(writeContract(env,actor,{...data,contract:{...contract,url:'https://drive.google.com.example.com/'}},closing));
 await writeContract(env,actor,data,closing);
 await assert.rejects(writeContract(env,actor,data,closing));
 const old=db.prepare("SELECT setting_value FROM finance_settings WHERE setting_key='contract_master:ARC3'").get().setting_value;
 await writeContract(env,actor,{...data,contract:{...contract,amount:'130'},revision:await sha(old)},closing);
 const versions=db.prepare("SELECT setting_value FROM finance_settings WHERE setting_key GLOB 'contract_version:*'").all().map(r=>JSON.parse(r.setting_value));
 assert.equal(versions.length,2);
 const edited=versions.find(v=>v.before!==null);
 assert.equal(edited.before.amount,'120.50');
 assert.equal(edited.after.amount,'130');
 assert.equal(db.prepare('SELECT count(*) AS n FROM audit').get().n,2);
});
test('split bank entries share one journal state and retain project portions',()=>{
 const map=groupFlows([{date:'2026-04-01',index:1,parts:[{key:'RESTO',amount:-120},{key:'SPMCLS',amount:-30}]}],new Map([['2026:1','OK']]));
 assert.equal(map.get('RESTO')[0].amount,-120);
 assert.equal(map.get('SPMCLS')[0].status,'OK');
});

test('pending staff transactions distinguish salary debits from donation credits without enabling posting',async()=>{
 for(const [out,description,reason] of [
  [true,'CK 699032 - Gaji pengurus YG September','Cocokkan daftar gaji'],
  [true,'CK 699034-Gaji pengurus YG Oktober 2026','Cocokkan daftar gaji'],
  [true,'CK 699040-Gaji Pengurus YG November 2026 Tarik Tunai','Cocokkan daftar gaji'],
  [true,'THR','Cocokkan daftar gaji'],
  [true,'Transfer staf','Periksa dokumen sumber'],
  [false,'Donasi bulan November untuk gaji','Cocokkan donasi']
 ]){
  const {history,get}=setup(out);
  const entry=history.closing.entries[0];
  entry.allocations[0].bucket='STAFF_PENDING';
  entry.description=history.rows[0].description=description;
  assert.deepEqual((await get()).rows[0].journal,{reason},description);
 }
});
