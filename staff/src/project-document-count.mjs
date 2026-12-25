// Count a movement once regardless of the number of files. Never expose links in the summary.
export function projectDocumentSummary({rows,fundHistory,...totals}){
 const ids=new Set(),linked=new Set();
 for(const row of rows){
  if(!row.id)throw Error('Missing movement reference');
  ids.add(row.id);
  if(row.links?.some(link=>typeof link.url==='string'&&link.url.trim()))linked.add(row.id);
 }
 return {...totals,movements:ids.size,linked:linked.size};
}

export function isDayunNotice(copy,um,target,project){
 const workflow='0438be4b-74b2-4aa8-8a65-1b36a6772840';
 const reminder='1a2abdd95d957312';
 return copy.id==='MAIL-1A255B0DAEA0414F'&&!copy.archiveCopyOf&&
  (copy.sourceEmailId===reminder||copy.documentUrl==='https://mail.google.com/mail/u/0/#all/'+reminder)&&
  um?.workflowPaid===true&&um.workflowId===workflow&&um.documentNumber==='03/YG-APRDYN/12/2026'&&
  project(um.project)==='APRIL'&&target.workflowId===workflow&&target.documentNumber===um.documentNumber&&
  target.submissionVerified===true&&target.actualAmount===162680000&&um.amount===target.actualAmount&&copy.amount===um.amount;
}
