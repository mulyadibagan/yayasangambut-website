import test from 'node:test';
import assert from 'node:assert/strict';
import {integrateFinance} from '../src/finance-integration.mjs';

function sample(pages=20,status='pjum_draft',mail='1a2a2ec14c801724'){
 const number='03/YG-APRDYN/12/2026';
 const row={id:'0438be4b-74b2-4aa8-8a65-1b36a6772840',seq:1000,created_at:'2026-12-01',paid_date:'2026-12-09',status,total:162680000,actual:162680000,
 payload:{project_id:'APRIL',activity:'Jasa tim',document_number:number},report:{report_number:number,report_date:'2026-12-22',
 items:Array.from({length:pages},(_,i)=>({date:i<15?'2026-12-09':'2026-12-22',file_id:'file',page:i+1,receipt_no:String(i+1),subtotal:8134000}))}};
 const copy={id:'MAIL-1A2A2EC14C801724',type:'PJUM',sourceEmailId:mail,status:'Draf'};
 return integrateFinance([copy],[row],null);
}
test('Dayun scan is an archive copy only for the complete matching workflow',()=>{
 const a=sample();
 assert.ok(a.records.find(x=>x.id.startsWith('MAIL-')).archiveCopyOf);
 assert.equal(a.projects[0].requests[0].reports.length,1);
 assert.equal(a.projects[0].requests[0].approved,0);
 assert.equal(a.projects[0].requests[0].draft,16268000000);
 assert.equal(a.projects[0].requests[0].outstanding,16268000000);
 for(const b of [sample(19),sample(20,'cancelled'),sample(20,'pjum_draft','other')])
  assert.ok(!b.records.find(x=>x.id.startsWith('MAIL-')).archiveCopyOf);
});
