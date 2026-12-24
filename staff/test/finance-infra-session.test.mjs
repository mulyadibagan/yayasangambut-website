import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {financeOwner,financeDashboardAccess,aprilCashAccess} from '../src/finance-access.mjs';

test('Finance SSO reads live scopes once and never caches a revocation',async()=>{
 const source=readFileSync(new URL('../src/worker.mjs',import.meta.url),'utf8');
 const code=source.slice(source.indexOf('async function session('),source.indexOf('async function authStart('));
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE sessions(id TEXT,user_id TEXT,expires INTEGER);
 CREATE TABLE users(id TEXT,email TEXT,disabled INTEGER,role TEXT);
 CREATE TABLE webgis_access(email TEXT,scope TEXT);
 INSERT INTO sessions VALUES ('parent','1',9999999999999);
 INSERT INTO users VALUES ('1','unit@example.org',0,'staff');`);
 let reads=0;
 const session=Function('query','cookies','fail',code+';return session')(
  (_,sql,...args)=>({first(){reads++;return db.prepare(sql).get(...args)}}),()=>({}),n=>{throw Error(String(n))});
 const run=()=>session({},{financeParent:'parent',GOOGLE_WORKSPACE_DOMAIN:'example.org'});
 assert.deepEqual(await run(),{id:'1',email:'unit@example.org',disabled:0,role:'staff'});
 assert.equal(reads,1);
 db.exec("INSERT INTO webgis_access VALUES ('unit@example.org','kups-finance')");
 await assert.rejects(run,/403/);
 db.exec('DELETE FROM webgis_access; UPDATE users SET disabled=1');
 await assert.rejects(run,/401/);
 db.exec("UPDATE users SET disabled=0,email='unit@outside.org'");
 await assert.rejects(run,/403/);
 db.exec('UPDATE sessions SET expires=0');
 await assert.rejects(run,/401/);
 db.close();
});

test('finance dashboard, director and project viewer roles are distinct',()=>{
 for(const [name,role,flags] of [['mulyadi','admin','111'],['mulyadi','staff','000'],['rienaprasiddha','staff','011'],['zamharier','staff','001'],['rafimerbamas','staff','001'],['other','admin','000']]){
  for(const disabled of [false,true]){
   const u={email:name+'@yayasangambut.org',role,disabled};
   assert.equal([financeOwner,financeDashboardAccess,aprilCashAccess].map(fn=>Number(fn(u))).join(''),disabled?'000':flags);
  }
 }
});

test('reject non-applicants before setting up claim storage',()=>{
 const source=readFileSync(new URL('../src/worker.mjs',import.meta.url),'utf8');
 const route=source.split("if(url.pathname==='/finance/advances/claims'||")[1].split('return expenseClaimsRoute')[0];
 assert.ok(route.indexOf('if(!advanceAccess(u))fail(403')>=0);
 assert.ok(route.indexOf('await install(env.DB)')>route.indexOf('if(!advanceAccess(u))fail(403'));
});
