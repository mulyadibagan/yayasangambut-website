import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';

const source=readFileSync(new URL('../scripts/finance-salary-list.mjs',import.meta.url),'utf8');
test('Projection adds available general cash once before optional minimum',()=>{
 const code=source.match(/function payrollFunds\([^]*?\n\}/)[0];
 const funds=Function(stripTypeScriptTypes(code)+'\nreturn payrollFunds;')();
 assert.ok(source.includes('funds={payrollFunds(view.generalSaving,view.coverageReserve)}'));
 assert.match(source,/Math.min\(minimum,Math.max\(0,general\)\)/);
 for(const general of [0,100000000,300000000,308079673.19]){
   assert.equal(funds(general,50000000),general+50000000);
 }
 assert.equal(funds(-100,500),500);
 assert.ok(Number.isNaN(funds(100,undefined)));
 assert.ok(Number.isNaN(funds(undefined,100)));
});

test('Simulasi staf, kontrak, kas dan THR tahunan',()=>{
 const code=source.split('type PlanRow=')[1].split('function PayrollCoverage')[0].replaceAll('\\\\','\\');
 const project=Function(stripTypeScriptTypes('type PlanRow='+code)+'\nreturn projectTeam;')();
 const rows=[14,5.5,6.5,4.5,3.5,6,3].map((v,i)=>({
   name:i===6?'Raja Alpian':'staff'+i,amount:v*1e6,from:'',holiday:'2027-03-10',
   to:i===2?'2027-02':i===6?'2027-10':''
 }));
 const run=(floor=0,extend=false)=>project(rows,'2026-12',703951673-34958333-floor,extend,'01');
 const plan=run();
 assert.equal(plan.months[2].salary,43000000);
 assert.equal(plan.months[3].people,8);
 assert.equal(plan.months[3].salary,42500000);
 assert.equal(plan.months[11].salary,39500000);
 assert.equal(plan.months[13].bonus,39500000);
 assert.equal(plan.months[plan.count-1].period,'2028-02');
 assert.equal(plan.remaining,2493340);
 assert.equal(run(300000000).remaining,27493340);
 assert.equal(run(300000000).count,8);
 assert.equal(run(0,true).months[11].salary,41500000);
 for(const name of ['Khamidi','Rasid Jul Siregar'])rows.push({name,amount:3000000,from:'2027-03',to:'',holiday:'2027-03'});
 assert.deepEqual(run(),plan);
});
