import test from 'node:test';
import assert from 'node:assert/strict';
import {decemberBankItem, businessDelta,overlayProjects} from '../src/pku-ledger.mjs';
test('Pekanbaru interest and withholding use the exact statement rows once',()=>{
 const a={date:'2026-12-31',time:'23:59:00',description:'Bunga 10803',reference:'-',debit:0,credit:5683.29,balance:225205683.29,key:'2026-12-31|23:59:00|0|568329|22520568329'};
 const b={...a,description:'Pajak 10803',debit:1136.66,credit:0,balance:225204546.63,key:'2026-12-31|23:59:00|113666|0|22520454663'};
 const entries=[a,b].map((r,i)=>({...decemberBankItem(r,[]),source:'test'+i,cashKey:'YG'}));
 assert.match(entries[0].credit,/^4311/);assert.match(entries[1].debit,/^6102/);
 for(const r of [a,b]){
  assert.equal(decemberBankItem(r,entries),null);
  for(const change of [{source:'linked'},{description:'Transfer'},{balance:0},{key:'other'}])assert.equal(decemberBankItem({...r,...change},[]),null);
 }
 const both=entries.concat(entries);
 assert.equal(businessDelta(both,'YG'),454663);
 const reg={projects:[{key:'YG',balance:0,incoming:0,outgoing:0,rows:[]}]};
 overlayProjects(reg,both);overlayProjects(reg,both);
 assert.equal(reg.projects[0].balance,454663);
 assert.equal(reg.projects[0].rows.length,2);
});