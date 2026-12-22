import test from 'node:test';
import assert from 'node:assert/strict';
import {archiveView} from '../src/finance-archive-gl.mjs';
import {inspect} from '../src/finance-controls.mjs';
import {isoDate} from '../scripts/finance-history-policy.mjs';

test('archive dates require calendar validity and matching short year',()=>{
 assert.equal(isoDate('06-May-25',2025),'2025-05-06');
 assert.equal(isoDate('13 Agt 24',2024),'2024-08-13');
 assert.equal(isoDate('31-Dec-23',2023),'2023-12-31');
 assert.throws(()=>isoDate('32-Aug-23',2023));
 assert.throws(()=>isoDate('31-Dec-22',2023));
});
test('unverified GL labels cannot exempt a partial register or adjust balances',async()=>{
 const h={rows:[{id:'2025:0',year:2025,date:'2025-01-15',debit:100,credit:0,glReference:{}}],coverage:[{year:2025,difference:5}]};
 const view=await archiveView(h);
 assert.equal(view.coverage[0].difference,5);
 assert.equal(inspect(view.rows,[],new Map()).issues[0].reason,'Belum ada jurnal bank');
 assert.ok(h.rows[0].glReference);
});
test('a GL link cannot conceal a competing bank posting or an uncertain source date',()=>{
 const row={id:'2024:80',date:'2024-10-23',project:'YG',credit:0,debit:100,glReference:{checkDate:true}};
 const e={source:'JV',date:row.date,bankId:row.id,amount:100,credit:'1102 · Bank',debit:'117',project:'YG'};
 const result=inspect([row],[e],new Map([[e,new Set(['doc'])]]));
 assert.equal(result.issues.length,2);
 assert.match(result.issues[0].reason,/duplikasi/);
 assert.match(result.issues[1].reason,/tanggal GL/);
});

import {reviewReports} from '../src/finance-pjum-review.mjs';
for(const [id,parent,fund,amount,index,day,date,code] of [
 ['PJUM-2026-EMAIL-006','UM-2026-RESTORASI-001','RESTO',500000000,70,'2026-06-11','2026-06-09','5201'],
 ['PJUM-2026-EMAIL-020','UM-2026-EMAIL-016','YG',3000000000,6,'2026-01-21','2026-02-10','1141'],
 ['PJUM-2026-EMAIL-021','UM-2026-BANK-001','SPMCLS',327000000,3,'2026-01-13','2026-02-01','1141'],
 ['PJUM-WORKFLOW-113d9d19-1155-466c-baff-706f759aa73b','MAIL-1A1D833EBC88B1FE','YG',4350000000,135,'2026-11-16','2026-11-17','1201']
])test('one noncash realization per verified advance '+index,()=>{
 const report={id,number:index===135?'02/YG_Sav/11/2026':id,approved:true,amount,date,url:index===135?'/finance/advances?id='+id.slice(14):null};
 const r={id:parent,number:'UM',paid:true,amount,approved:amount,reports:[report]};
 const register={projects:[{id:fund,requests:[r]}]};
 const payment={source:'JV-'+index,posted:true,date:day,bankId:'2026:'+index,debit:'117 · Uang muka kegiatan',credit:'1102 · Bank',amount,project:fund};
 const entries=[payment],documents=new Map([[payment,new Set(['proof'])]]);
 if(index===70)entries.push({...payment,amount:5000000000,project:'PENABULU',source:'JV-other'});
 const review=()=>reviewReports({register,entries,documents})[0];
 const {line}=review();
 assert.equal(line.debit.slice(0,4),code);
 assert.equal(line.credit,payment.debit);
 assert.equal(line.amount,amount);
 assert.equal(line.date,index===70?day:date);
 assert.equal(line.bankId,undefined);
 entries.push({...line,posted:true});
 assert.equal(review().journal,line.source);
 assert.equal(review().line,undefined);
 entries.pop();entries.push({...payment});
 assert.equal(review().line,undefined);
 entries.pop();documents.clear();
 assert.equal(review().line,undefined);
});
