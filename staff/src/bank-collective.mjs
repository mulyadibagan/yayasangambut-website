import {fail} from './core.mjs';
const reject=()=>fail(409,'Cek, formulir atau jurnal tidak unik. Periksa kembali sebelum menyimpan.');
const months='januari februari maret april mei juni juli agustus september oktober november desember'.split(' ');
export function identify(row){
 if(row.status!=='new'||!row.debit)return;
 const salary=/^Gaji Pengurus YG (\w+) (\d{4}) CA Cash Withdrawal (\d{6,8})$/i.exec(row.description);
 if(salary){
  if(months.indexOf(salary[1].toLowerCase())+1!==Number(row.date.slice(5,7))||salary[2]!==row.date.slice(0,4))reject();
  return {pay:true,check:salary[3]};
 }
 const um=/^UM targeted coaching (\d+) CA Overbooking SA (\d{6,8})$/i.exec(row.description);
 if(um)return {pay:false,check:um[2],activity:um[1]};
}
export function matchDocument(row,tag,documents,staffKey){
 const matches=documents.filter(d=>tag.pay?d.period===row.date.slice(0,7):
  d.project==='APRIL'&&d.amount===row.debit&&d.from<=row.date&&new RegExp('^Targeted Coaching '+tag.activity+'\\b','i').test(d.title));
 if(matches.length!==1)reject();
 const [d]=matches;
 if(!d.id||d.status!=='approved'||d.paid||d.reference||d.cancelled_at||!Number.isSafeInteger(row.debit))reject();
 if(!tag.pay){
  if(!d.number)reject();
  return {...tag,id:d.id,number:d.number,bucket:'APRIL_ACTIVITIES'};
 }
 if(d.total!==row.debit||d.payments||d.created_at.slice(0,10)>row.date)reject();
 const allocations=JSON.parse(d.items).map(i=>({staff_id:i.staff_id||staffKey(i.name),name:i.name,amount:i.net}));
 if(!allocations.length||allocations.some(a=>!a.name||a.staff_id!==staffKey(a.name)||!Number.isSafeInteger(a.amount)||a.amount<=0)||
 new Set(allocations.map(a=>a.staff_id)).size!==allocations.length||allocations.reduce((s,a)=>s+a.amount,0)!==row.debit)reject();
 return {...tag,id:d.id,number:d.period,version:d.version,allocations,bucket:'PAYROLL_'+d.id};
}
export function postingBatch(env,user,plans,account,history){
 const sql=(s,...args)=>env.DB.prepare(s).bind(...args);
 const batch=[];
 // Each guarded write must affect exactly one row. A failed assertion aborts the entire D1 batch.
 const assertOne=()=>sql("SELECT CASE WHEN changes()=1 THEN 1 ELSE json('stale bank match') END AS matched");
 for(const {row,doc,index} of plans){
  const {pay,id,version,check,number,allocations}=doc;
  const bankId=row.date.slice(0,4)+':'+index, amount=row.debit, at=new Date().toISOString(),event=crypto.randomUUID();
  const found=history.rows.filter(r=>r.id===bankId||r.id.startsWith(bankId+':'));
  if(found.length!==1||found[0].debit!==amount*100||found[0].credit||found[0].date!==row.date)reject();
  const journal={date:row.date,source:pay?'JV-GAJI-'+bankId:'JV-'+bankId.replace(':','-UM-'),
   stage:pay?'Pembayaran gaji terverifikasi':'Pencairan UM',project:pay?'Gaji staf':'APRIL',
   requestId:id,advance:pay?'Payroll '+number:number,url:pay?'/finance/payroll?id='+id:'/finance/advances?id='+id,
   debit:pay?'511 · Beban gaji':'117 · Uang muka kegiatan',credit:'1102 · Bank',amount:amount*100,
   bankReference:check,bankId,posted:true,postedBy:user.email,postedAt:at};
  const snapshot={amount,date:row.date,reference:check,bankTransactionId:bankId,bankReference:check,source:'bank_reconciliation',number,previousStatus:'approved'};
  if(pay){
   const pid=crypto.randomUUID();
   Object.assign(snapshot,{collective:true,id:pid,allocations,proof_ids:[],bank_entry_id:'bank:'+bankId,source_account:account,paid_date:row.date});
   batch.push(sql("UPDATE yg_payroll_requests SET version=version+1,last_event=?,updated_at=? WHERE id=? AND version=? AND status='approved' AND cancelled_at IS NULL AND total=? AND NOT EXISTS(SELECT 1 FROM yg_payroll_payments WHERE request_id=? OR bank_entry_id=? OR reference=?) AND (SELECT COUNT(*) FROM yg_payroll_requests WHERE status='approved' AND period=? AND cancelled_at IS NULL)=1",event,at,id,version,amount,id,'bank:'+bankId,check,number),assertOne(),
    sql("INSERT INTO yg_payroll_payments(id,request_id,paid_date,source_account,reference,amount,allocations,proof_ids,bank_entry_id,notes,actor_email,created_at) VALUES(?,?,?,?,?,?,?,'[]',?,?,?,?)",pid,id,row.date,account,check,amount,JSON.stringify(allocations),'bank:'+bankId,'Mutasi kolektif Bintaro '+bankId+' · '+row.description,user.email,at));
  }else{
   Object.assign(snapshot,{project:'APRIL',split:false});
   batch.push(sql("UPDATE yg_advance_requests SET version=version+1,last_event=?,updated_at=?,status='disbursed',paid_date=?,payment_reference=? WHERE id=? AND version=? AND total=? AND status='approved' AND paid_date IS NULL AND payment_reference IS NULL AND NOT EXISTS(SELECT 1 FROM yg_advance_requests WHERE ltrim(payment_reference,'0')=ltrim(?,'0'))",event,at,row.date,check,id,version,amount,check),assertOne());
  }
  const type=pay?'payroll':'advance';
  batch.push(sql('INSERT INTO yg_'+type+'_events(id,request_id,actor_email,action,version,snapshot,created_at) SELECT ?,id,?,?,version,?,updated_at FROM yg_'+type+'_requests WHERE id=? AND last_event=?',event,user.email,pay?'paid':'disburse',JSON.stringify(snapshot),id,event),assertOne(),
   sql("INSERT INTO finance_settings(setting_key,setting_value) SELECT ?,? WHERE NOT EXISTS(SELECT 1 FROM finance_settings WHERE setting_key GLOB 'journal_bank_posting:*' AND (json_extract(setting_value,'$.requestId')=? OR json_extract(setting_value,'$.bankId')=?))",'journal_bank_posting:'+bankId,JSON.stringify(journal),id,bankId),assertOne());
 }
 return batch;
}
