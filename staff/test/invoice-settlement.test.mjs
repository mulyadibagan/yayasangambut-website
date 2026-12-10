import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import test from 'node:test';
import {postInvoiceSettlement,settlementLines} from '../src/invoice-settlement.mjs';

test('settlement consumes one existing receipt and proof, preserving bank history', async()=>{
  const db=new DatabaseSync(':memory:');
  db.exec('CREATE TABLE finance_settings(setting_key TEXT PRIMARY KEY,setting_value TEXT); CREATE TABLE yg_invoices(id TEXT,number TEXT,data TEXT,total INTEGER,version INTEGER,status TEXT)');
  const env={DB:{prepare(sql){return {bind(...args){
    const stmt=db.prepare(sql);
    return {first:()=>stmt.get(...args),run:()=>({meta:stmt.run(...args)})};
  }}}}};
  const raw=JSON.stringify({rows:[{id:'2026:1:0',date:'2026-02-10',debit:0,credit:98000}]});
  db.prepare('INSERT INTO finance_settings VALUES(?,?)').run('finance_bank_history_v1',raw);
  db.prepare('INSERT INTO yg_invoices VALUES(?,?,?,?,?,?)').run('a','INV1',JSON.stringify({currency:'IDR',date:'2026-01-01'}),1000,1,'issued');
  const form={invoice:'INV1',project:'Sample',proof:'TEST1234',taxDate:'2026-01-31',tax:'20',proofUrl:'https://drive.google.com/file/d/sample/view',bankId:'2026:1:0',basis:'advance'};
  const post=(extra={})=>postInvoiceSettlement(new Request('https://sample.test/post',{method:'POST',headers:{Origin:'https://sample.test'},body:new URLSearchParams({...form,...extra})}),env,'finance@example.test');
  assert.equal((await post({tax:'21'})).status,409);
  assert.equal((await post()).status,303);
  assert.equal((await post()).status,409);
  const records=db.prepare('SELECT * FROM finance_settings ORDER BY setting_key').all();
  assert.equal(records.length,2);
  assert.equal(records[0].setting_value,raw);
  const lines=settlementLines(JSON.parse(records[1].setting_value));
  assert.deepEqual(lines.map(line=>line.amount),[100000,98000,2000]);
  assert.equal(lines[0].amount,lines[1].amount+lines[2].amount);
});
