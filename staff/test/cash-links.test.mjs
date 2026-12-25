import test from 'node:test';
import assert from 'node:assert/strict';
import {activitySummary} from '../src/project-activity.mjs';
test('Split PJUM shares link to one UM and never duplicate reported amounts',()=>{
 const q={items:[]};
 const report={id:'R',amount:30000,submitted:true,approved:false};
 const out=activitySummary({project:{key:'TEST',balance:0},activities:[{code:'A',budget:100},{code:'B',budget:200}],requests:[{id:'U',paid:true,reports:[report,report]}],records:[{id:'R',workflowId:'1',documentNumber:'PJUM-1'}],workflows:[{id:'1',legacy_id:'U',report:JSON.stringify({items:[{activity_code:'A',subtotal:100},{activity_code:'B',subtotal:200}]})}],queue:{review:q,director:q,ready:q},claimIds:new Set()});
 assert.equal(out.reported,30000);
 assert.equal(out.review,30000);
 assert.deepEqual(out.rows.map(x=>x.proofs.map(r=>r.amount)),[[10000],[20000]]);
 assert.equal(out.rows[0].proofs[0].url,'/finance/advances?view=um&id=1');
});