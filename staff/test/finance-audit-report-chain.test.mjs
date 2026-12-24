import test from 'node:test';
import assert from 'node:assert/strict';
import {parseHTML} from 'linkedom';
import {accountLedger,cheque699042Plan} from '../src/finance-journal.mjs';
import {projectRegister} from '../src/project-register.mjs';
import {activitySummary} from '../src/project-activity.mjs';
import {claimActivity} from '../src/activity-claims.mjs';
import {availableCash} from '../scripts/finance-available-cash.mjs';
import {reportView,renderReport,activityCSV,portfolioCSV,cashCSV} from '../finance-ui/cash-control.js';

const date='2026-12-21',id='2026:159',description='Cash Withdrawal 699042';
function setup(){
 const allocations=[['APRIL',27334000],['PENABULU',45300000],['YG',10913200]]
  .map(([bucket,n])=>({bucket,amount:-n}));
 const rows=allocations.map(({bucket,amount},i)=>({date,id:id+':'+i,project:bucket,
  credit:0,debit:-amount*100,description,funding:'activities'}));
 const posted=cheque699042Plan(rows,[],id).map(e=>({...e,posted:true}));
 const projects=allocations.map(({bucket,amount})=>({key:bucket,incoming:0,outgoing:-amount,opening:0,balance:amount}));
 const register=projectRegister({rows,closing:{asOf:date,projects,
  entries:[{index:159,date,credit:0,debit:83547200,allocations,description}]}});
 const p=register.projects.find(x=>x.key==='APRIL');
 const summary={...activitySummary({project:p,activities:[{code:'A',budget:30000000,name:'Field'}],
  requests:[],records:[],workflows:[],claimIds:new Set(),queue:{review:{items:[]},director:{items:[]},ready:{items:[]}}}),asOf:date};
 const claim={id:3,claim_number:2,amount:27334000,payment_date:date,payment_reference:'2612211642964005036',allocation:'APRIL Dayun'};
 const evidence={start:'2026-11-01',end:'2026-12-31',document:'example',status:'reviewed',items:[{code:'A',amount:27334000}]};
 return {rows,register,p,summary,posted,claim,evidence};
}
function printed(view){
 const {document}=parseHTML('<html><head></head><body></body></html>');
 renderReport(document,view);
 return [...document.querySelectorAll('tbody tr')].map(tr=>[...tr.querySelectorAll('td')].map(td=>td.textContent));
}
test('combined cheque — project register, ledger and dashboard reconcile before and after printing',()=>{
 const x=setup(),before=structuredClone(x);
 const {posted,register,p,summary,claim,evidence}=x;
 const bank=accountLedger(posted).find(a=>a.name==='1102 · Bank');
 assert.equal(bank.credit,8354720000);
 const general=posted.find(e=>e.project==='YG').amount;
 const dashboard=()=>availableCash({generalSaving:100000000-general/100,salaryReserve:0},
  register.projects.map(q=>({balance:q.balance/100,fundAdvance:(q.funds?.advance??0)/100})));
 assert.equal(dashboard().totalCash,100000000-bank.credit/100);
 assert.equal(dashboard().projectAdvance,72634000);
 for(let i=0;i<2;i++){
  const d=claimActivity(summary,p,[claim],posted,evidence);
  assert.equal(d.kpb,p.outgoing);
  const activity=printed(reportView('activity',p,date,d));
  assert.deepEqual(activity.at(-1).slice(-3),['2.666.000,00','27.334.000,00','27.334.000,00']);
  assert.match(activityCSV(p,date,d),/"2666000,00";"27334000,00";"27334000,00"/);
  const cash=printed(reportView('cash',p,date));
  assert.equal(cash.length,1);
  assert.equal(cash[0].at(-1),'27.334.000,00');
  assert.equal(cashCSV(p,date).split(id).length,2);
  const portfolio=printed(reportView('portfolio',register.projects,date));
  assert.deepEqual(portfolio.map(row=>row[4]).sort(),['27.334.000,00','45.300.000,00']);
  assert.equal(portfolioCSV(register.projects,date).split('\r\n').length,3);
  assert.equal(dashboard().totalCash,16452800);
  assert.deepEqual(x,before);
 }
});
test('combined cheque — competing claims block both activity outputs without suppressing the valid cash statement',()=>{
 const {posted,p,summary,claim,evidence}=setup();
 const e=posted.find(x=>x.project==='APRIL');
 const duplicate={...e,url:null,source:'OTHER',claimId:99};
 const claims=[claim,{...claim,id:99,claim_number:99,allocation:'APRIL · A'}];
 for(const order of [claims,[...claims].reverse()]){
  const d=claimActivity(summary,p,order,[...posted,duplicate],evidence);
  assert.equal(d.unmappedClaims,2);
  assert.equal(d.kpb,0);
  assert.throws(()=>reportView('activity',p,date,d),/KPB/);
  assert.throws(()=>activityCSV(p,date,d),/KPB/);
  assert.equal(printed(reportView('cash',p,date)).length,1);
 }
});
