export function penabuluReceipts(closing){
 const rows=[];
 for(const e of closing.entries){
  if(!(e.credit>0))continue;
  const amount=(e.allocations||[]).filter(a=>a.bucket==='PENABULU'&&a.amount>0).reduce((sum,a)=>sum+Math.round(a.amount*100),0)/100;
  if(!amount)continue;
  const description=e.description||'';
  const quarter=description.match(/\b(?:Q|Quartal|Kuartal|Triwulan)\s*([1-4])\b/i)?.[1];
  const kind=/(?:sisa|kelebihan|pengembalian)\s+(?:um|uang muka)\b/i.test(description)?'Pengembalian UM':/hibah|pena\s*bulu.*(?:termin|pencairan)|dari yayasan pena\s*bulu/i.test(description)?'Hibah':'Kredit lain';
  rows.push({date:e.date,amount,description,kind,label:kind+(quarter?' Q'+quarter:'')});
 }
 return rows;
}
