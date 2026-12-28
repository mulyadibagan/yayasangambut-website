// The submitted event is the outbox. A return or approval removes it from eligibility.
// Apps Script serializes concurrent attempts and deduplicates by immutable event ID.
export async function notifyPayrollSubmission(env,id=null,fetcher=fetch){
 if(!env.PAYROLL_FINANCE_EMAIL||!env.MEDIA?.head)return;
 try{
  const pending=await env.DB.prepare(`SELECT r.id,r.period,e.id AS event
   FROM yg_payroll_requests r JOIN yg_payroll_events e
   ON e.request_id=r.id AND e.id=r.last_event AND e.version=r.version
   WHERE r.status='submitted' AND r.cancelled_at IS NULL AND e.action='submitted'
   AND lower(e.actor_email)=lower(?) AND lower(json_extract(e.snapshot,'$.submitted_by'))=lower(e.actor_email)
   AND r.submitted_at >= '2026-12-28' AND (? IS NULL OR r.id=?)`).bind(env.PAYROLL_FINANCE_EMAIL,id,id).all();
  for(const row of pending.results){
   const key='payroll-submission-receipts/'+row.event+'.json';
   if(await env.MEDIA.head(key))continue;
   const settings=(await env.DB.prepare("SELECT setting_key,setting_value FROM finance_settings WHERE setting_key IN ('webhook_url','webhook_secret')").all()).results;
   const config=Object.fromEntries(settings.map(s=>[s.setting_key,s.setting_value]));
   const url=new URL(config.webhook_url);
   if(url.protocol!=='https:'||url.hostname!=='script.google.com'||!/^\/(?:a\/macros\/yayasangambut\.org\/s|macros\/s)\/[^/]+\/exec$/.test(url.pathname)||!config.webhook_secret)throw Error('configuration');
   
   const response=await fetcher(url.href,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({action:'sendPayrollSubmission',event:row.event,period:row.period,requestId:row.id,webhookSecret:config.webhook_secret}),
    signal:AbortSignal.timeout(25000)});
   const result=await response.json();
   if(!response.ok||result.submissionSent!==true||result.event!==row.event)throw Error('unconfirmed');
   await env.MEDIA.put(key,JSON.stringify({confirmedAt:new Date().toISOString()}));
  }
 }catch{console.warn('Payroll submission mail unconfirmed, retry on next scheduled check');}
}
