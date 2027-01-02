import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {schema,inspectPekanbaru} from '../src/finance-controls.mjs';
import {evidenceReply} from '../src/finance-integration.mjs';
import {pairedFinanceView,financeYear} from '../finance-ui/paired-finance.js';
const row={key:'a',date:'2026-12-30',source:'j',debit:0,credit:50,balance:50};
const entry={pkuKey:'a',date:row.date,source:'j',amount:5000,debit:'1102.02 · Bank',credit:'117 · UM'};
test('cash control rejects same amount on wrong side, date, key, running balance or duplicate',()=>{
 assert.deepEqual(inspectPekanbaru([row],[entry]),[]);
 for(const change of [{date:'2027-01-01'},{pkuKey:'b'},{credit:entry.debit,debit:entry.credit}])
  assert.ok(inspectPekanbaru([row],[{...entry,...change}]).length);
 assert.ok(inspectPekanbaru([{...row,balance:0}],[entry]).length);
 assert.ok(inspectPekanbaru([row,row],[entry]).length);
});
test('locked register is preserved while next period can append exactly once',()=>{
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE finance_settings(setting_key TEXT PRIMARY KEY,setting_value TEXT)');
 for(const sql of schema)db.exec(sql);
 const put=db.prepare('INSERT INTO finance_settings VALUES (?,?)');
 put.run('pku_statement_v1',JSON.stringify({rows:[row]}));
 db.exec("INSERT INTO yg_close(month) VALUES ('2026-12')");
 const update=rows=>db.prepare("UPDATE finance_settings SET setting_value=? WHERE setting_key='pku_statement_v1'").run(JSON.stringify({rows}));
 assert.throws(()=>update([]),/YG_LOCK/);
 assert.throws(()=>update([{...row,date:'2027-01-01'}]),/YG_LOCK/);
 assert.throws(()=>db.exec('DELETE FROM finance_settings'),/YG_LOCK/);
 update([row,{...row,key:'b',date:'2027-01-01'}]);
 put.run('journal_bank_posting:b',JSON.stringify({...entry,pkuKey:'b',date:'2027-01-01'}));
 assert.throws(()=>put.run('journal_bank_posting:c',JSON.stringify({...entry,pkuKey:'b',source:'c',date:'2027-01-02'})),/YG_DUP/);
 db.close();
});
test('current register includes open prior advances and current reports without doubling disbursements',()=>{
 const year=financeYear(),date=(Number(year)-1)+'-01-01';
 const requests=[{id:'a',paid:true,date,amount:100,unaccounted:100,reports:[]},{id:'b',paid:true,date,amount:70,refund:20,underReview:50,reports:[{date:year+'-01-01',submitted:true,approved:false}]}];
 const data={projects:[{id:'P',requests}]};
 assert.equal(pairedFinanceView(data,{year}).totals.amount,0);
 const v=pairedFinanceView(data,{year,includeCarry:true});
 assert.equal(v.rows.length,2);assert.equal(v.totals.unaccounted,100);assert.equal(v.totals.underReview,50);
 assert.equal(pairedFinanceView(data,{includeCarry:true}).totals.amount,170);
});
test('ambiguous notification, incorrect amount or unrelated attachment stays visible',()=>{
 const mail={id:'MAIL-1111111111111111',sourceEmailId:'1111111111111111',title:'[YG Finance] Mohon pemeriksaan PJUM - 01/X/02/2028',type:'PJUM'};
 const report={type:'PJUM',id:'PJUM-WORKFLOW-a',workflowId:'a',parentUmId:'u',submissionVerified:true,actualAmount:70,advanceAmount:100,documentNumber:'01/X/02/2028',project:'P'};
 const records=new Map([['u',{type:'UM',workflowId:'a',workflowPaid:true,amount:100,project:'P'}],[report.id,report]]);
 assert.equal(evidenceReply(mail,records)?.target,report.id);
 for(const change of [{amount:15},{documentName:'original.xlsx'},{project:'other'}])assert.equal(evidenceReply({...mail,...change},records),null);
 records.set('other',{...report,id:'PJUM-WORKFLOW-b',workflowId:'b'});
 assert.equal(evidenceReply(mail,records),null);
});