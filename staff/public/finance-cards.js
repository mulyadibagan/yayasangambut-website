function labelTables(){
 for(const table of document.querySelectorAll('main table,body[data-yg-screen="journal/pekanbaru"] table')){
  const labels=Array.from(table.tHead?.rows[0]?.cells||[],c=>c.textContent.trim())
  if(!['Nomor|Keperluan','Tanggal transaksi|Nomor jurnal','Tanggal|Jurnal','Tanggal / periode|Nomor formulir','Staf|Gaji bulanan','Tanggal|Pos audit','Kode|Akun','Tanggal|Mutasi, proyek, dan bukti','Tanggal|Uraian','Tanggal|Jenis'].includes(labels.slice(0,2).join('|')))continue
  table.classList.add('yg-mobile-records')
  for(const body of table.tBodies)for(const row of body.rows){
   if(row.cells.length!==labels.length)continue
   Array.from(row.cells).forEach((cell,i)=>cell.dataset.caption=labels[i])
  }
 }
}
labelTables()
new MutationObserver(labelTables).observe(document.querySelector('main')||document.body,{childList:true,subtree:true})
