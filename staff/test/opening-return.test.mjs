import test from 'node:test';
import assert from 'node:assert/strict';
import {openingReturn} from '../src/finance-journal.mjs';
import {bankNoteSignature} from '../src/pjum-match.mjs';
const pos={code:'117',date:'2026-01-01',name:'Sisa uang muka PPCF FDRS',notes:'UM-2025-021 cocok dengan setoran bank 14 Januari 2026.',d:89750,c:0};
const opening={id:'active',year:2026,approvedAt:'2026-12-09',rows:[pos]};
const id='2026:4',b={id:id+':0',project:'PPCF',credit:8975000,debit:0,date:'2026-01-14',reference:'99101',
 description:'PPCF · Sisa UM FDRS',evidence:[{url:'https://docs.google.com/spreadsheets/d/example/edit'}]};
const n={by:'mulyadi@yayasangambut.org',text:'Audit https://drive.google.com/file/d/example/view',signature:bankNoteSignature([b])};
const run=(o=opening,rows=[b],existing=[],note=n)=>openingReturn(o,rows,existing,new Map([[id,[note]]]),id);
test('prior year residual: bank and advance only, no expense or second posting',()=>{
 const e=run();
 assert.deepEqual([e.debit,e.credit,e.amount,e.bankId,e.requestId],['1102 · Bank','117 · Uang muka kegiatan',8975000,id,'UM-2025-021']);
 for(const existing of [e,{bankId:b.id},{requestId:e.requestId},{date:b.date,amount:e.amount,debit:e.debit}])
  assert.equal(run(opening,[b],[existing]),null);
});
test('reject draft, partial, wrong date, ambiguous, stale, missing evidence or unreviewed return',()=>{
 for(const o of [null,{...opening,approvedAt:null},{...opening,rows:[pos,pos]},...[
  {d:100000},{code:'1121'},{name:'SPM'},{notes:'UM-2025-021 setoran 13 Januari 2026'}].map(x=>({...opening,rows:[{...pos,...x}]}))])assert.equal(run(o),null);
 for(const rows of [[b,b],[{...b,evidence:[]}],[{...b,dateIssue:true}],[b,{...b,id:'2026:6'}]])assert.equal(run(opening,rows),null);
 for(const change of [{signature:'stale'},{by:'other@example.org'},{text:'nothing'},{parts:[]}] )assert.equal(run(opening,[b],[],{...n,...change}),null);
});

import {integrateFinance} from '../src/finance-integration.mjs';
test('only reconciled prior-year bank entry clears its exact outstanding UM once',()=>{
 const um={id:'UM-2025-021',type:'UM',project:'PPCF',status:'Dicairkan',amount:61689750};
 const report={id:'report',parentUmId:um.id,type:'PJUM',project:'PPCF',status:'Disetujui',actualAmount:61600000};
 const check=openingReturns=>integrateFinance([um,report],[],{rows:[b],openingReturns}).projects[0].requests[0];
 const e={...run(),posted:true};
 assert.equal(check([e]).outstanding,0);
 assert.equal(check([e]).settlements.length,1);
 for(const list of [[],[e,e],[{...e,amount:1}],[{...e,bankId:'2026:8'}]])assert.equal(check(list).outstanding,b.credit);
});

test('match the complete day and UM number in opening notes',()=>{
 const early={...b,date:'2026-01-04'};
 const note={...n,signature:bankNoteSignature([early])};
 assert.equal(run(opening,[early],[],note),null);
 const other={...pos,d:12000,notes:'UM-2025-0210'};
 assert.equal(run({...opening,rows:[pos,other]})?.requestId,'UM-2025-021');
 assert.equal(run({...opening,rows:[pos,{...other,notes:'UM-2025-021'}]}),null);
});
