const e=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),money=n=>n===null?'Perlu rekonsiliasi':new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(n);
async function load(){const button=document.querySelector('#report-refresh');button.disabled=true;document.querySelector('#report-status').textContent='Memuat laporan…';try{
 const response=await fetch('/finance/payroll/api/report',{cache:'no-store'}),r=await response.json();if(!response.ok)throw Error(r.error);
 document.querySelector('#report-status').textContent='Mutasi bank sampai '+new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(r.sourceAsOf+'T00:00:00Z'))+' · '+(r.sourceMode==='live'?'Alokasi terbaru':'Alokasi sesuai arsip');
 const collective=(r.collective||[]).map(c=>'<p><a href="/finance/payroll?id='+encodeURIComponent(c.id)+'">'+e(c.period)+' · '+e(c.source)+'</a> · Cek '+e(c.check)+' · '+money(c.amount)+'</p>').join('');
 const cards=[['Pembayaran melalui pengajuan gaji',r.totalPaid],['Sudah tercakup di mutasi',r.bankMatched],['Belum tercakup di mutasi',r.bankAdditional],['Saldo mutasi pada tanggal sumber',r.bankBalance],['Saldo menurut catatan setelah pembayaran',r.bookBalance],['Saving gaji setelah pembayaran',r.salaryReserve]];
 document.querySelector('#report').innerHTML=(collective?'<section class="panel"><h2>Penarikan kolektif yang sudah dibukukan</h2>'+collective+'<small>Sudah tercakup di bank. Bukti per staf diperiksa terpisah. Saving gaji tidak dipotong lagi.</small></section>':'')+'<div class="report-cards">'+cards.map(([label,v])=>'<article class="panel"><small>'+label+'</small><strong>'+money(v)+'</strong></article>').join('')+'</div>'+(r.issues.length?'<section class="review-note"><b>Perlu pemeriksaan</b>'+r.issues.map(i=>'<p>'+e(i.message)+'</p>').join('')+'</section>':'')+'<p class="muted">Pembayaran yang sudah cocok dengan mutasi tidak dikurangkan lagi. Saldo menurut catatan mencakup pembayaran baru yang belum masuk sumber mutasi; ini bukan saldo bank live. Pengajuan yang belum dibayar tidak mengurangi kas.</p><section class="panel"><h2>Pembayaran dan bukti transfer</h2><div class="report-scroll"><table class="report-table"><thead><tr><th>Tanggal / periode</th><th>Nomor formulir</th><th>Nominal</th><th>Referensi / status</th><th>Rincian dan bukti</th></tr></thead><tbody>'+r.payments.map(p=>'<tr><td>'+e(p.paid_date)+'<br><small>Gaji '+e(p.period)+'</small></td><td><a href="/finance/payroll?id='+p.request_id+'">'+e(JSON.parse(p.form_meta||'{}').number||p.request_id)+'</a></td><td>'+money(p.amount)+'</td><td>'+e(p.reference)+'<br>'+e(p.bank_status)+'</td><td>'+p.allocations.map(a=>e(a.name)+': '+money(a.amount)).join('<br>')+'<br>'+p.proof_ids.map((fid,i)=>'<a href="/finance/payroll/api/'+p.request_id+'/files/'+fid+'">Bukti transfer '+(i+1)+'</a>').join(' · ')+'</td></tr>').join('')+'</tbody></table></div>'+(!r.payments.length?'<p class="muted">Belum ada pembayaran melalui formulir pengajuan gaji. Riwayat pembayaran terdahulu tersedia pada halaman Gaji Tim.</p>':'')+'</section><section class="panel report-section"><h2>Alokasi dan pembayaran per staf</h2><p class="muted">Saldo awal + hak/alokasi − pembayaran − penggunaan. Posisi negatif merupakan talangan, bukan cadangan staf lain.</p><div class="report-scroll"><table class="report-table"><thead><tr><th>Staf</th><th>Gaji bulanan</th><th>Saldo awal</th><th>Hak/alokasi</th><th>Gaji dibayar</th><th>Penggunaan</th><th>Posisi setelah pembayaran</th></tr></thead><tbody>'+r.staff.map(s=>'<tr><th>'+e(s.name)+'</th><td>'+money(s.monthlySalary)+'</td><td>'+money(s.opening)+'</td><td>'+money(s.allocation)+'</td><td>'+money(s.paid)+'</td><td>'+money(s.usage)+'</td><td>'+money(s.position)+'</td></tr>').join('')+'</tbody></table></div></section>';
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
