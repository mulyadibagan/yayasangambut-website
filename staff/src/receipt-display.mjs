import {createHash} from 'node:crypto';
// Display metadata only. Preserve file IDs, original bytes and all OCR references.
export async function receiptDisplayFiles(files,items,readBytes){
 const sizes=new Map(),groups=new Map(),linked=new Set((items||[]).map(i=>i.file_id));
 for(const f of files){
  if(f.purpose!=='pjum'||f.mime!=='application/pdf'||!(f.size>0))continue;
  if(!sizes.has(f.size))sizes.set(f.size,[]);
  sizes.get(f.size).push(f);
 }
 for(const group of sizes.values()){
  if(group.length<2)continue;
  for(const f of group){
   try{
    const bytes=await readBytes(f.id);
    if(!bytes||bytes.byteLength!==Number(f.size))continue;
    const key=createHash('sha256').update(new Uint8Array(bytes)).digest('hex');
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(f);
   }catch{ /* Unverified copies remain visible. */ }
  }
 }
 const copies=new Map();
 for(const group of groups.values()){
  if(group.length<2)continue;
  const primary=group.findLast(f=>linked.has(f.id))||group.at(-1);
  for(const f of group)if(f!==primary)copies.set(f.id,primary.id);
 }
 return files.map(f=>copies.has(f.id)?{...f,duplicate_of:copies.get(f.id)}:f);
}

export async function receiptDetailView(data,readObject){
 const items=data.report?.items||[];
 const linked=new Set(items.map(item=>item.file_id));
 const rows=await receiptDisplayFiles(data.files,items,async id=>{
  const object=await readObject(id);
  if(!object)return null;
  if(object.arrayBuffer)return object.arrayBuffer();
  return object.body?new Response(object.body).arrayBuffer():null;
 });
 // Keep every referenced ID available to line editors, including older clients.
 return {...data,files:rows.filter(file=>!file.duplicate_of||linked.has(file.id)),
  receipt_history:rows.filter(file=>file.duplicate_of&&!linked.has(file.id))};
}
