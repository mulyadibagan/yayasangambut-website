import {documentSignature} from './document-signature.mjs';

// Reuse the verified private director image only after the matching recorded action.
export async function advanceSignatures(env,request){
 const events=request.events||[],latest=action=>events.filter(e=>e.action===action).at(-1);
 const valid=e=>e&&e.actor_email?.toLowerCase()==='mulyadi@yayasangambut.org'&&
 !['draft','returned','cancelled'].includes(request.status)&&
 !events.some(x=>x.action==='return'&&x.version>e.version);
 async function image(e){return valid(e)?documentSignature(env,{status:'approved',reviewed_at:e.created_at,reviewer_email:e.actor_email.toLowerCase()}):null;}
 const submitted=latest('submit'),approved=latest('approve');
 const owner=request.creator_email?.toLowerCase(),check=latest('check');
 const current=!!submitted&&submitted.actor_email?.toLowerCase()===owner&&!['draft','returned','cancelled'].includes(request.status)&&
  !events.some(x=>['return','cancel'].includes(x.action)&&x.version>submitted.version);
 if(current&&env.FINANCE_DRIVE_FOLDER_ID&&!request.legacy_id&&!request.payload?.emailIntake){
  const {staffImage}=await import('./excel-signatures.mjs');
  const reviewer=check?.actor_email?.toLowerCase();
  const checked=check?.version>submitted.version&&reviewer==='rienaprasiddha@yayasangambut.org'&&request.status!=='submitted';
  return {applicant:await staffImage(env,owner,submitted.created_at),
   reviewer:checked?await staffImage(env,reviewer,check.created_at):null,
   approver:checked&&approved?.version>check.version&&valid(approved)?await staffImage(env,approved.actor_email.toLowerCase(),approved.created_at):null};
 }
 return {applicant:request.creator_email?.toLowerCase()==='mulyadi@yayasangambut.org'?await image(submitted):null,approver:await image(approved)};
}
