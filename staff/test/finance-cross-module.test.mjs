import test from 'node:test';
import assert from 'node:assert/strict';
import {accountLedger, bankSummary, cheque699042Plan} from '../src/finance-journal.mjs';
import {unifiedBank} from '../src/unified-bank.mjs';
import {projectRegister} from '../src/project-register.mjs';
import {dayunFunds} from '../src/fund-advance.mjs';
import {registerAdvances} from '../src/register-advances.mjs';
import {spmAllocationId} from '../src/finance-project-transfer.mjs';
import {availableCash} from '../scripts/finance-available-cash.mjs';
import {aprilCreditKind} from '../finance-ui/april-cash-policy.js';
import {cashControl,cashCSV} from '../finance-ui/cash-control.js';

const bank='1102 · Bank', business='1102.02 · Pekanbaru';
const keys=['APRIL','PENABULU','SPMCLS','ARC3','PPCF','SPM25','BPDPKS','AK_CORE_2025','CORE26','RESTO','MAEARTH'];
const sen=x=>Math.round(x*100);
const opening=100000000.19;
const env={DB:{prepare:()=>({bind:()=>({first:async()=>({setting_value:JSON.stringify({rows:[{code:'1102',d:opening,c:0}]})})}),all:async()=>({results:[]})})}};

// Synthetic statement and independent closing control, in rupiah. Journal and register use sen.
function sample(key){
 const entries=[],rows=[],posted=[];
 let cash=sen(opening);
 for(const [i,value] of [800.25,-620,19.75].entries()){
  const date='2026-06-0'+(i+1),id='2026:'+i,description=['Payment','UM','Sisa UM'][i];
  const credit=Math.max(0,value),debit=Math.max(0,-value);
  cash+=sen(value);
  entries.push({index:i,date,description,credit,debit,balance:cash/100,allocations:[{bucket:key,amount:value}]});
  rows.push({year:2026,id,date,description,project:key,credit:sen(credit),debit:sen(debit),
   funding:'activities',evidence:[{url:'https://drive.google.com/file/d/example-source-'+i+'/view'}]});
  posted.push({posted:true,date,source:'JV-'+i,bankId:id,project:key,amount:sen(Math.abs(value)),
   debit:value>0?bank:'UM',credit:value<0?bank:i===0?'Grant':'UM'});
 }
 // PJUM recognition changes the expense and UM balances only.
 posted.push({posted:true,source:'PJUM',date:'2026-06-04',project:key,amount:60025,debit:'Expense',credit:'UM'});
 const closing={entries,bankClosing:opening+200,asOf:'2026-06-30',projects:[{key,opening:0,incoming:820,outgoing:620,balance:200}]};
 return {posted,history:{rows,closing,coverage:[{year:2026,from:'2026-01-01',to:closing.asOf,opening:sen(opening),ending:sen(opening)+20000}]}};
}

async function audit({posted,history}){
 const summary=await bankSummary(env,history,{entries:posted});
 assert.equal(summary.remaining,0,'unmatched bank movement');
 assert.equal(summary.unlinkedJournalCount,0,'orphan posting');
 assert.equal(summary.difference,0,'bank vs journal');
 const report=unifiedBank(history,[],posted,summary);
 const project=projectRegister(history).projects[0];
 assert.ok(project.matched,'project cash totals');
 assert.ok(cashControl(project).ready,'project UI control');
 assert.equal(cashCSV(project,summary.cutoff).split('\r\n').length,report.rows.length+1);
 const ledger=accountLedger(posted);
 const gl=ledger.find(a=>a.name===bank);
 assert.equal(gl.debit-gl.credit+sen(opening),summary.closing);
 assert.equal(gl.lines.length,report.rows.length);
 assert.equal(ledger.reduce((n,a)=>n+a.debit-a.credit,0),0);
 const um=ledger.find(a=>a.name==='UM');
 assert.equal(um.debit,um.credit);
 for(const r of report.rows){
  assert.equal(r.status,'Cocok dengan jurnal');
  assert.ok(r.evidence>0,'missing source');
  const line=gl.lines.filter(l=>l.entry.bankId===r.id);
  assert.equal(line.length,1);
  assert.equal(line[0].entry.project,project.key,'journal attribution');
  assert.deepEqual(r.allocations,[[project.key,r.incoming-r.outgoing]]);
  assert.equal(project.rows.find(x=>x.id===r.id)?.amount,line[0].debit-line[0].credit);
 }
 assert.equal(project.rows[2].kind,'Pengembalian UM');
 assert.equal(project.balance,project.opening+project.rows.reduce((n,r)=>n+r.amount,0),'project net');
 const dashboard=availableCash({generalSaving:opening,salaryReserve:0},[{balance:project.balance/100}]);
 assert.equal(sen(dashboard.totalCash),report.rows.at(-1).balance,'dashboard vs bank');
 return dashboard;
}
for(const key of keys)test(key+' — bank, journal, ledger, project and dashboard agree after replay',async()=>{
 const data=sample(key),before=structuredClone(data);
 const first=await audit(data);
 assert.deepEqual(await audit(data),first);
 assert.deepEqual(data,before);
});
test('APRIL — one bank debit, three distinct postings, no second KPB',async()=>{
 const id='2026:159',date='2026-12-21';
 const rows=[['PENABULU',45300000],['YG',10913200],['APRIL',27334000]].map(([project,n],i)=>({
  id:id+':'+i,date,project,year:2026,description:'Cash Withdrawal 699042',debit:sen(n),credit:0}));
 const plan=cheque699042Plan(rows,[],id).map(e=>({...e,posted:true,archiveBatch:true}));
 assert.equal(plan.length,3);
 assert.equal(new Set(plan.map(e=>e.source)).size,3);
 assert.equal(plan.filter(e=>e.project==='APRIL'&&e.debit.startsWith('5201')).length,1);
 assert.deepEqual(cheque699042Plan(rows,plan,id),[]);
 assert.deepEqual(cheque699042Plan([...rows,rows[2]],[],id),[]);
 const coverage=[{year:2026,from:date,to:date,opening:sen(opening),ending:sen(opening)-8354720000}];
 const summary=await bankSummary(env,{coverage,rows},{entries:plan});
 assert.deepEqual([summary.count,summary.remaining,summary.difference],[1,0,0]);
 assert.equal(accountLedger(plan).find(a=>a.name===bank).credit,8354720000);
});
test('APRIL — restricted service money protected, refund releases cover only once',()=>{
 const rows=[[400,'services'],[-75,'activities'],[25,'activities']].map(([n,funding],i)=>({
  date:'2026-06-0'+(i+1),project:'APRIL',funding,id:'2026:'+i,description:i===2?'Sisa UM':'',
  credit:sen(Math.max(n,0)),debit:sen(Math.max(-n,0))}));
 const d=dayunFunds({rows});
 assert.equal(aprilCreditKind(rows[2]),'refund');
 assert.deepEqual([d.services,d.activities,d.advance,d.review],[40000,-5000,5000,false]);
 assert.equal(dayunFunds({rows:[...rows,rows[2]]}).review,true);
 assert.deepEqual(dayunFunds({rows:rows.slice().reverse()}),d);
 const ledger=accountLedger(d.entries);
 assert.ok(!ledger.some(a=>a.name.startsWith('1102')));
 const saving=ledger.find(a=>a.name.endsWith('Saving Umum YG'));
 assert.equal(saving.debit-saving.credit,d.advance);
});
test('combined dashboard counts restricted, outstanding and already booked advances once',()=>{
 const transfer={id:spmAllocationId,from:'SPMCLS',to:'STAFF',date:'2026-06-01',advance:12,value:50};
 const p={key:'PENABULU',opening:0,balance:-27500,matched:true,rows:[{id:'2026:1',date:transfer.date,amount:-27500}]};
 const lines=registerAdvances([p],[transfer],spmAllocationId);
 assert.equal(lines.length,2);
 assert.deepEqual(registerAdvances([p],[transfer],spmAllocationId,lines),[]);
 const spm=projectRegister({closing:{entries:[],projects:[{key:'SPMCLS',balance:0,incoming:0,outgoing:0}],transfers:[transfer]}}).projects[0];
 assert.equal(spm.fundingPosition.net,-1200);
 const cash=availableCash({generalSaving:988,salaryReserve:25},[
  {balance:350,fundAdvance:50},{balance:p.balance/100},{balance:spm.balance/100,bookedAdvance:spm.fundingPosition.outstanding/100}]);
 assert.deepEqual(cash,{projectAdvance:337,projectAvailable:400,generalAvailable:663,savingAvailable:688,totalCash:1088});
 assert.equal(lines.reduce((n,e)=>n+e.amount,0)+5000,sen(cash.projectAdvance));
});
test('Pekanbaru — two unique receipts and no duplicate source',async()=>{
 const {history,posted}=sample('APRIL');
 const local=[12,7].map((credit,i)=>({key:String(i),source:'PK-'+i,date:'2026-06-10',credit,debit:0,balance:i?19:12}));
 const entries=posted.concat(local.map(r=>({source:r.source,posted:true,pkuKey:r.key,date:r.date,amount:sen(r.credit),debit:business,credit:'Donation'})));
 const summary=await bankSummary(env,history,{entries});
 const report=unifiedBank(history,local,entries,summary);
 assert.deepEqual(report.checks,{BTR:0,PKU:0});
 assert.equal(report.rows.filter(r=>r.status==='Cocok dengan jurnal').length,5);
 assert.equal(accountLedger(entries).find(a=>a.name===business).debit,1900);
 assert.throws(()=>unifiedBank(history,[...local,local[1]],entries,summary),/ganda/);
});
for(const [name,damage,reason] of [
 ['duplicate payment',x=>x.posted.push({...x.posted[1]}),/unmatched/],
 ['missing bank link',x=>x.posted[0].bankId='2026:99',/unmatched/],
 ['wrong project',x=>x.posted[0].project='OTHER',/attribution/],
 ['missing receipt',x=>x.history.rows[0].evidence=[],/missing source/],
 ['unbalanced allocation',x=>x.history.closing.entries[0].allocations[0].amount-=1,/project cash/],
 ['altered balance',x=>x.history.closing.entries[1].balance+=0.01,/Saldo/],
 ['overstated project',x=>x.history.closing.projects[0].balance+=1,/project net/]
])test('reject '+name,async()=>{const x=sample('APRIL');damage(x);await assert.rejects(audit(x),reason)});
test('SPM-CLS — net position differs from register by outstanding support until repayment',()=>{
 const move={from:'SPMCLS',to:'STAFF',id:spmAllocationId,date:'2026-06-05',value:212,advance:12};
 const repayment={from:'SPMCLS',to:'YG',id:spmAllocationId+':repayment',date:'2026-06-06',value:12,bankId:'2026:3'};
 const {history}=sample('SPMCLS');
 const c=history.closing;
 c.projects[0].balance=0;
 c.transfers=[move];
 for(const expected of [1200,0]){
  const p=projectRegister(history).projects[0];
  assert.ok(cashControl(p).ready);
  const lines=registerAdvances([p],c.transfers,spmAllocationId);
  const saving=accountLedger(lines).find(a=>a.name.endsWith('Saving Umum YG'));
  assert.equal(saving.debit-saving.credit,expected);
  assert.equal(p.fundingPosition.outstanding,expected);
  assert.equal(p.fundingPosition.net,p.opening+p.incoming-p.outgoing+p.internal-p.closeout-expected);
  if(expected){
   c.transfers.push(repayment);
   c.entries.push({index:3,date:repayment.date,description:'Grant',credit:12,debit:0,balance:opening+212,allocations:[{bucket:'SPMCLS',amount:12}]});
   c.projects[0].incoming+=12;
  }
 }
});
test('project CSV blocks repeated IDs even when the repeated receipt is included in totals',()=>{
 const p=projectRegister(sample('PPCF').history).projects[0];
 const r=p.rows[0];
 p.rows.push(r);p.incoming+=r.amount;p.balance+=r.amount;
 assert.deepEqual(cashControl(p).repeated,[r.id]);
 assert.throws(()=>cashCSV(p,'2026-06-30'),/register/);
});
test('internal transfer has two account legs but zero consolidated flow',async()=>{
 const {history,posted}=sample('ARC3');
 const date='2026-06-05',id='2026:3';
 history.rows.push({year:2026,date,id,project:'YG',debit:500,credit:0});
 history.closing.entries.push({index:3,date,description:'Transfer',debit:5,credit:0,balance:opening+195});
 history.closing.bankClosing-=5;
 history.coverage[0].ending-=500;
 posted.push({source:'JV-T',date,posted:true,bankId:id,pkuKey:'T',internalTransfer:true,credit:bank,debit:business,amount:500});
 const local=[{key:'T',source:'JV-T',date,debit:0,credit:5,balance:5}];
 const summary=await bankSummary(env,history,{entries:posted});
 const report=unifiedBank(history,local,posted,summary);
 assert.deepEqual(report.checks,{BTR:0,PKU:0});
 const pair=report.rows.filter(r=>r.pair);
 assert.equal(pair.length,2);
 assert.equal(pair[0].pair,pair[1].id);
 assert.equal(pair[1].pair,pair[0].id);
 assert.equal(pair.reduce((s,r)=>s+r.incoming-r.outgoing,0),0);
 assert.throws(()=>unifiedBank(history,[{...local[0],credit:6,balance:6}],posted.map(e=>e.internalTransfer?{...e,amount:600}:e),summary),/Pasangan/);
});
