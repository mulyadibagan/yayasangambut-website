const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const base='/finance/payroll/api/staff-terms';
const month=s=>/^20\d{2}-\d{2}$/.test(s)?new Intl.DateTimeFormat('id-ID',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(s+'-01T00:00:00Z')):s;
const displayNote=s=>String(s||'').replace(/\s*sesuai instruksi pengguna\.?/gi,'').trim();
const money=n=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(n);
async function load(){const r=await fetch(base,{cache:'no-store'}),d=await r.json();if(!r.ok)throw Error(d.error);$('#editor').hidden=!d.director;if(d.director)showEffectivePay();$('#bank-editor').hidden=!d.director;$('#terms').innerHTML=d.rows.length?'<table><thead><tr><th>Nama</th><th>Gaji per bulan</th><th>Berlaku mulai</th><th>Sumber pendanaan</th><th>Catatan</th></tr></thead><tbody>'+d.rows.map(t=>'<tr><td>'+esc(t.name)+'</td><td>'+money(t.monthly_salary)+'</td><td>'+esc(month(t.effective_month))+'</td><td>'+esc(t.funding_source)+'</td><td>'+(t.notes?'<details><summary>Rincian</summary>'+esc(displayNote(t.notes))+'</details>':'—')+'</td></tr>').join('')+'</tbody></table>':'<p>Belum ada perubahan gaji yang tercatat.</p>';}
$('#staff-form').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.currentTarget),button=e.currentTarget.querySelector('button');button.disabled=true;try{const r=await fetch(base,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:f.get('name'),monthlySalary:Number(f.get('salary')),effectiveMonth:f.get('effective'),fundingSource:f.get('source'),notes:f.get('notes')})}),d=await r.json();if(!r.ok)throw Error(d.error);await load();$('#message').textContent='Data gaji berhasil disimpan.';e.target.reset();}catch(error){$('#message').textContent=error.message;}finally{button.disabled=false;}};
load().catch(e=>$('#message').textContent=e.message);

const bf=$('#bank-form'),bankApi='/finance/payroll/api/staff-bank';let bankVersion=null,bankName='';
bf.elements.name.oninput=()=>{bankVersion=null;$('#bank-save').disabled=true;$('#bank-message').textContent='Muat rekening untuk nama ini sebelum menyimpan.';};
$('#bank-load').onclick=async()=>{try{const name=bf.elements.name.value.trim(),r=await fetch(bankApi+'?name='+encodeURIComponent(name),{cache:'no-store'}),d=await r.json();if(!r.ok)throw Error(d.error);bankName=name;bankVersion=d.record?.version||0;for(const k of ['bank','account','account_name'])bf.elements[k].value=d.record?.[k]||(k==='account_name'?name:'');$('#bank-save').disabled=false;$('#bank-message').textContent=d.record?'Rekening tersimpan dimuat.':'Belum ada pembaruan rekening. Isi data yang telah dikonfirmasi.';}catch(e){$('#bank-message').textContent=e.message;}};
bf.onsubmit=async e=>{e.preventDefault();if(bankVersion===null||bankName!==bf.elements.name.value.trim())return;$('#bank-save').disabled=true;try{const r=await fetch(bankApi,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:bankName,bank:bf.elements.bank.value,account:bf.elements.account.value,account_name:bf.elements.account_name.value,version:bankVersion})}),d=await r.json();if(!r.ok)throw Error(d.error);bankVersion=d.record.version;for(const k of ['bank','account','account_name'])bf.elements[k].value=d.record[k];$('#bank-message').textContent='Rekening staf tersimpan. Pengajuan lama tetap utuh; tidak ada pembayaran atau transfer.';}catch(e){$('#bank-message').textContent=e.message;}finally{$('#bank-save').disabled=false;}};

const taxForm=$('#tax-form'),taxApi='/finance/payroll/api/staff-tax',taxMessage=$('#tax-message');
let taxRows=[],activePay=[];
const payPeriod=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta'}).format(new Date()).slice(0,7);
function showTaxYear(){
 const el=$('#annual-tax');
 if(!el||!activePay.length)return;
 const key=n=>String(n).trim().toLowerCase().replace(/\s+/g,' ');
 const missing=activePay.filter(i=>!taxRows.some(t=>key(t.name)===key(i.name)&&String(t.tax_year)===payPeriod.slice(0,4)&&t.ptkp));
 el.textContent='Profil PPh 21 '+payPeriod.slice(0,4)+' · '+(missing.length?'Periksa '+missing.map(i=>i.name).join(', '):'PTKP tercatat untuk semua staf aktif');
}
async function showEffectivePay(){
 const el=$('#effective-pay');
 if(!el)return;
 el.hidden=false;
 try{
  const r=await fetch('/finance/payroll/api/defaults?period='+payPeriod,{cache:'no-store'});
  if(!r.ok)throw Error();
  const d=await r.json();activePay=d.items;
  el.innerHTML='<h2>Gaji pokok · '+esc(month(payPeriod))+'</h2><p>'+activePay.length+' staf · '+money(activePay.reduce((n,i)=>n+i.base,0))+' · Sebelum tunjangan dan potongan</p><table><thead><tr><th>Staf</th><th>Gaji pokok</th><th>Sumber</th></tr></thead><tbody>'+activePay.map(i=>'<tr><td>'+esc(i.name)+'</td><td>'+money(i.base)+'</td><td>'+esc(i.program)+'</td></tr>').join('')+'</tbody></table><p id="annual-tax"></p>';
  showTaxYear();
 }catch{el.textContent='Ketentuan gaji periode ini belum dapat diverifikasi.'}
}
async function loadTaxProfiles(){
 const r=await fetch(taxApi,{cache:'no-store'}),data=await r.json();
 if(!r.ok)throw Error(data.error);
 taxRows=data.rows;showTaxYear();
 taxForm.hidden=!data.director;
 $('#tax-profiles').innerHTML=taxRows.length?'<table><thead><tr><th>Nama</th><th>Tahun</th><th>Status</th><th>Tanggungan</th><th>PTKP</th></tr></thead><tbody>'+taxRows.map((row,index)=>'<tr><td>'+(data.director?'<button type="button" data-tax-row="'+index+'">'+esc(row.name)+'</button>':esc(row.name))+'</td><td>'+esc(row.tax_year)+'</td><td>'+(row.married?'Menikah':'Belum menikah')+'</td><td>'+esc(row.dependents??'Belum diketahui')+'</td><td>'+esc(row.ptkp??'Belum terverifikasi')+'</td></tr>').join('')+'</tbody></table>':'<p>Belum ada profil pajak yang tercatat.</p>';
}
$('#tax-profiles').onclick=e=>{
 const button=e.target.closest('[data-tax-row]');
 if(!button)return;
 const row=taxRows[Number(button.dataset.taxRow)];
 for(const [key,value] of Object.entries({name:row.name,year:row.tax_year,married:row.married,dependents:row.dependents,ptkp:row.ptkp}))taxForm.elements[key].value=value??'';
};
taxForm.onsubmit=async e=>{
 e.preventDefault();
 const f=new FormData(taxForm),button=taxForm.querySelector('button');
 button.disabled=true;
 try{
  const r=await fetch(taxApi,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:f.get('name'),year:Number(f.get('year')),married:f.get('married')==='1',dependents:f.get('dependents')===''?null:Number(f.get('dependents')),ptkp:f.get('ptkp')||null})});
  const data=await r.json();
  if(!r.ok)throw Error(data.error);
  await loadTaxProfiles();
  taxMessage.textContent='Profil pajak tersimpan.';
 }catch(error){taxMessage.textContent=error.message;}finally{button.disabled=false;}
};
loadTaxProfiles().catch(error=>{taxMessage.textContent=error.message;});
