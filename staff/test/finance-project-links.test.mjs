import test from 'node:test';
import assert from 'node:assert/strict';
import {ledgerProjectCode,portfolioCSV,reportView} from '../finance-ui/cash-control.js';
test('Kolibri uses the canonical journal and advance ID without changing the cash register key',()=>{
 assert.equal(ledgerProjectCode('CORE25'),'AK_CORE_2025');
 for(const key of ['AK_CORE_2025','CORE26','SPMCLS','APRIL','PENABULU','ARC3','PPCF','BPDPKS','MAEARTH','SPM25','RESTO'])assert.equal(ledgerProjectCode(key),key);
});
test('SPM net exposure is separate, Dayun advance already reflected and not deducted twice',()=>{
 const date='2026-12-21';
 const p={key:'SPMCLS',opening:0,incoming:0,outgoing:0,balance:0,matched:true,rows:[],fundingPosition:{net:-119600000,outstanding:119600000}};
 const a={key:'APRIL',opening:3162330000,balance:3162330000,incoming:0,outgoing:0,matched:true,rows:[],funds:{advance:91270000}};
 const report=reportView('portfolio',[p,a],date);
 assert.equal(report.rows[0].at(-1),'-1196000,00');
 assert.equal(report.rows[1].at(-1),'31623300,00');
 assert.match(portfolioCSV([p,a],date),/-1196000,00/);
 assert.throws(()=>portfolioCSV([{...p,fundingPosition:{...p.fundingPosition,net:0}}],date));
});
