import test from 'node:test';
import assert from 'node:assert/strict';
import {aprilCashAccess, financeDashboardAccess} from '../src/finance-access.mjs';
import {advanceAccess, advanceFinance, advancesRoute} from '../src/advances.mjs';
import {aprilCashView, aprilProjectCashRoute} from '../src/april-project-cash.mjs';

const zamharir={email:'zamharier@yayasangambut.org'};
const rafi={email:'rafimerbamas@yayasangambut.org'};
const other={email:'other@yayasangambut.org',role:'admin'};
const request=new Request('https://staff.yayasangambut.org/finance/projects/april/cash');

test('only the selected team and Finance can read the APRIL cash page', async()=>{
 for(const user of [zamharir,rafi]){
  assert.equal(aprilCashAccess(user),true);
  assert.equal(financeDashboardAccess(user),false);
 }
 for(const user of [other,{...rafi,disabled:true},null]){
  await assert.rejects(aprilProjectCashRoute(request,{},user),{status:403});
 }
 await assert.rejects(aprilProjectCashRoute(new Request(request,{method:'POST'}),{},rafi),{status:405});
});

test('APRIL team members enter their UM and PJUM workspace with the project cash link', async()=>{
 const page=new Request('https://staff.yayasangambut.org/finance/advances');
 for(const user of [zamharir,rafi]){
  assert.equal(advanceAccess(user),true);
  assert.equal(advanceFinance(user),false);
  const response=await advancesRoute(page,{},user);
  const html=await response.text();
  assert.match(html,/<a href="\/finance\/projects\/april\/cash">Proyek APRIL Dayun<\/a>/);
  assert.match(html,/id="dashboard" hidden/);
  assert.match(html,/id="payroll" hidden/);
 }
 await assert.rejects(advancesRoute(page,{},other),{status:403});
 await assert.rejects(advancesRoute(page,{},{...rafi,disabled:true}),{status:403});
});

test('the dedicated view projects APRIL bank amounts without documents, bank balance or other projects',()=>{
 const view=aprilCashView({rows:[
  {project:'APRIL Dayun',date:'2026-12-03',funding:'services',credit:10000,debit:0,description:'private summary',balance:20000,evidence:[{url:'private'}]},
  {project:'APRIL Group',date:'2026-12-10',funding:'activities',credit:0,debit:3000},
  {project:'Other',date:'2026-12-03',credit:20000,debit:0}
 ]});
 assert.deepEqual(view.rows,[
  {date:'2026-12-10',funding:'activities',credit:0,debit:3000},
  {date:'2026-12-03',funding:'services',credit:10000,debit:0}
 ]);
 assert.equal(view.groups.services.incoming,10000);
 assert.equal(view.groups.activities.outgoing,3000);
});
