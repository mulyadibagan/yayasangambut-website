const rank={submitted:1,checked:2,reviewed:2,approved:3};
const normalize=s=>String(s||'').trim().toUpperCase().replace(/^UM[ -]*/,'').replace(/\s+/g,'').replace(/\/20(\d\d)$/,'/$1');
const bucket=()=>({UM:0,KPB:0,Gaji:0,count:0,total:0,items:[]});

// Only workflow records carry an actionable state. Never sum the email archive.
export function disbursement(items,bank,today){
 const unique=new Map(),conflicts=new Set();
 const report={review:bucket(),director:bucket(),ready:bucket(),total:0,verify:0};
 for(const item of items){
  const number=normalize(item.number);
  const key=item.kind+':'+(number||'#'+item.id);
  const old=unique.get(key);
  const paid=!!item.paid||['paid','disbursed'].includes(item.status)||item.status.startsWith('pjum_');
  if(!paid&&!rank[item.status])continue;
  if(old?.paid)continue;
  if(old&&!paid&&old.amount!==item.amount)conflicts.add(key);
  if(!old||paid||rank[item.status]>rank[old.status])unique.set(key,{...item,label:item.number,number,paid});
 }
 const candidates=[],uses=new Map();
 for(const [key,item] of unique){
  if(item.paid)continue;
  if(conflicts.has(key)||!Number.isSafeInteger(item.amount)||item.amount<=0){report.verify++;continue;}
  const matches=new Set();
  for(const row of item.bankChecked?[]:bank){
   if(!row.id||!row.date||row.dateIssue||row.date>today||row.date<item.from||row.credit!==0||row.debit!==item.amount*100)continue;
   const description=String(row.description||'').toUpperCase();
   const match=item.kind==='KPB'
    ? /^\d+$/.test(item.number)&&new RegExp('\\bKPB[ /-]*0*'+item.number+'\\b').test(description)
    : item.number&&(description.match(/[A-Z0-9_/-]+/g)||[]).some(token=>normalize(token)===item.number);
   if(match)matches.add(row.id);
  }
  for(const id of matches)uses.set(id,(uses.get(id)||0)+1);
  candidates.push({item,matches});
 }
 for(const {item,matches} of candidates){
  if(matches.size){
   if(matches.size>1||uses.get([...matches][0])>1)report.verify++;
   continue;
  }
  const target=item.status==='approved'?report.ready:item.status==='submitted'&&!item.direct?report.review:report.director;
  target[item.kind]+=item.amount;
  target.total+=item.amount;
  target.items.push({kind:item.kind,id:item.id,number:item.label,amount:item.amount,
   name:item.name,title:item.title});
  target.count++;
  report.total+=item.amount;
 }
 return report;
}

// Match one reviewed withdrawal to a workflow without changing approval or bank state.
export function reconcileSplit(items,rows,rule,today){
 const matches=rows.filter(r=>r.date===rule.date&&r.date<=today&&r.credit===0&&
  r.debit===rule.debit&&r.balance===rule.balance&&
  String(r.description).toLowerCase().replace(/[^a-z0-9]/g,'')===rule.description&&
  r.parts.length===rule.allocations.length&&rule.allocations.every(a=>
   r.parts.some(p=>p.key===a.bucket&&p.amount===a.amount*100)));
 if(matches.length!==1)return [];
 const part=rule.allocations.find(a=>a.bucket===rule.project);
 if(!part)return [];
 const candidates=items.filter(i=>i.kind==='UM'&&i.project===rule.project&&
  normalize(i.number)===normalize(rule.number)&&i.amount===-part.amount&&i.from<=rule.date);
 if(candidates.length!==1)return [];
 const item=candidates[0];
 if(['draft','returned','rejected','cancelled'].includes(item.status))return [];
 return [{...item,paid:true}];
}

export function payoutSummary(queue,requests,bintaro,pekanbaru,bank=[],asOf=""){
 const payrollReview=[];
 const periods=new Map();
 for(const row of requests){
  if(row.cancelled_at||!['submitted','approved'].includes(row.status))continue;
  if(!periods.has(row.period))periods.set(row.period,new Map());
  periods.get(row.period).set(row.id,row);
 }
 for(const entries of periods.values()){
  if(entries.size!==1){queue.verify++;continue;}
  const [row]=entries.values();
  const amount=row.total-row.realized;
  if(!Number.isSafeInteger(row.total)||!Number.isSafeInteger(row.realized)||row.realized<0||amount<0){
   queue.verify++;continue;
  }
  if(!amount)continue;
  // A missing payment in the newer workflow is not proof of an unpaid legacy salary.
  const historical=row.period<asOf.slice(0,7)&&!row.realized;
  const bankCandidate=bank.some(r=>r.date?.slice(0,7)===row.period&&!r.dateIssue&&r.credit===0&&
   (r.debit===amount*100||r.debit===row.total*100)&&/^Gaji staf(?: ·|$)/i.test(r.project||''));
  if(row.status==='approved'&&(historical||bankCandidate)){
   payrollReview.push({id:row.id,period:row.period,amount,bankCandidate});
   continue;
  }
  const stage=row.status==='approved'?queue.ready:queue.director;
  stage.items.push({kind:'Gaji',id:row.id,number:row.period,amount});
  stage.Gaji+=amount;
  stage.count++;
  stage.total+=amount;
  queue.total+=amount;
 }
 const balance=[bintaro,pekanbaru].every(Number.isFinite)
  ?(Math.round(bintaro*100)+Math.round(pekanbaru*100))/100:null;
 return {...queue,payrollReview,balance,projected:balance===null?null:(Math.round(balance*100)-queue.ready.total*100)/100};
}
