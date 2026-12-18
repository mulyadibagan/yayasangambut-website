import {sheetReport} from './finance-sheet.mjs';

const minor=value=>Math.round(value*100);
const donor=/\bGEC\b|global environment cent(?:re|er)|\bgrant\b|\bhibah\b/i;
const exclude=/\b(?:p?jum|um|pum|refund|reversal|koreksi|donasi|pengembalian|setoran kembali|bunga|transfer internal)\b|uang muka/i;

// One row per bank identity. Only the ARC3 share enters the cash flow.
export function aramcoRegister(closing,postings=[],invoices=[]){
 const project=closing.projects.find(p=>p.key==='ARC3');
 if(!project)throw Error('ARC3 register missing');
 const journals=new Map(postings.map(j=>[j.id,j]));
 const seen=new Set(),rows=[];
 for(const e of sheetReport(closing).rows){
  const amount=e.parts.reduce((sum,a)=>a.key==='ARC3'?sum+a.amount:sum,0);
  if(!amount)continue;
  const id=e.date.slice(0,4)+':'+e.index;
  if(seen.has(id))throw Error('Duplicate ARC3 bank identity');
  seen.add(id);
  const j=journals.get(id);
  const note=[e.description,j?.stage].join(' ');
  const invoice=invoices.filter(i=>note.toUpperCase().includes(i.number.toUpperCase()));
  const isReturn=/pengembalian|sisa|kelebihan|setor(an)? kembali/i.test(note)&&/\b(?:um|pjum|pum)\b|uang muka/i.test(note);
  const grant=amount>0&&!isReturn&&!exclude.test(e.description)&&(donor.test(note)||invoice.length===1);
  rows.push({id,date:e.date,description:e.description,amount,grant,isReturn,
   final:grant&&/\bfinal\b|pelunasan akhir/i.test(note),
   invoice:grant&&invoice.length===1&&amount===e.credit?invoice[0]:null});
 }
 const incoming=minor(project.incoming),outgoing=minor(project.outgoing);
 const opening=minor(project.opening??0),balance=minor(project.balance);
 if(![incoming,outgoing,opening,balance].every(Number.isSafeInteger))throw Error('Invalid ARC3 totals');
 return {asOf:closing.asOf,opening,incoming,outgoing,balance,rows,
  internal:balance-opening-incoming+outgoing,closeout:minor(project.closeoutToYG||0)};
}

export async function readAramco(db,closing){
 const [journal,issued]=await Promise.all([
  db.prepare("SELECT substr(setting_key,length('journal_bank_posting:')+1) AS id,json_extract(setting_value,'$.stage') AS stage FROM finance_settings WHERE setting_key GLOB 'journal_bank_posting:*'").all(),
  db.prepare("SELECT id,number,total,data FROM yg_invoices WHERE status='issued' AND json_extract(data,'$.currency')='USD' AND json_extract(data,'$.customer_code')='GEC'").all()
 ]);
 const invoices=issued.results.flatMap(({id,number,total,data})=>{
  const d=JSON.parse(data);
  if(!/aramco\s*(?:phase|fase)?\s*(?:iii|3)\b/i.test(d.description))return [];
  return [{id,number,usd:total,final:d.billing_basis==='final_balance',contract:minor(d.contract_amount)}];
 });
 return aramcoRegister(closing,journal.results,invoices);
}
