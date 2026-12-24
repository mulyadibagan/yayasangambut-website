import test from 'node:test';
import assert from 'node:assert/strict';
import {dayunFunds} from '../src/fund-advance.mjs';
import {availableCash} from '../scripts/finance-available-cash.mjs';
import {liveSalaryPosition} from '../finance-ui/donation-salary-data.js';
const tx=(id,date,n,funding='activities')=>({project:'APRIL Dayun',id,date,credit:100*Math.max(n,0),debit:100*Math.max(-n,0),funding});
const rows=[tx('1','2026-11-18',30000000),tx('2','2026-11-19',15000000),tx('3','2026-11-19',30000000),
 tx('4','2026-11-25',-27200000),tx('5','2026-11-25',-46350000),tx('6','2026-12-03',195216000,'services'),
 tx('7','2026-12-09',-162680000,'services'),tx('8','2026-12-20',24971300),tx('2026:159:2','2026-12-21',-27334000)];
test('one non-bank entry for the shortfall, reconciled to payroll and both banks',()=>{
 const f=dayunFunds({rows});
 assert.equal(f.advance,91270000);assert.equal(f.activities,-91270000);assert.equal(f.services,3253600000);
 assert.equal(f.entries.length,1);assert.equal(f.entries[0].amount,91270000);
 assert.ok(!f.entries[0].bankId);assert.equal(f.entries[0].date,'2026-12-21');
 const projects=[{balance:31623300,fundAdvance:f.advance/100},{balance:-27500000},{balance:0,bookedAdvance:1196000}];
 const report={sourceAsOf:'2026-12-21',staff:[],salaryReserve:392872000,generalSaving:336492373.19,bankBalance:716287673.19};
 const linked=liveSalaryPosition({},report,2026,{...report,projects,asOf:report.sourceAsOf,bankClosing:report.bankBalance});
 const cash=availableCash(linked,linked.salaryProjects);
 assert.equal(cash.totalCash,733487673.19);assert.equal(cash.generalAvailable,308079673.19);
 assert.equal(cash.projectAdvance,29608700);assert.equal(cash.projectAvailable,32536000);
 assert.equal(Math.round((cash.generalAvailable-300000000)*100),807967319);
 assert.deepEqual(dayunFunds({rows:rows.concat(rows)}).entries,f.entries);
});
test('same fund receipt repays the advance once, unrelated income cannot repay it',()=>{
 const next=[...rows,tx('10','2026-12-22',4000000,'services'),tx('11','2026-12-23',400000)];
 const partial=dayunFunds({rows:next});assert.equal(partial.advance,51270000);
 const paid=dayunFunds({rows:[...next,tx('12','2026-12-24',800000)].reverse()});
 assert.equal(paid.advance,0);assert.equal(paid.activities,28730000);
 assert.deepEqual(paid.entries.map(e=>e.amount),[91270000,40000000,51270000]);
 assert.equal(paid.entries[1].credit,paid.entries[0].debit);
});
test('negative net project exposure does not stack with subfund exposure',()=>{
 const v=availableCash({generalSaving:100,salaryReserve:0},[{balance:-30,fundAdvance:50}]);
 assert.equal(v.generalAvailable,50);assert.equal(v.projectAvailable,20);assert.equal(v.totalCash,70);
});
