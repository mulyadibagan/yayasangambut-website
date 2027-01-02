import {invoiceFormat,invoiceInstallment,invoiceMinor,invoiceFinalBalance} from './invoice-money.js';
const $=s=>document.querySelector(s),form=$('#invoice-form'),base='/finance/invoices/api',money=(n,currency='IDR')=>invoiceFormat(n,currency,'id-ID',true),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const keys=['currency','language','date','customer','customer_code','customer_address','contract_ref','contract_amount','percentage','billing_basis','actual_expenditure','prior_payments','description','tax_status','tax_mode','vat','withholding','tax_note','npwp','organization_address','organization_contact','bank','bank_address','swift','account','account_name','notes','design_reviewed','number_reviewed'],numbers=new Set(['contract_amount','actual_expenditure','prior_payments','percentage','vat','withholding']);
let current=null,state=null,dirty=false,busy=false,token=crypto.randomUUID(),pdfOpened=false,reviewedMode=null;
const notice=(m,error=false)=>{$('#notice').textContent=m;$('#notice').classList.toggle('error',error);};
async function api(path='',method='GET',data){const r=await fetch(base+path,{method,headers:{'Content-Type':'application/json'},...(data?{body:JSON.stringify(data)}:{})});const j=await r.json();if(!r.ok)throw Error(j.error||'Permintaan gagal.');return j;}
const label={draft:'Draf',issued:'Final',cancelled:'Dibatalkan'};
function lock(){const edit=!current||current.status==='draft';form.querySelectorAll('input,textarea,select').forEach(i=>i.disabled=busy||!edit);form.elements.number.disabled=busy||!!current;form.elements.customer_code.disabled=busy||!!current;$('#reviewed').disabled=busy||!pdfOpened;document.querySelectorAll('button').forEach(b=>b.disabled=busy);$('#issue').disabled=busy||!current;$('#issue').textContent=current?.issues.length?'Periksa kelengkapan & terbitkan':'Terbitkan final';$('#file').disabled=busy||!current||!edit;}
async function run(fn){if(busy)return;busy=true;lock();notice('');try{await fn();}catch(e){notice(e.message,true);}finally{busy=false;lock();}}
function list(){ $('#list').innerHTML=state.invoices.length?state.invoices.map(r=>`<button class="request" type="button" data-id="${r.id}" aria-current="${current?.id===r.id}"><strong>${esc(r.number)}</strong><small>${esc(r.customer)}<br>${money(r.total,r.currency)}</small><span class="badge" data-status="${r.status==='issued'?'approved':r.status}">${label[r.status]}</span></button>`).join(''):'<p class="muted">Belum ada invoice tersimpan.</p>';}
async function load(){state=await api();list();}
function suggest(){if(current)return;const y=Number(form.elements.date.value.slice(0,4));if(!y)return;const n=(state.sequences.find(s=>s.year===y)?.last_no||0)+1;form.elements.number.value=n+'/YG-'+form.elements.customer_code.value.toUpperCase()+'/'+String(y).slice(-2);}
function amounts(){
 const {currency,contract_amount,percentage,billing_basis,actual_expenditure,prior_payments}=form.elements;
 const code=currency.value||'IDR', activity=billing_basis.value==='activity_balance', final=activity||billing_basis.value==='final_balance';
 for(const field of [contract_amount,form.elements.contract_ref])field.closest('label').hidden=activity;
 contract_amount.required=!activity;
 prior_payments.closest('label').firstChild.textContent=activity?'Uang muka diterima':'Pembayaran sebelumnya';
 $('#contract-help').hidden=activity;
 $('#activity-help').hidden=!activity;
 const purpose=$('#purpose');
 purpose.querySelector('[value=contract]').disabled=activity;
 if(activity)purpose.value='other';
 $('#installment-fields').hidden=final;
 $('#final-balance-fields').hidden=!final;
 $('#base-label').textContent=final?'Saldo akhir':'Nilai termin';
 percentage.required=!final;
 actual_expenditure.required=prior_payments.required=final;
 for(const input of [contract_amount,actual_expenditure,prior_payments]) input.step=code==='IDR'?'1':'0.01';
 try{
 let a;
 if(activity){
  a=invoiceMinor(actual_expenditure.valueAsNumber,code)-invoiceMinor(prior_payments.valueAsNumber,code);
  if(a<=0)throw Error('Saldo kegiatan harus positif.');
 }else a=final?invoiceFinalBalance(Number(contract_amount.value),Number(actual_expenditure.value),Number(prior_payments.value),code):invoiceInstallment(Number(contract_amount.value),Number(percentage.value),code);$('#amount').textContent=money(a,code);$('#total').textContent=money(a+(form.elements.tax_mode.value==='added'?invoiceMinor(Number(form.elements.vat.value),code):0)-invoiceMinor(Number(form.elements.withholding.value),code),code);}catch{$('#amount').textContent='-';$('#total').textContent='-';}}
function previewLink(){if(!current)return;$('#pdf').href='/finance/invoices/print/'+current.id+'?version='+current.version+(current.status==='issued'?'&choose=1':'&signature='+$('#signature-mode').value);}
function pekanbaruBank(){return {
  account_name:'YAYASAN GAMBUT',account:state.businessAccount,bank:'PT Bank Mandiri (Persero) Tbk - KCP Pekanbaru Nangka (10803)',
  bank_address:'Komplek Paninsula, Jl. Tuanku Tambusai No. 18, Marpoyan Damai, Pekanbaru, Riau 28282, Indonesia',swift:'BMRIIDJA'};}
function bankChoices(edit){
 let box=document.getElementById('bank-choices');
 if(box)box.remove();
 if(!edit||!state.businessAccount)return;
 box=document.createElement('div');box.id='bank-choices';
 const options=[['Mandiri Bintaro',{...state.seed,swift:state.seed.swift==='BMRIIDJAXXX'?'BMRIIDJA':state.seed.swift}],['Mandiri Pekanbaru Nangka',pekanbaruBank()]];
 for(const [name,bank] of options){
  if(!bank.account)continue;
  const button=document.createElement('button');button.type='button';button.textContent=name+' · '+bank.account.slice(-4);
  button.onclick=()=>{
   for(const k of ['account_name','account','bank','bank_address','swift'])form.elements[k].value=bank[k]||'';
   form.elements.account.dispatchEvent(new Event('input',{bubbles:true}));
  };
  box.append(button);
 }
 form.elements.account_name.parentElement.before(box);
}
function render(r,data=state.seed){current=r;dirty=false;pdfOpened=false;reviewedMode=null;$('#reviewed').checked=false;$('#empty').hidden=true;form.hidden=false;const d=r?.data||{...data,swift:data.swift==='BMRIIDJAXXX'?'BMRIIDJA':data.swift};form.reset();$('#signature-mode').value=r?.data.signature_mode||(state.director?'with':'without');$('#signature-mode').querySelector('[value=with]').disabled=!state.director;for(const k of keys){const el=form.elements[k];if(['design_reviewed','number_reviewed'].includes(k))el.checked=!!d[k];else el.value=d[k]??(k==='language'?'id':k==='currency'?'IDR':k==='billing_basis'?'installment':'');}form.elements.number.value=r?.number||data.number||'';$('#title').textContent=r?r.number:'Invoice baru';$('#status').textContent=label[r?.status||'draft'];$('#status').dataset.status=r?.status==='issued'?'approved':r?.status||'draft';$('#meta').textContent=r?'Versi '+r.version+' · '+r.data.customer+' · '+new Date(r.updated_at).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})+' WIB':'Nomor akan dikunci saat draf disimpan pertama kali.';
 const edit=!r||r.status==='draft';bankChoices(edit);$('#save').hidden=!edit;$('#cancel').hidden=!r||!edit;$('#upload-box').hidden=!edit;$('#issue').hidden=!r||!edit||!state.director;$('#review-label').hidden=!r||!edit||!state.director;$('#pdf').hidden=!r||r.status==='cancelled';$('#pdf').href=r?'/finance/invoices/print/'+r.id+'?version='+r.version+(r.status==='issued'?'&choose=1':''):'#';$('#files').innerHTML=r?.files.length?r.files.map(f=>`<div class="file"><a href="${base}/${r.id}/files/${f.id}">${esc(f.filename)}</a><small>${{contract:'Kontrak / PO',tax:'Perpajakan',other:'Dokumen lain'}[f.purpose]} · ${Math.ceil(f.size/1024)} KB</small></div>`).join(''):'<p class="muted">Belum ada lampiran.</p>';
 $('#issues').innerHTML=r?(r.issues.length?r.issues.map(i=>{const field=i.includes('nomor dengan')?'number_reviewed':i.includes('alamat pelanggan')?'customer_address':i.includes('kontrak/PO')?'file':i.includes('pajak')||i.includes('NPWP')?'tax_status':i.includes('kop YG')?'organization_address':i.includes('bank')?'bank':'design_reviewed';return '<li><a href="#invoice-form" data-fix="'+field+'">'+esc(i)+'</a></li>';}).join(''):'<li>Data dan dokumen pemeriksaan lengkap. Tinjau PDF sebelum final.</li>'):'<li>Simpan draf untuk memeriksa nomor dan kelengkapan dokumen.</li>';$('#events').innerHTML=r?r.events.map(e=>`<p><strong>${{created:'Draf dibuat',updated:'Draf diperbarui',attached:'Dokumen dilampirkan',issued:'Diterbitkan final',cancelled:'Draf dibatalkan'}[e.action]}</strong><br><small>${esc(e.actor)} · Versi ${e.version} · ${esc(e.created_at)}</small></p>`).join(''):'';$('#history').hidden=!r;const drive=r?.drive;$('#drive-archive').hidden=!drive?.enabled||r?.status!=='issued';$('#drive-link').hidden=!drive?.url;$('#drive-link').href=drive?.url||'#';$('#drive-status').textContent=drive?.status==='archived'?'Tersimpan di Drive kerja'+(drive.archived_at?' · '+new Date(drive.archived_at).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})+' WIB':''):drive?.error||'Menunggu pengarsipan. Arsip PDF asli tetap tersedia di YG Finance.';$('#drive-sync').textContent=drive?.status==='archived'?'Periksa arsip Drive':'Arsipkan / coba ulang';previewLink();amounts();list();lock();}
function leave(){return !dirty||confirm('Tinggalkan perubahan invoice yang belum disimpan?');}
$('#new').onclick=()=>{if(!leave())return;token=crypto.randomUUID();render(null,{...state.seed,...(state.businessAccount?pekanbaruBank():{}),number:'',customer:'',customer_code:'YG',contract_amount:0,percentage:100,description:'',date:new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Jakarta'})});suggest();};
$('#list').onclick=e=>{const b=e.target.closest('[data-id]');if(b&&leave())run(async()=>render(await api('/'+b.dataset.id)));};$('#reload').onclick=()=>run(async()=>{if(!leave())return;await load();if(current)render(await api('/'+current.id));});
form.addEventListener('input',e=>{if(e.target.id==='signature-mode'||e.target.id==='reviewed'||e.target.id==='file'||e.target.id==='purpose')return;dirty=true;pdfOpened=false;reviewedMode=null;$('#reviewed').checked=false;amounts();lock();});form.elements.language.addEventListener('change',()=>{const descriptions={id:'Tagihan pembayaran termin kontrak PT Riau Andalan Pulp and Paper.',en:'Contract instalment payment to Yayasan Gambut from PT Riau Andalan Pulp and Paper.'};if(Object.values(descriptions).includes(form.elements.description.value))form.elements.description.value=descriptions[form.elements.language.value];});form.elements.date.addEventListener('change',suggest);form.elements.customer_code.addEventListener('input',suggest);
form.onsubmit=e=>{e.preventDefault();run(async()=>{const b=Object.fromEntries(keys.map(k=>[k,['design_reviewed','number_reviewed'].includes(k)?form.elements[k].checked:numbers.has(k)?Number(form.elements[k].value):form.elements[k].value]));b.number=form.elements.number.value;if(current)b.version=current.version;else b.request_id=token;const r=await api(current?'/'+current.id:'',current?'PUT':'POST',b);await load();render(r);history.replaceState(null,'','/finance/invoices?id='+r.id);notice('Draf invoice tersimpan. Belum diterbitkan, dikirim, atau dibayar.');});};
$('#issues').onclick=e=>{const a=e.target.closest('[data-fix]');if(a){e.preventDefault();const input=form.elements[a.dataset.fix]||document.getElementById(a.dataset.fix);input.scrollIntoView({behavior:'smooth',block:'center'});input.focus({preventScroll:true});}};
$('#signature-mode').onchange=()=>{pdfOpened=false;reviewedMode=null;$('#reviewed').checked=false;previewLink();lock();};
$('#pdf').onclick=e=>{if(dirty){e.preventDefault();return notice('Simpan perubahan draf terlebih dahulu agar PDF sesuai versi terbaru.',true);}pdfOpened=true;reviewedMode=$('#signature-mode').value;lock();};$('#reviewed').onchange=lock;
$('#issue').onclick=()=>run(async()=>{if(dirty)throw Error('Simpan draf terlebih dahulu, lalu buka pratinjau terbaru.');if(current.issues.length){$('#issues').scrollIntoView({behavior:'smooth',block:'center'});throw Error('Belum dapat diterbitkan: '+current.issues.join(' '));}if(!pdfOpened||!$('#reviewed').checked||reviewedMode!==$('#signature-mode').value)throw Error('Buka pratinjau dengan pilihan TTD ini, lalu centang konfirmasi pemeriksaan.');if(!confirm('Terbitkan invoice '+current.number+' sebagai final? Rincian akan dikunci. Ini tidak mengirim email atau mencatat pembayaran.'))return;const r=await api('/'+current.id+'/issue','POST',{version:current.version,reviewed_version:current.version,signature_mode:$('#signature-mode').value,reviewed_signature_mode:reviewedMode});await load();render(r);notice('Invoice final tersimpan. Belum dinyatakan terkirim atau dibayar.');});
$('#cancel').onclick=()=>run(async()=>{const reason=prompt('Alasan pembatalan draf:');if(!reason)return;if(!confirm('Batalkan draf ini? Nomornya tetap tercatat dan tidak dapat dipakai ulang.'))return;const r=await api('/'+current.id+'/cancel','POST',{version:current.version,reason});await load();render(r);notice('Draf dibatalkan. Nomor tetap disimpan dalam register.');});
$('#file').onchange=()=>run(async()=>{const file=$('#file').files[0];if(!file)return;if(dirty)throw Error('Simpan perubahan draf sebelum melampirkan dokumen.');if(file.size>5*1024*1024)throw Error('Maksimal 5 MB per berkas.');const r=await fetch(base+'/'+current.id+'/files',{method:'POST',headers:{'Content-Type':file.type,'X-Filename':encodeURIComponent(file.name),'X-Purpose':$('#purpose').value,'X-Version':String(current.version)},body:file});const j=await r.json();if(!r.ok)throw Error(j.error);await load();render(j);notice('Lampiran tersimpan secara privat.');});
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
run(async()=>{await load();const id=new URLSearchParams(location.search).get('id');if(id)render(await api('/'+encodeURIComponent(id)));});

$('#drive-sync').onclick=()=>run(async()=>{const r=await api('/'+current.id+'/drive','POST',{});render(r);notice('PDF bertanda tangan elektronik sudah tersimpan di Drive kerja.');});
