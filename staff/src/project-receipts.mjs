import {readAdvanceWorkbook} from './pjum-excel.mjs';
const norm=v=>String(v??'').trim().toUpperCase();

// Decorate only already allocated proofs. Do not create rows or recalculate spending.
export function matchReceipts(groups,items,aliases={}){
 if(!groups.length||!Array.isArray(items)||!items.length)return false;
 const buckets=new Map(groups.map(({code})=>[norm(code),[]]));
 if(buckets.size!==groups.length||buckets.has('?'))return false;
 const seen=new Set();
 for(const item of items){
  const no=String(item?.receipt_no??'').trim(),description=String(item?.description??'').trim();
  const key=norm(item?.activity_code),code=norm(aliases[key]||key)||(groups.length===1?norm(groups[0].code):'');
  const amount=Math.round(item?.subtotal*100);
  if(!no||seen.has(norm(no))||!description||!buckets.has(code)||!Number.isFinite(item.subtotal)||!Number.isSafeInteger(amount)||amount<=0)return false;
  seen.add(norm(no));
  buckets.get(code).push({no,description,date:String(item.date||''),amount});
 }
 if(groups.some(g=>buckets.get(norm(g.code)).reduce((s,i)=>s+i.amount,0)!==g.proof.amount))return false;
 for(const g of groups)g.proof.receipts=buckets.get(norm(g.code));
 return true;
}

export function claimLines(bytes){
 const book=readAdvanceWorkbook(bytes,true);
 const sheet=book.sheets.find(s=>/name="KPB"/i.test(s));
 if(!sheet)return [];
 const cells=book.readSheet(sheet);
 const index=book.sheets.find(s=>/name="Indeks Kuitansi"/i.test(s));
 const codes=new Map();
 if(index){
  const idx=book.readSheet(index);
  for(let i=2;i<=2001;i++){
   const no=String(idx.get('A'+i)||'').trim();
   if(!no)continue;
   if(codes.has(no))return [];
   codes.set(no,[idx.get('B'+i),idx.get('D'+i),idx.get('E'+i),Number(idx.get('F'+i))]);
  }
 }
 const items=[];
 for(let i=15;i<=2014;i++){
  const get=c=>cells.get(c+i);
  const receipt_no=String(get('K')||'').trim();
  if(!receipt_no)continue;
  const serial=Number(get('A')),description=get('B'),subtotal=Number(get('J'));
  if(!Number.isFinite(serial)||serial<30000||serial>60000)return [];
  const row=codes.get(receipt_no);
  if(index&&(!row||Number(row[1])!==serial||row[2]!==description||row[3]!==subtotal))return [];
  const date=new Date((Math.floor(serial)-(book.date1904?24107:25569))*86400000).toISOString().slice(0,10);
  items.push({receipt_no,description,subtotal,date,activity_code:row?.[0]});
 }
 return index&&items.length!==codes.size?[]:items;
}

export async function addClaimReceipts(env,activity,paid,aliases){
 for(const claim of activity.claimed){
  const path='/finance/advances/claims/'+claim.id;
  const groups=activity.rows.flatMap(r=>(r.proofs||[]).filter(p=>p.url===path+'#rincian').map(proof=>({code:r.code,proof})));
  if(!groups.length)continue;
  try{
   const files=JSON.parse(paid.find(c=>c.id===claim.id)?.attachments||'{}');
   if(files.receipts?.key)for(const {proof} of groups)proof.scan=path+'/files/receipts';
   if(!files.workbook?.key)continue;
   for(const {proof} of groups)proof.sheet=path+'/files/workbook';
   const object=await env.MEDIA.get(files.workbook.key);
   if(!object||object.size>5*1024*1024)continue;
   matchReceipts(groups,claimLines(new Uint8Array(await object.arrayBuffer())),aliases);
  }catch{ /* A missing or unsupported attachment must not hide the report. */ }
 }
}
