import test from 'node:test';
import assert from 'node:assert/strict';
import {savingAudit} from '../src/saving-audit.mjs';
import {installLiveSaving} from '../scripts/live-saving.mjs';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';

function sample(){
 const transfers=['ARC3','YG','SPMCLS'].map((from,i)=>({from,id:from+':test',to:'STAFF',value:10+i,items:[{name:'a',amount:10+i}]}));
 const closing={asOf:'2026-12-20',bankClosing:100.19,entries:[{index:1}],transactionCount:1,
  transfers,liveTransfers:structuredClone(transfers),projects:[{balance:25}],projectCash:25,staffCash:35,ygCash:40.19};
 const report={sourceAsOf:closing.asOf,bankBalance:100.19,bookBalance:100.19,generalSaving:35.19,salaryReserve:40,
  staff:[{id:'a',opening:5,allocation:35,paid:0,usage:0,position:40}]};
 const source={rows:transfers.map(t=>({savingId:t.id+':a',staff:'a',year:2026,claimAmount:t.value}))};
 const journal={count:1,remaining:0,closing:10019,bookBalance:10019,difference:0};
 return {closing,report,source,journal};
}
const audit=({closing,report,source,journal})=>savingAudit(closing,report,source,x=>x,journal,[{matched:true}],0);
test('three posted transfers are checked once without changing bank or payroll',()=>{
 const data=sample(),before=structuredClone(data);
 for(let i=0;i<2;i++){
  const result=audit(data);
  assert.deepEqual(result.problems,[]);
  assert.equal(result.gap,0);
  assert.equal(result.transfers.reduce((s,t)=>s+t.value,0),33);
 }
 assert.deepEqual(data,before);
});
test('missing or repeated rows and genuine differences remain visible',()=>{
 for(const change of [d=>d.source.rows.pop(),d=>d.source.rows.push(d.source.rows[0]),
  d=>d.closing.liveTransfers.push(d.closing.liveTransfers[0]),d=>d.closing.transfers.pop(),
  d=>d.source.rows[0].claimAmount++,d=>d.journal.bookBalance++,d=>d.report.staff[0].paid++,
  d=>d.report.generalSaving-=0.01,d=>d.closing.projects[0].balance++]){
  const data=sample();change(data);assert.ok(audit(data).problems.length);
 }
 const data=sample();data.report.sourceAsOf='2026-12-19';assert.equal(audit(data),null);
});
test('live audit replaces only archived checks and preserves evidence',async()=>{
 const root=await mkdtemp(tmpdir()+'/yg-audit-');
 try{
  await mkdir(root+'/app');
  const w=root+'/app/reconciliation-workspace.tsx';
  await writeFile(w,'import PendingStaffAllocation from "./a"; function W(){ const linked=linkedSystemPosition(salaryRows); const cash=availableCash(linked,audit.projects);return <main className="recon-workspace" data-tab={tab}><section><h2>Hasil pemeriksaan</h2><div className="recon-checks"><div>old</div></div>{gap&&<p className="recon-live-warning">warning</p>}<p>evidence</p></section></main>}');
  await writeFile(root+'/app/fund-balance-details.tsx','import PendingStaffAllocation from "./a";function D(){return <><section><div><h2>Saving gaji tercatat</h2></div><table>Total saldo positif staf</table></section><section><div><h2>Saving umum YG tersedia</h2></div><table>Saldo jurnal sebelum talangan proyek</table></section></>}');
  await installLiveSaving(root);
  const result=await readFile(w,'utf8');
  assert.ok(result.includes('<SavingChecks /><p>evidence</p>'));
  assert.ok(!result.includes('recon-live-warning'));
 }finally{await rm(root,{recursive:true,force:true});}
});
