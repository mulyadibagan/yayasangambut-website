import test from 'node:test';
import assert from 'node:assert/strict';
import {stripTypeScriptTypes} from 'node:module';
import {integrateAdditionalSalaryRows} from '../scripts/finance-salary-list.mjs';
const fixture=`import { useMemo } from "react";
const STAFF_POLICY={Alpha:{active:true,monthlySalary:10,label:'Active'},Beta:{active:true,monthlySalary:20,label:'Active'}};
const staffLabel=name=>name;
const policyFor=staff=>STAFF_POLICY[staff]||{active:false,monthlySalary:null,label:'Unknown'};
function panel(savingData,year){
  const view = useMemo(() => {
    const rows=savingData.rows;
    const names = [...new Set(rows.map((row) => row.staff))];
    const totals=names.map(staff=>{const policy = policyFor(staff);return {staff,...policy};});
    const currentMonthlyPayroll = totals.reduce((sum, row) => sum + (row.active ? row.monthlySalary ?? 0 : 0), 0);
    const projectedMonthlyPayroll = totals.reduce((sum, row) => sum + (row.monthlySalary ?? 0), 0);
    return {totals,monthlyPayroll:currentMonthlyPayroll,targetNeed:projectedMonthlyPayroll*13};
  }, [savingData, year]);
  return view;
}
const markup=\`    <PendingStaffAllocation /><span>Kebutuhan 5 orang / bulan</span><small>Seluruh staf sudah aktif</small>\`;
`;
test('effective live staff contribute once to monthly payroll and 13-month reserve',()=>{
 const source=integrateAdditionalSalaryRows(fixture);
 assert.equal(integrateAdditionalSalaryRows(source),source);
 const executable=stripTypeScriptTypes(source).replace('import { useEffect, useMemo, useState } from "react";','const useMemo=f=>f(),useEffect=()=>{},useState=()=>[live,()=>{}];');
 const calculate=new Function('live','year',executable+';return panel({rows:[{staff:"Alpha"},{staff:"Alpha"},{staff:"Beta"}]},year);');
 const base=[{name:'Alpha',active:true,monthlySalary:10},{name:'Beta',active:true,monthlySalary:20}];
 const pending=[{name:'Gamma',active:false,monthlySalary:6,effectiveMonth:'2026-11'},{name:'Delta',active:false,monthlySalary:3,effectiveMonth:'2026-11'}];
 const year=Number(new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Jakarta'}).slice(0,4));
 const before=calculate([...base,...pending],year);assert.equal(before.monthlyPayroll,30);assert.equal(before.targetNeed,390);
 const after=calculate([...base,...pending.map(s=>({...s,active:true}))],year);assert.equal(after.totals.length,4);assert.equal(after.monthlyPayroll,39);assert.equal(after.targetNeed,507);
 const historical=calculate([...base,...pending.map(s=>({...s,active:true}))],year-1);assert.equal(historical.totals.length,2);assert.equal(historical.targetNeed,390);
 assert.throws(()=>integrateAdditionalSalaryRows('unrelated'),/anchor changed/);
});

test('generated finance panel includes THR in the payroll coverage calculation', async ()=>{
 const {parse}=await import('@babel/parser');
 const {liveDonationSalary}=await import('../scripts/finance-donation-salary.mjs');
 const input=fixture.replace('return {totals,', 'return {\n      generalSaving: 100, totals,')
  .replace('    <PendingStaffAllocation />','    <PendingStaffAllocation /><section aria-label="Simulasi kebutuhan gaji 13 bulan"></section>');
 const output=integrateAdditionalSalaryRows(input);
 parse(liveDonationSalary(output),{sourceType:'module',plugins:['typescript','jsx']});
 assert.match(output,/import \{ estimateStaffThr, thrPaymentDate \}/);
 assert.match(output,/available-thrReserve-Number\(otherReserve\)/);
 assert.match(output,/payrollEffectiveMonth:effectiveSalaryStaff/);
});

test('both projections use available cash exactly once without a floor',async()=>{
 const {protectSalary,guardBalances}=await import('../scripts/finance-donation-salary.mjs');
 const {transformSync}=await import('esbuild');
 const input=fixture.replace('return {totals,','return {\n      generalSaving: 100, totals,')
  .replace('    <PendingStaffAllocation />','    <PendingStaffAllocation /><section aria-label="Simulasi kebutuhan gaji 13 bulan"></section>');
 const output=integrateAdditionalSalaryRows(input);
 const amount=output.match(/<PayrollCoverage funds=\{([^}]+)\}/)[1];
 const helper=output.match(/function payrollFunds\([^]*?\n\}/)[0];
 const compute=new Function('view',transformSync(helper,{loader:'ts'}).code+'\nreturn '+amount);
 for(const [generalSaving,expected] of [[308992373.19,701864373.19],[300000000,692872000],[250000000,642872000]]){
  assert.equal(Math.round(compute({generalSaving,coverageReserve:392872000})*100),Math.round(expected*100));
  const projected=protectSalary('({generalSavingAfterPlan: availableCash().generalAvailable - targetGap,})');
  const plan=new Function('availableCash','targetGap','return '+projected)(()=>({generalAvailable:generalSaving}),166128000);
  assert.equal(Math.round(plan.generalSavingAfterPlan*100),Math.round((expected-559000000)*100));
 }
 const source=guardBalances('function Panel(){const liveBank=useLiveBank();useEffect(()=>{},[]);return <div>data</div>}', 'liveBank','!liveBank');
 assert.ok(source.indexOf('useEffect')<source.indexOf('if(!liveBank)'));
 transformSync(source,{loader:'tsx'});
});
