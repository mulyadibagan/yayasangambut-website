import {reportName} from './report-archive.mjs';
const q=(env,sql,...args)=>env.DB.prepare(sql).bind(...args);

export function queuePjumReviewEmail(env,row,event,at,note){
 const report=JSON.parse(row.report);
 const payload={action:'sendPjumReview',notificationKey:'pjum:'+event,requestId:row.id,recipient:row.creator_email,number:report.report_number||row.id,note};
 return q(env,`INSERT INTO yg_pjum_review_emails (id,request_id,payload,next_attempt_at)
 SELECT ?,id,?,? FROM yg_advance_requests WHERE id=? AND last_event=?`,
 event,JSON.stringify(payload),at,row.id,event);
}

export function queueUmApprovalEmail(env,row,event,at){
 const payload={action:'sendUmApproval',notificationKey:'um:'+event,requestId:row.id,amount:row.total};
 return q(env,`INSERT INTO yg_pjum_review_emails (id,request_id,payload,next_attempt_at)
 SELECT ?,id,?,? FROM yg_advance_requests WHERE id=? AND last_event=? AND status='approved'`,
 event,JSON.stringify(payload),at,row.id,event);
}

export function sendPjumReviewEmails(env,requestId=null){
 return sendQueuedEmails(env,'yg_pjum_review_emails',requestId);
}

export function sendExpenseClaimEmails(env,requestId=null){
 return sendQueuedEmails(env,'yg_expense_claim_emails',requestId);
}

async function sendQueuedEmails(env,table,requestId){
 const at=new Date().toISOString();
 const rows=(await q(env,`SELECT * FROM ${table} WHERE sent_at IS NULL AND attempts<5
 AND next_attempt_at<=? AND (lease_until IS NULL OR lease_until<?)`+
 (requestId?' AND request_id=?':'')+' ORDER BY next_attempt_at LIMIT 5',at,at,...(requestId?[requestId]:[])).all()).results;
 if(!rows.length)return;
 const settings=(await q(env,"SELECT setting_key,setting_value FROM finance_settings WHERE setting_key IN ('webhook_url','webhook_secret')").all()).results;
 const config=Object.fromEntries(settings.map(s=>[s.setting_key,s.setting_value]));
 let url;
 try{url=new URL(config.webhook_url);}catch{return;}
 if(url.origin!=='https://script.google.com'||!/^\/(?:a\/macros\/yayasangambut\.org\/s|macros\/s)\/[^/]+\/exec$/.test(url.pathname)||!config.webhook_secret)return;
 for(const row of rows){
  const lease=new Date(Date.now()+90000).toISOString();
  const claim=await q(env,`UPDATE ${table} SET attempts=attempts+1,lease_until=?
   WHERE id=? AND sent_at IS NULL AND attempts=? AND (lease_until IS NULL OR lease_until<?)`,lease,row.id,row.attempts,at).run();
  if(!claim.meta.changes)continue;
  let delivered=false;
  try{
   const payload=JSON.parse(row.payload);
   if(table==='yg_expense_claim_emails'&&payload.decision==='submit'){
    const active=await q(env,"SELECT amount,applicant_name,title,allocation,json_extract(attachments,'$.workbook.revisionId') AS revision FROM yg_expense_claims WHERE id=? AND status='submitted'",row.request_id).first();
    const expected='kpb:'+row.request_id+':submit'+(active?.revision?':'+active.revision:'');
    if(!active||active.amount!==payload.amount||row.id!==expected||payload.notificationKey!==expected||String(payload.requestId)!==String(row.request_id)){
     await q(env,`UPDATE ${table} SET attempts=5,lease_until=NULL,payload=json_set(payload,'$.outcome','obsolete') WHERE id=? AND lease_until=?`,row.id,lease).run();
     continue;
    }
    Object.assign(payload,{applicantName:active.applicant_name,purpose:active.title,allocation:active.allocation});
   }
   if(table==='yg_expense_claim_emails'&&payload.decision==='approve'){
    const active=await q(env,"SELECT id FROM yg_expense_claims WHERE id=? AND status='approved' AND payment_date IS NULL AND payment_reference IS NULL AND amount=? AND approved_by=?",row.request_id,payload.amount,payload.actor).first();
    if(!active||payload.requestId!==row.request_id||payload.notificationKey!==row.id){
     await q(env,`UPDATE ${table} SET attempts=5,lease_until=NULL,payload=json_set(payload,'$.outcome','obsolete') WHERE id=? AND lease_until=?`,row.id,lease).run();
     continue;
    }
   }
   if(payload.reminderFor){
    const active=await q(env,`SELECT id FROM yg_advance_requests WHERE id=? AND status='pjum_submitted'
     AND ?=(SELECT id FROM yg_advance_events WHERE request_id=yg_advance_requests.id AND action='report_submit' ORDER BY version DESC LIMIT 1)`,row.request_id,payload.reminderFor).first();
    if(!active){
     await q(env,`UPDATE yg_pjum_review_emails SET attempts=5,lease_until=NULL,payload=json_set(payload,'$.outcome','obsolete') WHERE id=? AND lease_until=?`,row.id,lease).run();
     continue;
    }
   }
   if(payload.action==='notifyEmailReview'){
    const sql=payload.kind==='PJUM'
     ? "SELECT id FROM yg_advance_requests WHERE id=? AND status='pjum_submitted' AND ?=(SELECT id FROM yg_advance_events WHERE request_id=yg_advance_requests.id AND action='report_submit' ORDER BY version DESC LIMIT 1)"
     : "SELECT id FROM yg_expense_claims WHERE id=? AND status='submitted'";
    const active=await q(env,sql,row.request_id,...(payload.kind==='PJUM'?[row.id]:[])).first();
    if(!active){
     await q(env,`UPDATE ${table} SET attempts=5,lease_until=NULL,payload=json_set(payload,'$.outcome','obsolete') WHERE id=? AND lease_until=?`,row.id,lease).run();
     continue;
    }
   }
   if(payload.action==='notifyUmReview'){
    const active=await q(env,"SELECT id FROM yg_advance_requests WHERE id=? AND status='submitted'",row.request_id).first();
    if(!active){
     await q(env,`UPDATE ${table} SET attempts=5,lease_until=NULL,payload=json_set(payload,'$.outcome','obsolete') WHERE id=? AND lease_until=?`,row.id,lease).run();
     continue;
    }
   }
   const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,webhookSecret:config.webhook_secret}),signal:AbortSignal.timeout(25000)});
   const data=await response.json();
   if(['notifyUmReview','notifyEmailReview'].includes(payload.action)&&payload.channel==='email'&&response.ok&&data.ok===true&&data.notificationKey===payload.notificationKey&&data.skipped===true&&data.sent===false){
    await q(env,`UPDATE ${table} SET attempts=5,lease_until=NULL,payload=json_set(payload,'$.outcome','already_addressed') WHERE id=? AND lease_until=?`,row.id,lease).run();
    continue;
   }
   delivered=response.ok&&data.ok===true&&data.sent===true&&data.notificationKey===payload.notificationKey;
  }catch{/* Retry with the same key without exposing the webhook or its response. */}
  await q(env,`UPDATE ${table} SET sent_at=?,lease_until=NULL,next_attempt_at=? WHERE id=? AND lease_until=?`,
   delivered?new Date().toISOString():null,new Date(Date.now()+300000).toISOString(),row.id,lease).run();
 }
}


export function queuePjumSubmissionEmail(env,row,event,at,sourceEmailId=null){
 const report=JSON.parse(row.report);
 const number=String(report.report_number||row.id).replace(/[\r\n]+/g,' ').trim().slice(0,120)||row.id;
 const payload={...(sourceEmailId?{action:'notifyEmailReview',channel:'email',kind:'PJUM',sourceEmailId}:{action:'sendPjumSubmission'}),notificationKey:'pjum:'+event,requestId:row.id,number,...(report.report_number&&/[0-9]/.test(number)?{filename:reportName(number)}:{}),amount:report.total,advanceAmount:row.total,recipient:'rienaprasiddha@yayasangambut.org'};
 return q(env,`INSERT INTO yg_pjum_review_emails (id,request_id,payload,next_attempt_at)
 SELECT ?,id,?,? FROM yg_advance_requests WHERE id=? AND last_event=? AND status='pjum_submitted'`,
 event,JSON.stringify(payload),at,row.id,event);
}

export function queueUmReview(env,id,event,at){
 // Read the allocated number after submission, in the same transaction.
 return q(env,`INSERT INTO yg_pjum_review_emails(id,request_id,payload,next_attempt_at)
 SELECT ?,id,json_object('action','notifyUmReview','requestId',id,'notificationKey','um-review:'||id,
 'amount',total,'number',coalesce(json_extract(payload,'$.document_number'),json_extract(payload,'$.legacy.number'),'UM-'||substr(created_at,1,4)||'-'||printf('%05d',seq)),
 'channel',CASE WHEN json_extract(payload,'$.legacy') IS NOT NULL OR json_extract(payload,'$.emailIntake') IS NOT NULL THEN 'email' ELSE 'app' END,
 'sourceEmailId',json_extract(payload,'$.emailIntake.sourceEmailId')),?
 FROM yg_advance_requests WHERE id=? AND last_event=? AND status='submitted'
 AND NOT EXISTS (SELECT 1 FROM yg_pjum_review_emails WHERE request_id=? AND json_extract(payload,'$.action')='notifyUmReview')`,
 event,at,id,event,id);
}

export function reviewMessageId(raw){
 const value=String(raw??'').trim().toLowerCase();
 if(!value)return '';
 const match=/^(?:https:\/\/mail\.google\.com\/mail\/[^#]*#[^\s]*\/)?([a-f0-9]{12,32})$/.exec(value);
 return match?.[1]||null;
}
