// The normal workflow needs exactly the workbook and the receipt bundle.
// Saving a draft and reading evidence never submit or approve the PJUM.
export async function processPjumPair({indexPDF,classify,excel,receipts,refund,selected,preview,resolve,upload,save,scan,background,progress=()=>{}}){
 if(!excel||!receipts)throw Error('Pilih Excel PJUM dan PDF kuitansi terlebih dahulu.');
 if(!/\.xlsx$/i.test(excel.name)||!/\.pdf$/i.test(receipts.name))throw Error('Gunakan Excel (.xlsx) dan PDF kuitansi.');
 if(excel.size>5*1024*1024||receipts.size>5*1024*1024)throw Error('Setiap berkas maksimal 5 MB.');
 progress('Membaca Excel PJUM…');const parsed=await preview(excel),norm=s=>String(s||'').replace(/\s/g,'').toUpperCase();
 let row;
 if(selected){
  if(parsed.um_number&&norm(selected.number)!==norm(parsed.um_number))throw Error('Nomor UM pada Excel berbeda dari UM yang dipilih. Periksa kembali sebelum mengunggah.');
  row=selected.requiresResolve?await resolve(selected.number):selected;
 }
 else if(parsed.um_number)row=await resolve(parsed.um_number);
 else throw Error('Nomor UM asal belum ditemukan pada Excel. Pilih UM asal dari daftar, lalu proses kembali.');
 if(parsed.um_number&&norm(row.number)!==norm(parsed.um_number))throw Error('Nomor UM berbeda dari Excel.');
 progress('Menyimpan kedua berkas…');row=await upload(row,receipts);row=await upload(row,excel);
 const proof=row.files.filter(f=>f.purpose==='pjum'&&f.filename===receipts.name&&f.size===receipts.size&&f.mime==='application/pdf').at(-1);
 if(!proof)throw Error('PDF kuitansi belum tersimpan. Coba proses kembali.');
 let pages=parsed.items.map((_,i)=>i+1),links=[];
 if(classify&&proof.pages>pages.length&&proof.pages<=100){
  let printed=null;
  if(indexPDF){try{printed=mapBundle(await indexPDF(row,proof),parsed,row.number,proof.pages);}catch{}}
  if(printed){pages=printed.pages;links=printed.links;progress('Nomor bukti dan halaman cocok dengan indeks PDF.');}
  else {
  const kinds=[];
  for(let offset=0;offset<proof.pages;offset+=3){
   progress('Memilah kuitansi dan SPK halaman '+(offset+1)+'–'+Math.min(offset+3,proof.pages)+' dari '+proof.pages);
   let batch;
   try{batch=await classify(row,proof,offset);}catch{break;}
   if(!Array.isArray(batch)||batch.length!==Math.min(3,proof.pages-offset))break;
   kinds.push(...batch);
  }
  const mapping=kinds.length===proof.pages&&mapReceipts(kinds,parsed.items);
  if(mapping){pages=mapping.pages;links=mapping.links;}
  }
 }
 if(!proof.pages||proof.pages!==pages.length+links.length)throw Error('Jumlah halaman PDF berbeda dari rincian Excel. Berkas sudah tersimpan; periksa pemetaan kuitansi pada rincian.');
 const report={items:parsed.items.map((i,n)=>({...i,file_id:proof.id,page:pages[n]})),report_date:row.report?.report_date||parsed.report_date||new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Jakarta'}),report_number:parsed.report_number,notes:[row.report?.notes,...links].filter(Boolean).join('\n')};
 progress('Menyimpan '+report.items.length+' rincian secara otomatis…');row=await save(row,report);
 if(refund){progress('Menyimpan bukti pengembalian sisa UM.');row=await upload(row,refund,'settlement');}
 if(background){progress('Draf tersimpan. Memulai pemeriksaan otomatis…');return background(row);}
 for(let i=0;i<report.items.length;i+=3){const pages=report.items.slice(i,i+3).map(({file_id,page})=>({file_id,page}));progress('Memeriksa kuitansi '+(i+1)+'–'+Math.min(i+3,report.items.length)+' dari '+report.items.length+'…');row=await scan(row,pages);}
 progress('Selesai. Draf tersimpan; periksa ringkasan sebelum mengirim.');return row;
}

// Never shift the next receipt past an ambiguous or orphaned page.
export function mapReceipts(kinds,items){
 const pages=[],links=[];
 let inContract=false;
 for(const [index,kind] of kinds.entries()){
  if(kind==='receipt'){pages.push(index+1);inContract=false;continue;}
  if(!pages.length||pages.length>items.length||!(kind==='spk'||kind==='continuation'&&inContract))return null;
  inContract=true;
  links.push('SPK hlm. '+(index+1)+' untuk kuitansi '+items[pages.length-1].receipt_no);
 }
 return pages.length===items.length?{pages,links}:null;
}

export function mapBundle(index,parsed,um,count){
 const norm=s=>String(s||"").replace(/\s/g,"").toUpperCase();
 if(!index||!um||!parsed.report_number||norm(index.pj)!==norm(parsed.report_number)||norm(index.um)!==norm(um)||index.labels?.length!==count)return null;
 const pages=[],links=[],seen=new Set();
 let last=null,attendance=false;
 for(const [i,label] of index.labels.entries()){
  if(label===null){
   if(pages.length!==parsed.items.length)return null;
   attendance=true;links.push('Daftar hadir hlm. '+(i+1));continue;
  }
  if(attendance||!Number.isInteger(label)||label<=0)return null;
  if(last===label){links.push('Lanjutan bukti '+label+' hlm. '+(i+1));continue;}
  if(seen.has(label)||Number(parsed.items[pages.length]?.receipt_no)!==label)return null;
  seen.add(label);pages.push(i+1);last=label;
 }
 return pages.length===parsed.items.length?{pages,links}:null;
}
