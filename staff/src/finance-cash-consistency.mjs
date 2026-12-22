import {pkuEntries,overlayProjects} from './pku-ledger.mjs';
import {bankSummary} from './finance-journal.mjs';
import {financeProject,readIntegratedFinance} from './finance-integration.mjs';
import {claimBankLinks} from './finance-claim-bank-link.mjs';
import {projectRegister} from './project-register.mjs';

export async function financeCashConsistency(env,history){
 const [journal,docs,claims]=await Promise.all([
  bankSummary(env,history),
  readIntegratedFinance(env,undefined,{register:history,reconcileAdvances:false}),
  env.DB.prepare(`SELECT claim_number,amount,allocation,payment_date,payment_reference
   FROM yg_expense_claims WHERE status='paid'`).all()
 ]);
 const pk=await pkuEntries(env);
 const {projects}=overlayProjects(projectRegister(history),pk);
 const paid=(claims.results??[]).filter(claim=>!claim.payment_date||claim.payment_date.startsWith(history.closing.asOf.slice(0,4)));
 const supplemental=pk.filter(e=>e.claimId).map(e=>({id:e.source,pkuKey:e.pkuKey,project:e.project,date:e.date,debit:e.amount,credit:0,reference:'PKU:'+e.reference}));
 const matches=claimBankLinks([...history.rows,...supplemental],paid,(row,claim)=>
  financeProject(row.project)===financeProject(String(claim.allocation??'').split('·')[0].trim()));
 const {asOf,bankClosing}=history.closing;
 const documentIssues=docs.warnings.filter(w=>!/^\d{4}$/.test(w.id));
 const historicalIssues=docs.warnings.filter(w=>/^\d{4}$/.test(w.id));
 const records=new Map(docs.records.map(record=>[record.id,record]));
 const advanceDetails=documentIssues.map(({id,reason})=>{
  const record=records.get(id);
  return {id,reason,number:record?.documentNumber||record?.pjumNumber||id,title:record?.title||null,
   url:record?.workflowId?'/finance/advances?id='+encodeURIComponent(record.workflowId):null};
 });
 return {asOf,registerBalance:Math.round(bankClosing*100),bookBalance:journal.bookBalance,difference:journal.difference,
  openBankRows:journal.remaining,unlinkedJournalCount:journal.unlinkedJournalCount,
  projectIssues:projects.filter(p=>!p.matched).map(p=>p.key),
  advanceIssues:documentIssues.length+docs.allocationIssues.length,advanceDetails,historicalIssues,
  allocationIssueCount:docs.allocationIssues.length,
  unmatchedPaidClaims:[...matches.values()].filter(match=>!match.row).length};
}
