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
 const {projects}=projectRegister(history);
 const paid=(claims.results??[]).filter(claim=>!claim.payment_date||claim.payment_date.startsWith(history.closing.asOf.slice(0,4)));
 const matches=claimBankLinks(history.rows,paid,(row,claim)=>
  financeProject(row.project)===financeProject(String(claim.allocation??'').split('·')[0].trim()));
 const {asOf,bankClosing}=history.closing;
 return {asOf,registerBalance:Math.round(bankClosing*100),bookBalance:journal.bookBalance,difference:journal.difference,
  openBankRows:journal.remaining,unlinkedJournalCount:journal.unlinkedJournalCount,
  projectIssues:projects.filter(p=>!p.matched).map(p=>p.key),
  advanceIssues:docs.warnings.length+docs.allocationIssues.length,
  unmatchedPaidClaims:[...matches.values()].filter(match=>!match.row).length};
}
