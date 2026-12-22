import test from 'node:test';
import assert from 'node:assert/strict';
import {activitySummary} from '../src/project-activity.mjs';
import {disbursement} from '../src/disbursement.mjs';

const item={id:'w',number:'07/YG_X/12/2026',kind:'UM',status:'submitted',amount:70,from:'2026-12-01'};
function sample(bank=[],more=[]){
 const report={id:'r',amount:6000,submitted:true,approved:false};
 return {project:{key:'P',balance:5000},activities:[{code:'A',budget:100},{code:'II',budget:50}],
 config:{reports:{r:{um:'u',parts:{A:50,II:10}}},pending:{mail:{defaultCode:'II',descriptions:['Honor']}}},
 requests:[{id:'u',paid:true,reports:[report,report,{...report,id:'draft',submitted:false}]}],
 records:[],workflows:[{id:'w',legacy_id:'mail',payload:{project_id:'P',items:[{activity_code:'A',subtotal:30},{description:'Honor',subtotal:40}]}}],
 queue:disbursement([item,{...item,number:'07/YG_X/12/26'},...more],bank,'2026-12-20'),claimIds:new Set()};
}
test('one report and one pending workflow across aliases',()=>{
 const s=activitySummary(sample());
 assert.deepEqual([s.reported,s.review,s.pending,s.budget,s.extra,s.documents.length],[6000,6000,7000,15000,2000,1]);
 assert.deepEqual(s.rows.map(r=>[r.reported,r.pending]),[[5000,3000],[1000,4000]]);
 assert.deepEqual(s.warnings,[]);
});
test('bank or paid workflow clears forecast only',()=>{
 for(const v of [sample([{id:'b',date:'2026-12-11',description:item.number,debit:7000,credit:0}]),sample([],[{...item,status:'paid'}])]){
 const s=activitySummary(v);
 assert.deepEqual([s.pending,s.reported,s.extra],[0,6000,0]);
 }
});
test('inconsistent split remains visible once',()=>{
 const v=sample();v.config.reports.r.parts.A=45;
 const s=activitySummary(v);
 assert.equal(s.rows.find(r=>r.code==='?').reported,6000);
 assert.equal(s.reported,6000);assert.equal(s.budget,null);
});
test('claims affect cash only and prior debt is carried once',()=>{
 const v=sample([],[{...item,kind:'KPB',number:'1',id:'k',amount:10},{...item,kind:'KPB',number:'2',id:'other'}]);
 v.claimIds.add('k');v.project.fundingPosition={outstanding:200};
 const s=activitySummary(v);
 assert.deepEqual([s.claims,s.extra,s.after,s.pending],[1000,3000,3200,7000]);
});
test('already disbursed parent and unrelated projects excluded',()=>{
 const v=sample();v.requests.push({id:'mail',paid:true,reports:[]});
 assert.equal(activitySummary(v).pending,0);
 v.requests.pop();v.workflows[0].payload.project_id='other';
 assert.equal(activitySummary(v).pending,0);
});

import {isProjectReply} from '../src/project-activity.mjs';
test('zero-value replies are correspondence, never suppress an active workflow',()=>{
 const r={id:'MAIL-A',title:'Re: budget',project:'Penabulu Green Transition',amount:0,type:'UM'};
 assert.equal(isProjectReply(r),true);
 assert.equal(isProjectReply({...r,type:'PJUM'}),true);
 for(const change of [{amount:1},{workflowId:'w'},{title:'Budget'},{actualAmount:40},{project:'Elsewhere'}])
  assert.equal(isProjectReply({...r,...change}),false);
});
test('alias and split reports use only one ceiling and one amount',()=>{
 const v=sample();
 v.config.aliases={OLD:'A'};v.config.reports.r.parts={OLD:60};
 const s=activitySummary(v);assert.equal(s.rows.length,2);assert.equal(s.rows[0].reported,6000);
 v.config.links={r:['u','A']};
 v.records=[{type:'PJUM',id:'r',amount:60,status:'Disetujui',parentUmId:'u'}];
 assert.equal(activitySummary(v).reported,6000);v.requests=[];
 assert.equal(activitySummary(v).reported,6000);
 v.records[0].archiveCopyOf='x';assert.equal(activitySummary(v).reported,0);
});
test('historical totals and live reports never stack',()=>{
 const v=sample();v.config.historical={A:80};
 assert.equal(activitySummary(v).reported,6000);
 v.requests=[];assert.equal(activitySummary(v).reported,8000);
 delete v.config.historical;v.config.noReport=true;assert.equal(activitySummary(v).unavailable,true);
});

test('split cheque reserves once without another cash deduction and clears on reporting',()=>{
 const v=sample();v.queue=disbursement([],[],'2026-12-20');
 v.project.balance=-2000;const paid={...item,project:'P',paid:true};v.splitPaid=[paid,paid];
 const s=activitySummary(v);
 assert.deepEqual([s.pending,s.reserved,s.extra,s.after,s.projected],[0,7000,0,2000,-2000]);
 v.requests.push({id:'mail',paid:true,reports:[{id:'new',submitted:true,amount:7000}]});
 assert.equal(activitySummary(v).reserved,0);
});

test('SPM25 reconciles the old donor comparison only for a matching report',()=>{
 const input=sample();
 const id='PJUM-2025-015B';
 input.project.key='SPM25';
 input.config.note='Laporan donor mencakup publikasi, audit dan gaji. Agroforestry Rp41.400.000 pada laporan donor, Rp41.310.000 pada PJUM. Selisih Rp90.000 belum direkonsiliasi.';
 const report={id,submitted:true,approved:true,amount:4140000000};
 input.requests[0].reports=[report,report];
 input.records=[{id,type:'PJUM',code:'A',amount:41400000,status:'Disetujui'}];
 const a=activitySummary(input);
 assert.equal(a.reported,4140000000);
 assert.match(a.warnings.join(' '),/Laporan donor mencakup.*donasi lembaga/);
 assert.doesNotMatch(a.warnings.join(' '),/41.310.000/);
 report.amount=4131000000;
 assert.ok(activitySummary(input).warnings.includes(input.config.note));
 input.config.links={[id]:['u','A']};
 const b=activitySummary(input);
 assert.equal(b.reported,4140000000);
 assert.match(b.warnings.join(' '),/donasi lembaga/);
 input.records[0].amount=41310000;
 assert.ok(activitySummary(input).warnings.includes(input.config.note));
});
