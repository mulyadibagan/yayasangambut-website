import {scanBatch,completeReading} from './pjum-evidence.mjs';
import {fail} from './core.mjs';

const sql=(env,s,...args)=>env.DB.prepare(s).bind(...args);
const editable=r=>r&&['pjum_draft','pjum_returned'].includes(r.status);
const key=p=>p.file_id+':'+p.page;
const initialized=new WeakSet();
async function install(env){
 if(initialized.has(env.DB))return;
 await env.DB.prepare(`CREATE TABLE IF NOT EXISTS yg_receipt_jobs(
 request_id TEXT PRIMARY KEY, plan TEXT NOT NULL, token TEXT, lease INTEGER NOT NULL,
 started INTEGER NOT NULL, failures INTEGER NOT NULL DEFAULT 0)`).run();
 initialized.add(env.DB);
}
function planFor(row){
 const items=JSON.parse(row.report||'{}')?.items||[];
 return [...new Map(items.filter(i=>i.file_id&&Number.isInteger(i.page)&&i.page>0&&i.page<=100)
  .map(i=>[key(i),{file_id:i.file_id,page:i.page}])).values()];
}
async function state(env,row){
 const job=await sql(env,'SELECT * FROM yg_receipt_jobs WHERE request_id=?',row.id).first();
 if(!job||!editable(row))return null;
 const pages=JSON.parse(job.plan);
 const refresh=pages[0]?.refreshLegacy===true;
 if(JSON.stringify(pages.map(({file_id,page})=>({file_id,page})))!==JSON.stringify(planFor(row)))return null;
 const saved=await sql(env,'SELECT file_id,page,result,created_at FROM yg_advance_ocr WHERE request_id=?',row.id).all();
 const previous=new Map(saved.results.map(p=>[key(p),p]));
 const pending=[],failed=[];
 let reused=0;
 for(const p of pages){
  const old=previous.get(key(p)),result=old&&JSON.parse(old.result);
  // A user-requested pass reads each original once, including previously complete pages.
  if(p.skip&&old){reused++;continue;}
  const independent=(refresh||p.reread)&&(!old||Date.parse(old.created_at)<job.started);
  if(!independent&&completeReading(result)){if(Date.parse(old.created_at)<job.started)reused++;continue}
  if(old&&Date.parse(old.created_at)>=job.started){failed.push(p.page);continue}
  pending.push({...p,previous:result,independent});
 }
 const total=pages.length,done=total-pending.length;
 return {job,pending,progress:{total,done,failed,processed:Math.max(0,done-reused),started:job.started,stopped:job.failures>=3&&job.lease<=Date.now()}};
}
export async function receiptJob(env,row,user,body,ctx){
 if(row.creator!==user.id||!editable(row))fail(403,'Hanya pemilik draf PJUM dapat memulai pembacaan.');
 await install(env);
 let s=await state(env,row);
 if(body.start&&(!s||s.progress.stopped||!s.pending.length&&body.retry)){
  if(row.version!==body.version)fail(409,'Draf berubah. Muat ulang sebelum memulai.');
  const pages=planFor(row);
  if(Array.isArray(body.retry)){
   const keys=new Set(body.retry);
   if(!keys.size||body.retry.length>100||[...keys].some(k=>!pages.some(p=>key(p)===k)))fail(400,'Pilih halaman bukti yang tersimpan.');
   for(const p of pages)if(keys.has(key(p)))p.reread=true;else p.skip=true;
  }
  if(body.retry===true&&pages.length)pages[0].refreshLegacy=true;
  if(!pages.length)fail(400,'Tautkan halaman bukti terlebih dahulu.');
  await sql(env,`INSERT INTO yg_receipt_jobs(request_id,plan,lease,started) VALUES(?,?,0,?)
   ON CONFLICT(request_id) DO UPDATE SET plan=excluded.plan,lease=0,started=excluded.started,failures=0,token=NULL
   WHERE plan<>excluded.plan OR lease<=?`,row.id,JSON.stringify(pages),Date.now(),Date.now()).run();
  s=await state(env,row);
 }
 if(!s)return {inactive:true};
 if(s.pending.length&&!s.progress.stopped&&s.job.lease<=Date.now()&&ctx)ctx.waitUntil(runReceiptJob(env,row.id));
 return s.progress;
}
async function release(env,id,token,bad){
 await sql(env,'UPDATE yg_receipt_jobs SET token=NULL,lease=?,failures='+ (bad?'failures':'0')+' WHERE request_id=? AND token=?',bad?Date.now()+10000:0,id,token).run();
}
export async function runReceiptJob(env,id){
 const token=crypto.randomUUID(),start=Date.now();
 const claim=await sql(env,'UPDATE yg_receipt_jobs SET token=?,lease=?,failures=failures+1 WHERE request_id=? AND lease<=? AND failures<3',token,start+90000,id,start).run();
 if(!claim.meta.changes)return;
 try{
  for(let round=0;round<8&&Date.now()-start<18000;round++){
   const row=await sql(env,'SELECT * FROM yg_advance_requests WHERE id=?',id).first();
   const s=row&&await state(env,row);
   if(!s||!s.pending.length){
    await sql(env,'DELETE FROM yg_receipt_jobs WHERE request_id=? AND token=?',id,token).run();
    return;
   }
   if(s.job.token!==token)return;
   const batch=s.pending.slice(0,3);
   const files=await sql(env,"SELECT * FROM yg_advance_files WHERE request_id=? AND purpose='pjum'",id).all();
   for(const p of batch){
    p.file=files.results.find(f=>f.id===p.file_id);
    if(!p.file||!['image/jpeg','image/png','application/pdf'].includes(p.file.mime)||p.file.pages&&p.page>p.file.pages)throw Error('Invalid evidence');
   }
   const batchStart=Date.now();
   const results=await scanBatch(env,batch);
   for(const p of results)if(!p.result.error)p.result.slipReviewVersion=2;
   const seconds=((Date.now()-batchStart)/1000).toFixed(1);
   const retries=results.filter(p=>p.result.retried).length;
   const complete=results.filter(p=>completeReading(p.result)).length;
   const note='Pembacaan otomatis '+complete+' dari '+results.length+' halaman lengkap dalam '+seconds+' detik. Sebanyak '+retries+' halaman dicoba ulang.';
   const at=new Date().toISOString(),event=crypto.randomUUID();
   const out=await env.DB.batch([
    sql(env,`UPDATE yg_advance_requests SET version=version+1,last_event=?,updated_at=?
     WHERE id=? AND version=? AND status IN ('pjum_draft','pjum_returned')
     AND EXISTS(SELECT 1 FROM yg_receipt_jobs WHERE request_id=? AND token=?)`,event,at,id,row.version,id,token),
    ...results.map(p=>sql(env,`INSERT INTO yg_advance_ocr(request_id,file_id,page,result,created_at)
     SELECT id,?,?,?,? FROM yg_advance_requests WHERE id=? AND last_event=?
     ON CONFLICT(request_id,file_id,page) DO UPDATE SET result=excluded.result,created_at=excluded.created_at`,
     p.file_id,p.page,JSON.stringify(p.result),at,id,event)),
    sql(env,`INSERT INTO yg_advance_events(id,request_id,actor_email,action,version,snapshot,created_at)
     SELECT ?,id,creator_email,'receipt_read',version,?,updated_at FROM yg_advance_requests WHERE id=? AND last_event=?`,
     event,JSON.stringify({background:true,note,pages:results}),id,event)
   ]);
   if(!out[0].meta.changes)break;
   await sql(env,'UPDATE yg_receipt_jobs SET failures=0 WHERE request_id=? AND token=?',id,token).run();
  }
  await release(env,id,token,false);
 }catch{await release(env,id,token,true)}
}
export async function resumeReceiptJobs(env){
 await install(env);
 await sql(env,'DELETE FROM yg_receipt_jobs WHERE failures>=3 AND started<?',Date.now()-86400000).run();
 const jobs=await sql(env,'SELECT request_id FROM yg_receipt_jobs WHERE failures<3 AND lease<=? ORDER BY started LIMIT 2',Date.now()).all();
 for(const j of jobs.results)await runReceiptJob(env,j.request_id);
}
