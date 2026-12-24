import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parse} from '@babel/parser';
import {staffBreakdown} from '../scripts/finance-donation-salary.mjs';

const check = code => parse(code,{sourceType:'module',plugins:['typescript','jsx']});
test('One savings disclosure preserves table, discrepancy alert and receipt',()=>{
 const panel=staffBreakdown('function Panel(){const salaryBankSnapshot=useBank();if(!salaryBankSnapshot)return null;return (<section/>);}');
 check(panel);
 for(const marker of ['className="yg-staff-ledger"','<section/>','Kuitansi aktif','Periksa selisih','liveDonationReport.staff.map(']){
  assert.equal(panel.split(marker).length,2,marker);
 }
 assert.match(panel,/open=\{liveDonationReport.staff.some/);
});
test('Salary coverage renders twelve segments based on existing funded count',()=>{
 const script=readFileSync(new URL('../scripts/finance-salary-list.mjs',import.meta.url),'utf8');
 const tick=String.fromCharCode(96);
 const code=script.split('const payrollCoverageSource = '+tick)[1].split(tick)[0];
 check(code);
 assert.ok(code.includes('length:12')&&code.includes('data-funded={i<count}'));
});
