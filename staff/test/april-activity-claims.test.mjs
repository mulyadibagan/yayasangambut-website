import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {loadAprilClaim, saveAprilClaim} from '../src/april-activity-claims.mjs';

test('APRIL claim edits preserve the original version, reject stale writes, and stay within the budget term', async () => {
  const db = new DatabaseSync(':memory:');
  for (const file of ['0047_project_budgets.sql','0093_april_activity_claims.sql']) {
    db.exec(readFileSync(new URL('../migrations/'+file, import.meta.url), 'utf8'));
  }
  const budget={periodStart:'2026-10-01',periodEnd:'2026-12-31',
    activities:['1.1','2.1','2.2','3.4'].map(code=>({code,management:false}))};
  db.prepare('INSERT INTO yg_project_budgets VALUES (?,?,?,?,?)')
    .run('APRIL',1,JSON.stringify(budget),'finance@example.org','2026-12-10');
  const env={DB:{prepare(sql){
    const stmt=db.prepare(sql);
    return {bind(...args){
      return {first:()=>stmt.get(...args),run:()=>({meta:stmt.run(...args)})};
    }};
  }}};
  const original=await loadAprilClaim(env,budget);
  assert.equal(original.items.reduce((sum,row)=>sum+row.amount,0),27334000);
  const user={email:'finance@example.org'};
  const corrected={...original,budgetVersion:1,status:'submitted',
    items:original.items.map(row=>({...row,amount:row.amount+1000}))};
  await assert.rejects(saveAprilClaim(env,user,{...corrected,items:[original.items[0],original.items[0]]}),{status:400});
  assert.equal((await saveAprilClaim(env,user,corrected)).version,2);
  await assert.rejects(saveAprilClaim(env,user,corrected),{status:409});
  assert.deepEqual((await loadAprilClaim(env,budget)).items,corrected.items);
  assert.equal(await loadAprilClaim(env,{periodStart:'2027-01-01',periodEnd:'2027-03-31'}),null);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM yg_april_activity_claims').get().count,2);
});
