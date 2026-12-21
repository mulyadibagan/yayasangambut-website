import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {schema,inspect,controls} from '../src/finance-controls.mjs';
function setup(){
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE finance_settings(setting_key TEXT PRIMARY KEY,setting_value TEXT)');
 for(const sql of schema)db.exec(sql);
 const put=(key,v)=>db.prepare('INSERT INTO finance_settings VALUES(?,?)').run(key,JSON.stringify(v));
 return {db,put};
}
const date='2025-01-08';
const rows=[4530000000,1091320000,2733400000].map((debit,i)=>({id:'2025:159:'+i,date,debit,credit:0,project:'p'+i}));
const entries=rows.map(r=>({date,project:r.project,source:r.id,amount:r.debit,credit:'1102 · Bank',debit:'117',bankId:'2025:159'}));
const documents=new Map(entries.map(e=>[e,new Set(['proof'])]));
test('one check with three allocations counts once',()=>{
 assert.deepEqual(inspect(rows,entries,documents),{count:1,issues:[]});
 assert.ok(inspect(rows,[...entries,entries[1]],documents).issues.some(x=>/duplikasi/.test(x.reason)));
 assert.ok(inspect(rows,[],documents).issues.length);
 assert.equal(inspect([],entries,documents).issues.length,3);
 assert.equal(inspect(rows,entries,new Map()).issues.length,3);
});
test('prior period guard including compound and invoice dates',()=>{
 const {db,put}=setup();
 db.exec("INSERT INTO yg_close(month) VALUES('2025-01')");
 for(const [k,v] of Object.entries({'journal_manual:1':{date},'journal_bank_posting:a':{date:'2025-02-01',taxDate:date},'journal_pjum_posting:b':[{date}],'journal_staff_repayments_a':{rows},'journal_opening_active:2025':{}}))
  assert.throws(()=>put(k,v),/YG_LOCK/);
 put('journal_manual:2',{date:'2025-02-02'});
});
test('bank history frozen only for locked rows',()=>{
 const {db,put}=setup();
 put('finance_bank_history_v1',{rows});
 db.exec("INSERT INTO yg_close(month) VALUES('2025-01')");
 const update=v=>db.prepare('UPDATE finance_settings SET setting_value=?').run(JSON.stringify({rows:v}));
 update([...rows,{date:'2025-02-02'}]);
 assert.throws(()=>update([]),/YG_LOCK/);
 assert.equal(db.prepare('SELECT count(*) n FROM yg_book_log').get().n,2);
});
test('duplicate advance rejected atomically and actor logged',()=>{
 const {db,put}=setup();
 const advance={date,stage:'Pencairan UM',requestId:'a',postedBy:'director'};
 put('journal_bank_posting:a',advance);
 assert.throws(()=>put('journal_bank_posting:b',advance),/YG_DUP/);
 assert.equal(db.prepare('SELECT actor FROM yg_book_log').get().actor,'director');
});
test('only owner can close, stale and duplicate requests fail',async()=>{
 const {db}=setup();
 const DB={batch:async stmts=>stmts.map(s=>s.run()),prepare(sql){
 const s=db.prepare(sql);let a=[];
 return {first:()=>s.get(...a),all:()=>({results:s.all(...a)}),bind(...args){a=args;return this},run:()=>({meta:s.run(...a)})};
 }};
 const origin='https://example.org';
 const run=(owner,rev)=>controls(new Request(origin+'/finance/controls',{method:'POST',headers:{origin},body:new URLSearchParams({month:'2025-01',confirm:'2025-01',rev})}),{DB,APP_ORIGIN:origin},{email:'director'},owner,()=>({rows,entries,documents}));
 assert.equal((await run(false,0)).status,403);
 assert.equal((await run(true,1)).status,409);
 assert.equal((await run(true,0)).status,303);
 assert.equal((await run(true,0)).status,409);
});
test('same receipt under a second manual reference is blocked for identical lines',()=>{
 const {put}=setup();
 const entry={date,project:'A',debit:'117',credit:'2121',amount:500,reports:[{url:'https://example.org/a'}]};
 put('journal_manual:a',entry);
 assert.throws(()=>put('journal_manual:b',entry),/YG_DUP/);
 put('journal_manual:c',{...entry,amount:1200});
});
test('alerts include unposted approved reports and unmatched allocations',()=>{
 const register={projects:[{requests:[{reports:[{id:'pj1',approved:true,number:'01'}]}]}],allocationIssues:[{bank:'2025:159',reason:'Periksa pembagian'}]};
 assert.equal(inspect(rows,entries,documents,undefined,register).issues.length,2);
});
import {claimSchema} from '../src/finance-controls.mjs';
test('KPB shared payment retains separate references and a duplicate is refused',()=>{
 const {db}=setup();
 db.exec("CREATE TABLE yg_expense_claims(id INTEGER PRIMARY KEY,claim_number INTEGER,amount INTEGER,status TEXT,payment_date TEXT,payment_reference TEXT,closed_by TEXT); INSERT INTO yg_expense_claims(id,claim_number,status) VALUES(1,1,'approved'),(2,2,'approved'),(3,3,'approved')");
 for(const sql of claimSchema)db.exec(sql);
 db.exec("UPDATE yg_expense_claims SET status='paid',payment_date='2025-01-08',payment_reference=CASE WHEN id=1 THEN 'r' ELSE 'r / KPB 2' END WHERE id<3");
 const pay=()=>db.exec("UPDATE yg_expense_claims SET status='paid',payment_date='2025-01-08',payment_reference=' R ' WHERE id=3");
 assert.throws(pay,/YG_DUP/);
 db.exec("INSERT INTO yg_close(month) VALUES('2025-01')");
 assert.throws(pay,/YG_LOCK/);
 assert.equal(db.prepare('SELECT count(*) n FROM yg_book_log').get().n,2);
});
