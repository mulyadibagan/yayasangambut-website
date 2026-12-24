import test from 'node:test';
import assert from 'node:assert/strict';
import {accountLedger} from '../src/finance-journal.mjs';
import {bankIdentity} from '../src/finance-monthly-sources.mjs';
import {printLedger} from '../src/project-print.mjs';
import {statement} from '../finance-ui/cash-control.js';
const date='2026-12-21',id='2026:159',amount=2733400000;
function fixture(key='APRIL'){
 const entry={project:key,date,amount,source:'JV-699042-'+key,posted:true,bankId:id+':1',credit:'1102 · Bank',debit:'5201 · Beban'};
 const entries=[entry,{...entry,project:'YG',amount:1091320000},{...entry,posted:false},{...entry,date:'2026-12-22'}];
 const p={key,opening:0,incoming:0,outgoing:amount,balance:-amount,matched:true,rows:[{date,id,amount:-amount}]};
 const totals={reported:0,review:0,pending:0,reserved:0,kpb:amount,budget:3000000000};
 const d={key,asOf:date,balance:p.balance,...totals,rows:[{...totals,code:'A',name:'Lokakarya'}],
  claimed:[{id:3,source:entry.source,amount}],position:[0,0,0,0],ledger:printLedger(entries,key,date,accountLedger,bankIdentity)};
 return {p,d,entry};
}
for(const key of ['APRIL','SPM-CLS'])test('repeat print isolates project share '+key,()=>{
 const x=fixture(key),before=structuredClone(x);
 for(let i=0;i<2;i++){
  assert.equal(statement('donor',x.p,date,x.d).rows.at(-1)[5],'27334000,00');
  assert.equal(statement('financial',x.p,date,x.d).rows.at(-1)[1],'27334000,00');
 }
 assert.deepEqual(x,before);
});
test('duplicate posting, wrong bank reference and expense mismatch block output',()=>{
 const {p,d,entry}=fixture();
 assert.equal(printLedger([entry,entry],p.key,date,accountLedger,bankIdentity),null);
 p.rows[0].id='2026:158';
 assert.throws(()=>statement('financial',p,date,d),/Referensi/);
 p.rows[0].id=id;
 d.rows[0].reported=d.reported=1;
 assert.throws(()=>statement('donor',p,date,d),/Selisih/);
});
