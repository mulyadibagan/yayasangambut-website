import assert from 'node:assert/strict';
import {refundReview} from '../src/finance-journal.mjs';
const id='2026:0',date='2026-03-10',b={id,date,project:'ARC3',credit:200,debit:0,reference:'99101'},a={...b,id:'2026:1',date:'2026-02-10',credit:0,debit:1000,reference:'123456'};
const r={id:'um',number:'01',paid:true,amount:1000,paymentReference:a.reference,paymentDate:a.date,approved:800,refund:200,reports:[{id:'p',approved:true,approvalDate:'2026-03-01',amount:800,url:'https://example.org'}],settlements:[{kind:'refund',reportId:'p',amount:200,date,reference:'99101'}]};
const get=(requests=[r],rows=[a,b],old=[])=>refundReview([{id:'ARC3',requests}],rows,old,id)?.plan||[];
const plan=get();assert.equal(plan.length,3);assert.equal(get([r],[a,b],plan).length,0);assert.equal(get([r],[a,b],plan.slice(0,2)).length,1);
for(const data of [[[r,r]],[[r],[a,b,b]],[[r],[a,b,{...b,id:'2026:2'}]],[[r],[a,{...b,reference:'other'}]],[[r],[b]],[[{...r,paid:false}]],[[{...r,refund:123}]],[[{...r,reports:[{...r.reports[0],approved:false}]}]],[[r],[a,b],[{date,amount:200,debit:'1102 · Bank'}]]])assert.equal(get(...data).length,0);

const byDate=value=>get([{...r,settlements:[{...r.settlements[0],date:value}]}]);
assert.deepEqual(byDate('2026-03-09T17:00:00.000Z'),plan);
assert.deepEqual(byDate('2026-03-10T23:59:59+07:00'),plan);
assert.deepEqual(byDate('2026-03-09T16:59:59Z'),[]);
assert.deepEqual(byDate('2026-03-10T17:00:00Z'),[]);
assert.deepEqual(byDate(null),[]);
assert.deepEqual(byDate('invalid'),[]);

