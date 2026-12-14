import test from 'node:test';
import assert from 'node:assert/strict';
import {integrateFinance} from '../src/finance-integration.mjs';
const project='PPCF';
const um={id:'u',type:'UM',project,amount:70093500,status:'Dicairkan',paymentDate:'2026-01-21'};
const reports=[38844000,31249500].map((advanceAmount,i)=>({id:'p'+i,project,type:'PJUM',parentUmId:'u',
 status:'Disetujui',advanceAmount,actualAmount:[38821000,31000000][i],documentUrl:'https://docs.google.com/spreadsheets/d/abcdefghijklmnop'+i+'/edit'}));
const debit={id:'2026:7',project,debit:um.amount*100,credit:0,date:um.paymentDate,reference:'00496134'};
const [one,two]=reports.map((r,i)=>({id:'2026:'+(17+i*2),project,date:'2026-02-11',reference:'99101',debit:0,
 credit:[23000,249500][i]*100,evidence:[{url:r.documentUrl+'?usp=drive'}]}));
const run=rows=>integrateFinance([um,...reports],[],{rows}).projects.find(p=>p.id===project).requests[0];
test('one debit, two distinct same-day returns in reverse order',()=>{
 const r=run([debit,two,one]);
 assert.equal(r.outstanding,0);
 assert.deepEqual(r.settlements.map(s=>[s.reportId,s.amount]),[['p0',2300000],['p1',24950000]]);
});
test('incomplete, ambiguous and conflicting evidence leaves the group open',()=>{
 for(const patch of [{project:'ARC3'},{credit:1},{dateIssue:true},{evidence:[]},{date:'2026-01-10'}])
  assert.equal(run([debit,one,{...two,...patch}]).refund,0);
 for(const rows of [[one,two],[debit,one,two,{...two,id:'2026:21'}],[debit,one]])assert.equal(run(rows).refund,0);
});
