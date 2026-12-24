import test from 'node:test';
import assert from 'node:assert/strict';
import {attachReviews} from '../src/bank-evidence.mjs';
import {bankSummary,cheque699042Plan} from '../src/finance-journal.mjs';
import {unifiedBank} from '../src/unified-bank.mjs';

test('CSV source — one withdrawal preserves all three journal numbers with no repeated bank amount',async()=>{
 const id='2026:159',date='2026-12-21',description='Cash Withdrawal 699042';
 const rows=[['PENABULU',45300000],['YG',10913200],['APRIL',27334000]].map(([project,n],i)=>({
  id:id+':'+i,year:2026,date,description,project,credit:0,debit:n*100}));
 const entries=cheque699042Plan(rows,[],id).map(e=>({...e,posted:true,archiveBatch:true}));
 const history={rows,coverage:[{year:2026,from:date,to:date,opening:8354720000,ending:0}],
  closing:{bankClosing:0,entries:[{index:159,date,description,reference:'',balance:0,debit:83547200,credit:0}]}};
 const env={DB:{prepare:()=>({bind:()=>({first:async()=>({setting_value:JSON.stringify({rows:[{code:'1102',d:83547200,c:0}]})})}),all:async()=>({results:[]})})}};
 const bankRows=new Map();
 const summary=await bankSummary(env,history,{entries},list=>list.forEach(r=>bankRows.set(r.id,r)));
 const report=unifiedBank(history,[],entries,summary);
 const saved={...report.rows[0],checked:1,result:{status:'Periksa'}};
 env.DB.prepare=sql=>({all:async()=>({results:sql.includes('bank_verify_v1')?[{setting_value:JSON.stringify(saved)}]:[]})});
 await attachReviews(env,report,true,bankRows);
 assert.equal(report.rows.length,1);
 const row=report.rows[0];
 assert.equal(row.outgoing,8354720000);
 assert.equal(row.allocations.reduce((n,[,v])=>n-v,0),row.outgoing);
 assert.deepEqual(row.review.journals.sort(),['JV-699042-APRIL','JV-699042-PENABULU','JV-699042-YG']);
 assert.equal(row.review.confirmed,false);
});
