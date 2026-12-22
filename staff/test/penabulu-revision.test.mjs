import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {schema,controls} from '../src/finance-controls.mjs';
import {integrateFinance,financeProject} from '../src/finance-integration.mjs';
import {penabuluPlan} from '../src/penabulu-revision.mjs';
import {reviewReports} from '../src/finance-pjum-review.mjs';
const project='PENABULU',account='117 · Uang muka kegiatan',bank='1102 · Bank';
function fixture(){
 const archive=[],rows=[],entries=[],documents=new Map();
 for(const [suffix,id,amount,actual,number] of [['005','PJUM-2026-002',50000000,49915000,'02/YG_PPR/06/26'],['025','rep5',4000000,4000000,'05/YG_PPR/09/26']]){
  const parentUmId='UM-2026-EMAIL-'+suffix;
  archive.push({id:parentUmId,type:'UM',project,title:number,status:'Dicairkan',amount,advanceAmount:amount},
   {id,type:'PJUM',parentUmId,project,documentNumber:number,status:'Perlu Revisi',actualAmount:actual,amount:actual});
 }
 for(const [n,date,amount,source] of [[70,'2026-06-11',5000000000,'JV-UM-2026:70-UM-2026-EMAIL-005'],[75,'2026-06-25',8500000,'JV-M-fc040385-3ad4-497a-a526-048eb605447d'],[113,'2026-09-04',400000000,'JV-M-6d6cdcc5-c22e-4370-8500-e9a67dbea007']]){
  const id='2026:'+n;
  rows.push({id,project,date,credit:n===75?amount:0,debit:n===75?0:amount});
  const e={project,date,source,posted:true,bankId:id,amount,credit:n===75?account:bank,debit:n===75?bank:account};
  entries.push(e);documents.set(e,new Set(['evidence']));
 }
 const read=(decisions=new Map())=>({register:integrateFinance(archive,[],{rows},[],decisions),rows,entries,documents,project:financeProject});
 return {read,entries,documents};
}
test('approve two corrected reports once and reuse the three existing cash movements',async()=>{
 const {read,entries}=fixture(),db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE finance_settings(setting_key TEXT PRIMARY KEY,setting_value TEXT)');
 schema.forEach(sql=>db.exec(sql));
 const DB={prepare(sql){const s=db.prepare(sql);let a=[];
 return {first:()=>s.get(...a),all:()=>({results:s.all(...a)}),bind(...args){a=args;return this},run:()=>({meta:s.run(...a)})}}};
 const origin='https://example.org',run=rev=>controls(new Request(origin+'/finance/controls',{method:'POST',headers:{origin},body:new URLSearchParams([['action','pen-rev'],['rev',String(rev)],['um','UM-2026-EMAIL-005'],['um','UM-2026-EMAIL-025']])}),{DB,APP_ORIGIN:origin},{email:'director'},true,()=>read());
 const before=read().register;
 assert.equal((await run(0)).status,303);
 assert.equal((await run(2)).status,409);
 const saved=db.prepare('SELECT setting_value v FROM finance_settings').all().map(x=>JSON.parse(x.v));
 assert.equal(saved.length,4);
 const decisions=new Map(saved.filter(x=>x.actor).map(x=>[x.report,x]));
 entries.push(...saved.filter(Array.isArray).flat());
 const after=read(decisions);
 assert.equal(after.register.totals.pjumApproved,5391500000);
 assert.equal(after.register.totals.outstanding,0);
 assert.equal(after.register.totals.netCash,before.totals.netCash);
 assert.equal(after.register.totals.refundVerified,8500000);
 assert.equal(reviewReports(after).filter(x=>x.journal).length,2);
 assert.equal(entries.filter(x=>x.bankId).length,3);
 assert.equal(penabuluPlan(after,[],[]).length,0);
});
test('reject competing realizations, missing evidence and closed periods',()=>{
 const {read,entries,documents}=fixture();
 const ready=closed=>penabuluPlan(read(),closed,[]).filter(x=>x.ready).length;
 assert.equal(ready([]),2);
 assert.equal(ready([{month:'2026-09'}]),1);
 documents.delete(entries[1]);assert.equal(ready([]),1);
 entries.push({project,amount:400000000,credit:account});assert.equal(ready([]),0);
});
