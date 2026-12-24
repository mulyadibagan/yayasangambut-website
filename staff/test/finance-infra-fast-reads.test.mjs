import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.mjs';
import {payrollSource} from '../src/payroll-data.mjs';
import {advanceAccess} from '../src/advances.mjs';
import {payrollAccess} from '../src/payroll.mjs';
import {financeDashboardAccess,aprilCashAccess} from '../src/finance-access.mjs';

const origin='https://staff.yayasangambut.org';
const account=(name,role='staff')=>({id:name,email:name+'@yayasangambut.org',role});
const config={APP_ORIGIN:origin,GOOGLE_WORKSPACE_DOMAIN:'yayasangambut.org',
 GOOGLE_CLIENT_ID:'test',GOOGLE_CLIENT_SECRET:'test',PAYROLL_FINANCE_EMAIL:'rienaprasiddha@yayasangambut.org'};

test('Finance authorization matrix and direct links for project-only staff',async()=>{
 for(const [user,full,project] of [[account('mulyadi','admin'),true,true],[account('rienaprasiddha'),true,true],
    [account('zamharier','editor'),false,true],[account('rafimerbamas'),false,true],[account('ordinary'),false,false]]){
  assert.equal(financeDashboardAccess(user),full);
  assert.equal(payrollAccess(user,config),full);
  assert.equal(aprilCashAccess(user),project);
  assert.equal(advanceAccess(user),project);
  if(full)continue;
  const env={...config,DB:{prepare:sql=>({bind:()=>({first:async()=>sql.includes('JOIN users')?user:null})})}};
  for(const path of ['/finance/journal','/finance/bank/api','/finance/payroll','/finance/invoices','/finance/donations','/finance/signature']){
   const response=await worker.fetch(new Request(origin+path,{headers:{Cookie:'__Host-yg-session=test'}}),env);
   assert.equal(response.status,403,path);
  }
 }
});

test('validated payroll reads start together, exactly once, and never persist',async()=>{
 const active=[];
 let requests=0;
 const read=sql=>new Promise(resolve=>active.push({sql,resolve}));
 const env={...config,FINANCE:{fetch:async()=>{requests++;return Response.json({policy:{},rows:[],entries:[],bank:{account:'test',closing:300},asOf:'2026-12-21'})}},
  DB:{prepare:sql=>({bind:()=>({first:()=>read(sql),all:()=>read(sql)})})}};
 for(let n=1;n<=2;n++){
  const data=payrollSource(env,account('mulyadi','admin'),'2026-12');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(active.length,3);
  assert.equal(new Set(active.map(x=>x.sql)).size,3);
  for(const x of active.splice(0).reverse()){
   assert.match(x.sql,/^SELECT /);
   x.resolve(x.sql.includes('yg_payroll_staff_terms')?{results:[]}:null);
  }
  assert.equal((await data).bank.closing,300);
  assert.equal(requests,n);
 }
});
