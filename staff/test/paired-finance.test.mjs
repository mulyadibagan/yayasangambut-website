import test from 'node:test';
import assert from 'node:assert/strict';
import {pairedFinanceView} from '../finance-ui/paired-finance.js';
const row={id:'u',number:'01/2026',title:'Monitoring',submitter:'Mulyadi',date:'5 Nov 2026',amount:10000,paid:true,reported:8000,underReview:8000,approved:0,refund:2000,unaccounted:0,outstanding:8000,reports:[{number:'PJUM-1',submitted:true}]};
const data={projects:[{id:'ARC3',requests:[row,{...row,id:'old',date:'2025-11-05',reported:10000,approved:10000,underReview:0,outstanding:0},{...row,id:'draft',paid:false},{...row,id:'zero',amount:0}]}]};
test('paired rekap filters the same UM rows and totals by year, project, report and owner',()=>{
 const view=pairedFinanceView(data,{year:'2026',search:'PJUM-1'});assert.equal(view.rows.length,1);assert.equal(view.totals.amount,10000);assert.equal(view.totals.reported,8000);assert.equal(view.totals.approved,0);assert.equal(view.totals.refund,2000);assert.equal(view.totals.unaccounted,0);assert.deepEqual(view.years,['2026','2025']);
 assert.equal(pairedFinanceView(data,{project:'PPCF'}).rows.length,0);assert.equal(pairedFinanceView(data,{status:'review'}).rows.length,1);assert.equal(pairedFinanceView(data,{status:'complete'}).rows.length,1);assert.equal(pairedFinanceView(data,{search:'riena'}).rows.length,0);
});
test('draft reports remain unreported until submitted and revised reports stay in process',()=>{
 const pending={projects:[{id:'ARC3',requests:[{...row,reports:[],reported:0},{...row,id:'draft-report',reports:[{status:'Draf'}]}]}]};assert.equal(pairedFinanceView(pending,{status:'missing'}).rows.length,2);const revised={projects:[{id:'ARC3',requests:[{...row,reports:[{status:'Perlu Revisi'}]}]}]};assert.equal(pairedFinanceView(revised,{status:'review'}).rows.length,1);assert.equal(pairedFinanceView(revised,{status:'missing'}).rows.length,0);
});

test('only approved and settled archives are complete; unresolved archives remain in review',()=>{
 const rows=[{...row,id:'archive',approved:8000,outstanding:0,underReview:0,reports:[{submitted:true,approved:true,workflowStatus:null}]},{...row,id:'pending',reports:[{submitted:true,approved:false,workflowStatus:null}]},{...row,id:'revision',reports:[{status:'Perlu Revisi',workflowStatus:null}]},{...row,id:'laptop',reports:[{submitted:true,workflowStatus:'pjum_submitted'}]},{...row,id:'checked',reports:[{submitted:true,workflowStatus:'pjum_checked'}]}];
 const data={projects:[{id:'YG',requests:rows}]};
 assert.deepEqual(pairedFinanceView(data,{status:'review'}).rows.slice(0,2).map(r=>r.reportingStatus),['Dalam pemeriksaan','Perlu revisi']);
 assert.deepEqual(pairedFinanceView(data,{status:'complete'}).rows.map(r=>r.id),['archive']);
 assert.deepEqual(pairedFinanceView(data,{status:'review'}).rows.map(r=>r.id),['pending','revision','laptop','checked']);
});


test('checked PJUM is awaiting approval without posting or double-counting',()=>{
 const checked={...row,id:'checked',reports:[{submitted:true,approved:false,workflowStatus:'pjum_checked'}]};
 const mixed={...row,id:'mixed',reports:[...checked.reports,{submitted:true,workflowStatus:'pjum_submitted'}]};
 const data={projects:[{id:'APRIL',requests:[checked,mixed]}]};
 const view=status=>pairedFinanceView(data,{status});
 assert.deepEqual(view('approval').rows.map(r=>r.reportingStatus),['Menunggu Persetujuan']);
 assert.deepEqual(view('processing').rows.map(r=>r.id),['mixed']);
 assert.equal(view('approval').totals.approved,0);
 assert.equal(view('approval').totals.underReview,8000);
 assert.equal(view('complete').rows.length,0);
 assert.equal(view('approval').totals.amount+view('processing').totals.amount,view('review').totals.amount);
});
