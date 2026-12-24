import test from 'node:test';
import assert from 'node:assert/strict';
import {bankImportRoute} from '../src/finance-bank-import.mjs';
import {payrollSource,readPayrollBase} from '../src/payroll-data.mjs';

const user={email:'mulyadi@yayasangambut.org',role:'admin',id:'mulyadi'};
const origin='https://finance.yayasangambut.org';
test('Dashboard starts a single private read alongside the register, never for other views',async()=>{
 const calls=[];
 const env={APP_ORIGIN:origin,FINANCE:{fetch:async()=>{calls.push('base');return new Response(null,{status:503})}},
  DB:{prepare:()=>({bind:()=>({all:async()=>{calls.push('register');return {results:[]}}})})}};
 for(const suffix of ['', '?view=register']){
  await assert.rejects(bankImportRoute(new Request(origin+'/finance/bank/api'+suffix),env,user),/Register aktif/);
  assert.deepEqual(calls.splice(0),suffix?['register']:['base','register']);
 }
});

test('Dashboard uses its own fresh closing once and matches the standalone payroll path',async()=>{
 let closing,reads=0,bases=0;
 const env={APP_ORIGIN:origin,FINANCE:{fetch:async()=>{
  bases++;
  return Response.json({policy:{},entries:[],rows:[],bank:{account:'test',closing:30},asOf:'2026-12-01'});
 }},DB:{prepare:sql=>({bind:()=>({
  first:async()=>{if(!sql.includes('json_extract'))return null;reads++;return {closing:JSON.stringify(closing)}},
  all:async()=>({results:[]})
 })})}};
 for(const bankClosing of [100,200]){
  closing={entries:[{index:1}],bankClosing,ygCash:10,asOf:'2026-12-20'};
  const before=reads;
  const data=await payrollSource(env,user,'2026-12',{base:readPayrollBase(env,user),closing});
  assert.equal(reads,before);
  assert.equal(data.bank.closing,bankClosing);
  assert.deepEqual(data,await payrollSource(env,user,'2026-12'));
 }
 assert.equal(bases,4);
 assert.equal(reads,2);
});
