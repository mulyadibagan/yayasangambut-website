const e=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),money=n=>n===null?'Perlu rekonsiliasi':new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(n);
function historySection(records){
 const rows=[...new Map(records.map(c=>[c.source,c])).values()];
 if(!rows.length)return '';
 const total=rows.reduce((sum,c)=>sum+c.amount,0);
 const month=new Intl.DateTimeFormat('id-ID',{month:'long',year:'numeric',timeZone:'UTC'});
 return '<section class="panel report-section" id="riwayat-pembayaran"><h2>Riwayat Pembayaran Gaji</h2>'+
  '<p>Penarikan kolektif sudah dibukukan · <strong>'+money(total)+'</strong></p>'+
  rows.map(c=>'<details data-archive="'+e(c.id)+'" style="border-top:1px solid #dbe5e1;padding:14px 0">'+
   '<summary style="cursor:pointer"><strong>'+month.format(new Date(c.date+'T00:00:00Z'))+' · '+money(c.amount)+'</strong> · Periksa bukti staf</summary>'+
   '<p>'+e(c.date.split('-').reverse().join('/'))+' · Cek '+e(c.check)+' · <a href="/finance/journal?view=rekonsiliasi-bank&mutasi=semua#mutasi-'+encodeURIComponent(c.bankId)+'">'+e(c.source)+' · Mutasi dan bukti penarikan</a></p>'+
   '<div data-evidence aria-live="polite"></div><p><a href="/finance/payroll?id='+encodeURIComponent(c.id)+'">Buka pengajuan asli</a></p></details>').join('')+'</section>';
}

function staffEvidence(r,c){
 if(!r.archiveLocked||r.id!==c.id||r.collective?.source!==c.source||r.period!==c.period||r.total!==c.amount||
    !r.items.length||r.items.reduce((n,i)=>n+i.net,0)!==c.amount)throw Error('Arsip berubah. Muat ulang laporan.');
 const docs=r.files.filter(f=>f.purpose==='payment');
 const link=f=>'<a href="/finance/payroll/api/'+encodeURIComponent(c.id)+'/files/'+encodeURIComponent(f.id)+'">'+e(f.filename)+'</a>';
 const linked=new Set();
 const entries=r.items.map(i=>{
  const ids=new Set(r.payments.filter(p=>p.allocations.some(a=>i.staff_id&&a.staff_id===i.staff_id)).flatMap(p=>p.proof_ids));
  const proofs=docs.filter(f=>ids.has(f.id));
  for(const f of proofs)linked.add(f.id);
  return '<tr><th scope="row">'+e(i.name)+'</th><td>'+money(i.net)+'</td><td>'+(proofs.map(link).join('<br>')||'Belum tertaut')+'</td></tr>';
 });
 const other=docs.filter(f=>!linked.has(f.id));
 return '<div class="report-scroll"><table class="report-table"><thead><tr><th>Staf</th><th>Nominal pengajuan</th><th>Bukti penerimaan</th></tr></thead><tbody>'+entries.join('')+'</tbody></table></div>'+
  (other.length?'<p>Bukti yang belum dipasangkan dengan staf · '+other.map(link).join(' · ')+'</p>':'');
}

function bindHistory(records){
 for(const el of document.querySelectorAll('#riwayat-pembayaran details[data-archive]')){
  const c=records.find(row=>row.id===el.dataset.archive),box=el.querySelector('[data-evidence]');
  el.ontoggle=async()=>{
   if(!el.open||box.dataset.state)return;
   box.dataset.state='loading';
   box.textContent='Memeriksa bukti penerimaan…';
   try{
    const res=await fetch('/finance/payroll/api/'+encodeURIComponent(c.id),{cache:'no-store'});
    if(!res.ok)throw Error('Bukti belum dapat dimuat. Tutup dan buka kembali periode ini.');
    box.innerHTML=staffEvidence(await res.json(),c);
    box.dataset.state='ready';
   }catch(error){box.textContent=error.message;delete box.dataset.state;}
  };
 }
}
async function load(){const button=document.querySelector('#report-refresh');button.disabled=true;document.querySelector('#report-status').textContent='Memuat laporan…';try{
 const response=await fetch('/finance/payroll/api/report',{cache:'no-store'}),r=await response.json();if(!response.ok)throw Error(r.error);
 document.querySelector('#report-status').textContent='Mutasi bank sampai '+new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(r.sourceAsOf+'T00:00:00Z'))+' · '+(r.sourceMode==='live'?'Alokasi terbaru':'Alokasi sesuai arsip');
 const collective=r.collective||[];
 const cards=[['Pembayaran melalui pengajuan gaji',r.totalPaid],['Sudah tercakup di mutasi',r.bankMatched],['Belum tercakup di mutasi',r.bankAdditional],['Saldo mutasi pada tanggal sumber',r.bankBalance],['Saldo menurut catatan setelah pembayaran',r.bookBalance],['Saving gaji setelah pembayaran',r.salaryReserve]];
 document.querySelector('#report').innerHTML=historySection(collective)+'<div class="report-cards">'+cards.map(([label,v])=>'<article class="panel"><small>'+label+'</small><strong>'+money(v)+'</strong></article>').join('')+'</div>'+(r.issues.length?'<section class="review-note"><b>Perlu pemeriksaan</b>'+r.issues.map(i=>'<p>'+e(i.message)+'</p>').join('')+'</section>':'')+'<p class="muted">Pembayaran yang sudah cocok dengan mutasi tidak dikurangkan lagi. Saldo menurut catatan mencakup pembayaran baru yang belum masuk sumber mutasi; ini bukan saldo bank live. Pengajuan yang belum dibayar tidak mengurangi kas.</p><section class="panel"><h2>Pembayaran dan bukti transfer</h2><div class="report-scroll"><table class="report-table"><thead><tr><th>Tanggal / periode</th><th>Nomor formulir</th><th>Nominal</th><th>Referensi / status</th><th>Rincian dan bukti</th></tr></thead><tbody>'+r.payments.map(p=>'<tr><td>'+e(p.paid_date)+'<br><small>Gaji '+e(p.period)+'</small></td><td><a href="/finance/payroll?id='+p.request_id+'">'+e(JSON.parse(p.form_meta||'{}').number||p.request_id)+'</a></td><td>'+money(p.amount)+'</td><td>'+e(p.reference)+'<br>'+e(p.bank_status)+'</td><td>'+p.allocations.map(a=>e(a.name)+': '+money(a.amount)).join('<br>')+'<br>'+p.proof_ids.map((fid,i)=>'<a href="/finance/payroll/api/'+p.request_id+'/files/'+fid+'">Bukti transfer '+(i+1)+'</a>').join(' · ')+'</td></tr>').join('')+'</tbody></table></div>'+(!r.payments.length?'<p class="muted">Belum ada pembayaran melalui formulir pengajuan gaji. </p>':'')+'</section><section class="panel report-section"><h2>Alokasi dan pembayaran per staf</h2><p class="muted">Saldo awal + hak/alokasi − pembayaran − penggunaan. Posisi negatif merupakan talangan, bukan cadangan staf lain.</p><div class="report-scroll"><table class="report-table"><thead><tr><th>Staf</th><th>Gaji bulanan</th><th>Saldo awal</th><th>Hak/alokasi</th><th>Gaji dibayar</th><th>Penggunaan</th><th>Posisi setelah pembayaran</th></tr></thead><tbody>'+r.staff.map(s=>'<tr><th>'+e(s.name)+'</th><td>'+money(s.monthlySalary)+'</td><td>'+money(s.opening)+'</td><td>'+money(s.allocation)+'</td><td>'+money(s.paid)+'</td><td>'+money(s.usage)+'</td><td>'+money(s.position)+'</td></tr>').join('')+'</tbody></table></div></section>';
 bindHistory(collective);
 const res=await fetch('/finance/bank/api?view=salary-reserve',{cache:'no-store'}).catch(()=>null);
 if(res?.ok){
  const state=await res.json();
  if(state.owner){
   if(!state.saved&&!state.value)return;
   const box=document.createElement('section');box.className='panel report-section';
   box.innerHTML='<h2>Cadangan gaji · Riena Rachmatillah</h2><p>Saving Umum YG · Pelunasan talangan dan cadangan empat bulan gaji. Alokasi internal tanpa transfer bank.</p>';
   const status=document.createElement('p');status.setAttribute('role','status');
   if(state.saved)status.textContent='Dibukukan '+state.date+' · '+money(state.amount);
   else{
    const save=document.createElement('button');save.textContent='Alokasikan '+money(state.value)+' dari Saving Umum YG';
    save.onclick=async()=>{
     save.disabled=true;
     try{
      const response=await fetch('/finance/bank/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'salary-reserve',revision:state.revision,value:state.value})});
      const result=await response.json();
      if(!response.ok||!result.saved)throw Error(result.error||'Periksa ulang saldo.');
      await load();
     }catch(err){status.textContent=err.message;save.disabled=false;}
    };
    box.append(save);
   }
   box.append(status);document.querySelector('#report').append(box);
  }
 }
}catch(error){document.querySelector('#report-status').textContent=error.message;document.querySelector('#report').innerHTML='';}finally{button.disabled=false;}}
document.querySelector('#report-refresh').onclick=load;load();
