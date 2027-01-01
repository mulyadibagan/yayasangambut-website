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
    const digest=await crypto.subtle.digest('SHA-256',bytes);
    const key=new Uint8Array(digest).join(',');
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
