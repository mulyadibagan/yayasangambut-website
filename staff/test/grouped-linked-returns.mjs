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

import {bankNoteSignature} from '../src/pjum-match.mjs';
test('reviewed group resolves unlinked reports by ID, never by list order',()=>{
 const archived=reports.map(({documentUrl,advanceAmount,...r})=>r).reverse();
 const text=['Setoran PJUM gabungan | PPCF | u',...reports.map((r,i)=>
  [r.id,r.actualAmount,[one,two][i].id,[23000,249500][i],r.documentUrl].join(' | '))].join('\n');
 const note={text,bankId:debit.id,by:'mulyadi@yayasangambut.org',signature:bankNoteSignature([debit]),at:'2026-12-14'};
 const check=(change={},rows=[debit,two,one])=>integrateFinance([um,...archived],[],{rows,groupNotes:[{...note,...change}]}).projects[0].requests[0];
 assert.equal(check().refund,27250000);
 assert.equal(check().outstanding,0);
 for(const change of [{text:text.replace('23000','23001')},{text:text.replace(two.id,one.id)},{by:'other@example.org'},{signature:'old'},{text:text.replace('p0','p1')}])assert.equal(check(change).refund,0);
 assert.equal(check({},[debit,one,{...two,evidence:[]}]).refund,0);
});

test('explain archived share mismatch without changing the settlement',()=>{
 const note={text:['Setoran PJUM gabungan | PPCF | u',...reports.map((r,i)=>
  [r.id,r.actualAmount,[one,two][i].id,[23000,249500][i],r.documentUrl].join(' | '))].join('\r\n'),
  bankId:debit.id,by:'mulyadi@yayasangambut.org',signature:bankNoteSignature([debit]),at:'2026-12-14'};
 const data=integrateFinance([um,...reports.map(r=>({...r,documentUrl:null,advanceAmount:um.amount}))],[],
  {rows:[one,two,debit],groupNotes:[note]});
 assert.equal(data.projects[0].requests[0].refund,0);
 assert.match(data.warnings[0].reason,/Nilai UM pada laporan/);
 assert.ok(!JSON.stringify(data.warnings).includes('https://'));
});

test('reviewed physical IDs accept one indexed row per bank entry, reject split or stale rows',()=>{
 const rows=[debit,one,two].map(b=>({...b,id:b.id+':0'}));
 const note={text:['Setoran PJUM gabungan | PPCF | u',...reports.map((r,i)=>
  [r.id,r.actualAmount,[one,two][i].id,[23000,249500][i],r.documentUrl].join(' | '))].join('\r\n'),
  bankId:debit.id,by:'mulyadi@yayasangambut.org',signature:bankNoteSignature([rows[0]]),at:'2026-12-14'};
 const runGroup=bank=>integrateFinance([um,...reports.map(r=>({...r,documentUrl:null}))],[],
  {rows:bank,groupNotes:[note]}).projects[0].requests[0];
 assert.equal(runGroup(rows).refund,27250000);
 for(const b of [debit,one,two])assert.equal(runGroup([...rows,{...b,id:b.id+':1',credit:1,debit:0,evidence:[]}]).refund,0);
 assert.equal(runGroup([{...rows[0],description:'changed'},...rows.slice(1)]).refund,0);
});
