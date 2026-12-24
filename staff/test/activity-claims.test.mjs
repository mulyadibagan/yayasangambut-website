import test from 'node:test';
import assert from 'node:assert/strict';
import {claimActivity} from '../src/activity-claims.mjs';
import {activityCSV,portfolioCSV} from '../finance-ui/cash-control.js';
const asOf='2026-12-21',amount=2733400000;
const p={key:'APRIL',matched:true,opening:3000000000,balance:266600000,incoming:0,outgoing:amount,rows:[{id:'2026:159',amount:-amount,date:asOf}]};
const c={id:3,claim_number:2,amount:27334000,payment_date:asOf,payment_reference:'2612211642964005036',allocation:'APRIL Dayun'};
const e={posted:true,project:p.key,source:'JV-699042-APRIL',bankId:'2026:159',amount,date:asOf,debit:'5201 · Beban kegiatan program',url:'/finance/advances/claims/3#rincian'};
const a={start:'2026-11-01',end:'2026-12-31',status:'reviewed',document:'https://drive.google.com/example',items:[{code:'A',amount:12000000},{code:'B',amount:15334000}]};
const totals={review:0,reported:0,pending:0,reserved:0};
const s={...totals,budget:4000000000,key:'APRIL',balance:p.balance,asOf,warnings:[],rows:['A','B'].map(code=>({...totals,budget:2000000000,code,name:code}))};
test('synthetic Dayun split uses only project portion once and leaves cash untouched',()=>{
 const before=structuredClone({p,c,e,a,s});
 const d=claimActivity(s,p,[c],[e,{...e,project:'YG',source:'other'}],a);
 assert.equal(d.kpb,amount);assert.equal(d.rows[0].kpb,1200000000);
 assert.match(activityCSV(p,asOf,d),/"12666000,00";"27334000,00";"27334000,00"/);
 assert.deepEqual({p,c,e,a,s},before);
});
test('block missing journal, duplicate claim, overlapping PJUM, historical, mismatches',()=>{
 for(const d of [claimActivity(s,p,[c],[],a),claimActivity(s,p,[c,c],[e],a),claimActivity(s,p,[c],[e,e],a),
 claimActivity({...s,historical:true},p,[c],[e],a),claimActivity(s,p,[c],[e],{...a,items:a.items.slice(1)}),
 claimActivity({...s,rows:s.rows.map(r=>({...r,reported:1}))},p,[c],[e],a)]){
  assert.equal(d.kpb,0);assert.ok(d.unmappedClaims);assert.throws(()=>activityCSV(p,asOf,d));
 }
});
test('explicit code on another project with a distinct journal link',()=>{
 const q={...p,key:'ARC3'};
 const d=claimActivity({...s,key:q.key},q,[{...c,allocation:'ARC3 · B'}],[{...e,project:q.key,source:'ARC-JV'}]);
 assert.equal(d.rows[1].kpb,amount);
 assert.equal(portfolioCSV([p,q],asOf).split('\r\n').length,3);
 assert.throws(()=>portfolioCSV([p,p],asOf));
 assert.throws(()=>portfolioCSV([{...q,matched:false}],asOf));
});
test('Pekanbaru requires matching claim ID, payment reference and posted bank source',()=>{
 const pk={...e,claimId:c.id,url:null,bankId:null,pkuKey:'bank-row',reference:'888',source:'PKU-JV'};
 const q={...p,rows:[{...p.rows[0],id:pk.source}]};
 const claim={...c,payment_reference:'PKU:888',allocation:'APRIL · A'};
 assert.equal(claimActivity(s,q,[claim],[pk]).kpb,amount);
 for(const patch of [{reference:'999'},{posted:false},{internalTransfer:true},{claimId:5}]){
  assert.equal(claimActivity(s,q,[claim],[{...pk,...patch}]).kpb,0);
 }
});
