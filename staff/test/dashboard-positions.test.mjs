import test from 'node:test';
import assert from 'node:assert/strict';
import {parse} from '@babel/parser';
import {readFileSync} from 'node:fs';
import {financeRead} from '../finance-ui/finance-reads.js';
import {positionsPanel,sharedReads} from '../scripts/finance-dashboard-positions.mjs';
import {activeProjectsFirst,isProjectClosed,projectKey} from '../finance-ui/project-order.js';

test('Position summary replaces the dashboard list once and keeps its document links',()=>{
 const fixture=`'use client';export function Panel(){return <details><summary>Posisi dana per proyek</summary><section><header><h2>Posisi dana dan kelengkapan</h2></header><div>Dana diterima Dokumen</div>{rows.map(p=><a href={p.href}>{p.name}</a>)}</section></details>}`;
 const result=positionsPanel(fixture);
 assert.equal(positionsPanel(result),result);
 assert.ok(result.includes('</summary><ProjectPositions><section>'));
 assert.ok(result.includes('href={p.href}'));
 for(const code of [result,...['project-positions','april-cashflow','project-cash'].map(name=>sharedReads(readFileSync(new URL('../finance-ui/'+name+'.tsx',import.meta.url),'utf8')))]){
  parse(code,{sourceType:'module',plugins:['typescript','jsx']});
 }
});
test('One active APRIL ahead of settled projects, with reopening and advances respected',()=>{
 const rows=[{key:'PPCF',balance:0},{key:'ARC3',balance:0,closeout:5},{key:'APRIL',balance:0},{key:'PENABULU',balance:-1}];
 assert.deepEqual(activeProjectsFirst(rows,'2026-12-25').map(p=>p.key),['PENABULU','APRIL','PPCF','ARC3']);
 assert.deepEqual(activeProjectsFirst([...rows].reverse(),'2026-12-25').map(p=>p.key),['PENABULU','APRIL','PPCF','ARC3']);
 assert.equal(projectKey('__APRIL'),'APRIL');
 for(const extra of [{balance:1},{status:'active'},{fundingPosition:{outstanding:5}}])assert.equal(isProjectClosed({...rows[0],...extra}),false);
});
test('Only concurrent payroll GETs share a request; aborts, failures and new reads stay independent',async t=>{
 const url='/finance/payroll/api/report',options={cache:'no-store'};
 let count=0;
 t.mock.method(globalThis,'fetch',async()=>Response.json({revision:++count},{status:count===2?503:200}));
 const ctrl=new AbortController();
 const cancelled=financeRead(url,{...options,signal:ctrl.signal});
 const a=financeRead(url,options),b=financeRead(url,options);ctrl.abort();
 await assert.rejects(cancelled,{name:'AbortError'});
 assert.deepEqual(await (await a).json(),{revision:1});
 assert.deepEqual(await (await b).json(),{revision:1});
 assert.equal((await financeRead(url,options)).status,503);
 assert.deepEqual(await (await financeRead(url,options)).json(),{revision:3});
 const write="fetch('/finance/payroll/api/report',{method:'POST',cache:'no-store'})";
 assert.equal(sharedReads(write),write);
 assert.match(sharedReads("fetch('/finance/payroll/api/report',{cache:'no-store'})"),/ygFinanceRead\(/);
});

test('Position summary limits the payload only after overlay, with no evidence lookup',()=>{
 const source=readFileSync(new URL('../src/finance-bank-import.mjs',import.meta.url),'utf8');
 const start=source.indexOf("if(view==='project-cash')");
 const route=source.slice(start,source.indexOf("if(view==='salary-reserve')",start));
 assert.ok(route.indexOf('if(!financeDashboardAccess')>=0);
 assert.ok(route.indexOf('if(!financeDashboardAccess')<route.indexOf("get('summary')"));
 assert.ok(route.includes('await postedRegister(env,history,await pkuEntries(env))'));
 const helper=source.slice(source.indexOf('async function postedRegister'),source.indexOf('export async function bankImportRoute'));
 assert.ok(helper.includes('overlayProjects(projectRegister(history,evidence),entries)'));
 assert.ok(helper.includes('dayunFunds(await aprilPostedCash(env,history,rows,entries))'));
 assert.ok(!helper.includes('projectEvidenceIndex'));
 assert.ok(!route.slice(0,route.indexOf('return response')).includes('projectEvidenceIndex'));
 assert.ok(route.includes('({rows,fundHistory,...totals})=>totals'));
});
