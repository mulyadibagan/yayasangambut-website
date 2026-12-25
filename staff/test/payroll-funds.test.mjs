import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';

const source=readFileSync(new URL('../scripts/finance-salary-list.mjs',import.meta.url),'utf8');
test('Projection adds available general cash once without a minimum',()=>{
 const code=source.match(/function payrollFunds\([^]*?\n\}/)[0];
 const funds=Function(stripTypeScriptTypes(code)+'\nreturn payrollFunds;')();
 assert.ok(source.includes('funds={payrollFunds(view.generalSaving,view.coverageReserve)}'));
 assert.doesNotMatch(source,/300000000|Kas umum minimum|Rp300 juta/);
 for(const general of [0,100000000,300000000,308079673.19]){
   assert.equal(funds(general,50000000),general+50000000);
 }
 assert.equal(funds(-100,500),500);
 assert.ok(Number.isNaN(funds(100,undefined)));
 assert.ok(Number.isNaN(funds(undefined,100)));
});
