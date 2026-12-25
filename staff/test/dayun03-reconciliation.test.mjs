import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reviewReports} from '../src/finance-pjum-review.mjs';

test('Dayun 03 ties only one noncash realization to cheque 00699041',()=>{
 const id='0438be4b-74b2-4aa8-8a65-1b36a6772840';
 const amount=16268000000,number='03/YG-APRDYN/12/2026',url='/finance/advances?id='+id;
 const report={id:'PJUM-WORKFLOW-'+id,amount,number,url,date:'2026-12-22',approved:true,workflowStatus:'closed'};
 const request={id:'um',title:'Pembayaran Jasa Tim APRIL Dayun',status:'closed',paymentReference:'00699041',number,url,paid:true,amount,approved:amount,refund:0,reports:[report]};
 const payment={project:'APRIL',requestId:'um',date:'2026-12-09',source:'JV-2026-UM-151',bankId:'2026:151',amount,debit:'117 · Uang muka kegiatan',credit:'1102 · Bank',posted:true};
 const documents=new Map([[payment,new Set(['proof'])]]);
 const run=(extra=[])=>reviewReports({register:{projects:[{id:'APRIL',requests:[request]}]},entries:[payment,...extra],documents})[0];
 const {line}=run();
 assert.equal(line?.amount,amount);
 assert.equal(line.bankId,undefined);
 assert.equal(line.credit,payment.debit);
 assert.equal(line.debit,'522 · Beban jasa profesional');
 assert.deepEqual(line.relatedMovements,['2026:151']);
 for(const extra of [line,{...line,debit:'5201 · Beban kegiatan program'},{...payment},{relatedMovements:['2026:151']},{project:'APRIL',amount,credit:payment.debit}])assert.equal(run([extra]).line,undefined);
 for(const [row,field,value] of [[report,'workflowStatus','pjum_checked'],[request,'paymentReference','699042'],[payment,'amount',1],[payment,'date','2026-12-08'],[request,'refund',1]]){
  const original=row[field];row[field]=value;assert.equal(run().line,undefined);row[field]=original;
 }
 documents.clear();assert.equal(run().line,undefined);
});