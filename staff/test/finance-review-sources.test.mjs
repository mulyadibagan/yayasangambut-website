import test from 'node:test';
import assert from 'node:assert/strict';
import {hasReviewedReplacement} from '../src/bank-evidence.mjs';
import {bankSummary,cheque699042Plan} from '../src/finance-journal.mjs';

test('Bank review links a unique paid UM to its cheque without adding postings',async()=>{
 const id='2026:159',date='2026-12-21',description='Cash Withdrawal 699042';
 const rows=[['PENABULU',45300000],['YG',10913200],['APRIL',27334000]].map(([project,n],i)=>({
  id:id+':'+i,year:2026,date,description,project,credit:0,debit:n*100}));
 const entries=cheque699042Plan(rows,[],id).map(e=>({...e,posted:true,archiveBatch:true}));
 const history={rows,coverage:[{year:2026,from:date,to:date,opening:8354720000,ending:0}],
  closing:{bankClosing:0,entries:[{index:159,date,description,reference:'',balance:0,debit:83547200,credit:0}]}};
 const a={project:'PENABULU',paid:date,total:45300000,number:'07/YG_PPR/12/26',document:'https://docs.google.com/spreadsheets/d/synthetic_advance_12345/edit'};
 for(const [paid,expected] of [[[a],3],[[a,a],2],[[{...a,total:1}],2],[[{...a,number:'other'}],2],[[],2]]){
  const env={DB:{prepare:sql=>({bind:()=>({first:async()=>null}),all:async()=>({results:sql.includes('yg_advance_requests')?paid:[]})})}};
  let list;
  await bankSummary(env,history,{entries},items=>list=items);
  assert.equal(list.length,1);
  assert.equal(list[0].documents.size,expected);
  assert.equal(list[0].documents.has(a.document),expected===3);
  assert.equal(list[0].matches.length,3);
  assert.equal(list[0].debit,8354720000);
  assert.ok(rows.every(r=>!r.evidence));
 }
});
test('No replacement from unrelated or truncated archive hits',()=>{
 const hits=['Arsip tidak aktif · periksa','Dokumen pendamping'].map((name,i)=>({name,source:'Drive',url:'https://drive.google.com/open?id=unrelated_file_'+i}));
 for(const candidateCount of [2,3])assert.equal(hasReviewedReplacement({account:'BTR',id:'2026:55'},{hits,candidateCount,errors:['Arsip tidak aktif']}),false);
});
