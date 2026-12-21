// Presentation only. Never insert synthetic reports into the ledger or approval workflow.
export function attachEmailEvidence(projects,settings){
 const byId=new Map(),used=new Map();
 for(const {setting_key,setting_value} of settings){
  const id=setting_key.slice('um_report_evidence:'.length);
  let e;
  try{e=JSON.parse(setting_value);}catch{continue;}
  if(!e||!id||!e.file||!/^[0-9a-f]{12,24}$/i.test(e.message)||
    ![e.archived,e.covered,e.actual].every(v=>Number.isSafeInteger(v)&&v>=0)||
    !e.covered||!e.actual||e.archived&&e.covered>e.archived)continue;
  const key=e.message+'|'+e.file;
  if(used.has(key)){byId.delete(used.get(key));continue;}
  used.set(key,id);
  byId.set(id,e);
 }
 for(const project of projects)for(const r of project.requests){
  const e=byId.get(r.id);
  if(!e||!r.paid||r.amount!==100*e.archived||r.reports.some(p=>p.submitted||p.approved))continue;
  r.emailEvidence={covered:e.covered,actual:e.actual,message:e.message,remaining:Math.max(0,e.archived-e.covered)};
 }
}
