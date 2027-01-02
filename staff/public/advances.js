import {pjumChoices,pjumReadiness,pjumEmailDraft} from '/pjum-options.js';
import {pjumRegister} from '/pjum-register.js';
const $=s=>document.querySelector(s),api='/finance/advances/api';
let integratedAdvances=[], integratedPjum=null;
let pjumOptions=[],pjumSelection=null,pjumArchive=[];
let me,rows=[],current=null,busy=false,dirty=false;
const labels={draft:'Draf UM',returned:'UM dikembalikan',submitted:'Pemeriksaan Keuangan',checked:'Persetujuan Direktur',approved:'Siap dicairkan',disbursed:'Menunggu PJUM',pjum_draft:'Draf PJUM',pjum_returned:'PJUM dikembalikan',pjum_submitted:'Pemeriksaan PJUM',pjum_checked:'Menunggu Persetujuan',settlement:'Penyelesaian selisih',closed:'Selesai',cancelled:'Dibatalkan'};
const money=n=>n===null?'Belum tersedia':new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(n||0);
const date=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Jakarta'});
function el(tag,text,attrs={}){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;Object.assign(e,attrs);return e;}
function notice(s){$('#notice').textContent=s;}
async function request(path='',method='GET',data){const response=await fetch(api+path,{method,...(method==='GET'?{cache:'no-store',signal:globalThis.AbortSignal?.timeout?.(45000)}:{}),headers:data?{'Content-Type':'application/json'}:{},...(data?{body:JSON.stringify(data)}:{})});const out=await response.json();if(!response.ok)throw Object.assign(Error(out.error||'Permintaan belum dapat diproses.'),{status:response.status});if(method!=='GET')umChannel?.postMessage('changed');return out;}
async function run(fn){if(busy)return;busy=true;document.querySelectorAll('button').forEach(b=>b.disabled=true);notice('');try{await fn();}catch(e){notice(e.message);}finally{busy=false;if(repeatSync)queueMicrotask(syncVisibleUm);document.querySelectorAll('button').forEach(b=>b.disabled=false);if(current)permissions();const send=$('#send-pjum');if(send)send.disabled=busy||pjumReadiness(current,date()).blocked||dirty||!$('#preview-confirmed')?.checked;}}
function own(){return current?.creator===me.id;}
function editable(){return !current||own()&&['draft','returned'].includes(current.status);}
function reportEditable(){return current&&own()&&['disbursed','pjum_draft','pjum_returned'].includes(current.status);}
function renderUmSummary(archiveQueue){
 const project=$('#overview-project');
 const stages=[['submitted','Menunggu pemeriksaan'],['checked','Menunggu persetujuan UM'],['approved','Siap dicairkan']];
 const scoped=rows.filter(row=>!project.value||row.payload.project_id===project.value);
 const groups=stages.map(([status,label])=>({status,label,rows:scoped.filter(row=>row.status===status)}));
 const sum=records=>records.reduce((total,row)=>total+Number(row.total),0);
 const pending=groups.flatMap(group=>group.rows);
 const summary=$('#summary');
 const processButton=$('#view-pjum-process');
 if(processButton)processButton.textContent=pjumQueueLabel([...scoped,...archiveQueue],linkedPjumEmails());
 const combined=el('article','Total UM dalam proses');
 combined.append(el('strong',money(sum(pending))),el('small',pending.length+' UM · '+(project.value?project.selectedOptions[0].textContent:'Semua proyek')));
 summary.replaceChildren(combined);
 for(const group of groups){
  const card=el('article',group.label);
  const button=el('button','Lihat '+group.rows.length+' UM',{type:'button',className:'quiet',ariaLabel:'Lihat UM: '+group.label});
  button.onclick=()=>{
   listScope='um';
   setMode(false);
   $('#search').value='';
   $('#filter').value=group.status;
   list();
   $('#filter').focus();
  };
  card.append(el('strong',money(sum(group.rows))),button);
  summary.append(card);
 }
}
function pjumQueueLabel(records,mailLinked){
 const active=records.filter(row=>pjumProcessStatuses.has(row.status));
 const waiting=active.filter(row=>['disbursed','pjum_draft'].includes(row.status)&&(row.integrated||!mailLinked.has(row.legacy_id||'UM-WORKFLOW-'+row.id))).length;
 const drafts=active.filter(row=>row.status==='pjum_draft'&&(row.integrated||!mailLinked.has(row.legacy_id||'UM-WORKFLOW-'+row.id))).length;
 const other=active.length-waiting;
 if(drafts)return 'Menunggu laporan PJUM ('+waiting+', termasuk '+drafts+' draf)'+(other?' · Dalam proses ('+other+')':'');
 if(!waiting)return other?'PJUM dalam proses ('+other+')':'Antrean PJUM (0)';
 if(!other)return 'Menunggu laporan PJUM ('+waiting+')';
 return 'PJUM · Belum dilaporkan ('+waiting+') · Dalam proses ('+other+')';
}
function linkedPjumEmails(){
 return new Set(integratedAdvances.filter(x=>x.request.emailEvidence).map(x=>x.request.id));
}
const pjumProcessStatuses=new Set(['disbursed','pjum_draft','pjum_returned','pjum_submitted','pjum_checked','settlement']);
const umListStatuses=new Set([...Object.keys(labels),'archive','unreported']);
let listScope='um';
function showRequestList(scope){
 listScope=scope;
 $('#filter').value='';
 setMode(false);
 list();
}
function appendWorkbookLinks(box,row){
 for(const [kind,file] of Object.entries(row.workbooks||{})){
  box.append(el('a',(file.download?'Unduh':'Buka')+' Excel '+kind.toUpperCase(),{href:file.url,target:'_blank',rel:'noopener noreferrer',className:'secondary'}));
 }
}

function emailReviewForm(item,um,projectId){
 const open=el('button','Catat UM email untuk pemeriksaan',{type:'button',className:'secondary'});
 item.append(open);
 open.onclick=()=>{
  open.remove();
  const form=el('form'),select=el('select',undefined,{name:'project_id',required:true});
  select.append(el('option','Pilih proyek',{value:''}));
  for(const p of projects.filter(p=>!p.closed))select.append(el('option',p.name,{value:p.id,selected:p.id===projectId}));
  form.append(el('p','Pengaju sesuai arsip · '+um.submitter),select);
  for(const [name,title,type,value] of [
   ['email','Email pengaju','email',''],['number','Nomor UM asli','text',um.number.includes('/')?um.number:''],
   ['total','Jumlah UM (Rp)','number',um.amount?um.amount/100:''],['submitted','Tanggal UM','date',''],
   ['start','Awal periode','date',''],['end','Akhir periode','date','']]){
    const label=el('label',title),field=el('input',undefined,{name,type,value,required:true});
    if(type==='number')field.min=1;
    label.append(field);form.append(label);
  }
  const label=el('label',' Saya sudah mencocokkan dokumen dan mutasi. UM ini belum cair.');
  label.prepend(el('input',undefined,{type:'checkbox',required:true}));
  const message=el('p','',{role:'status'});
  form.append(label,el('button','Masukkan ke pemeriksaan Bu Riena',{type:'submit'}),message);
  form.onsubmit=e=>{e.preventDefault();run(async()=>{
   const data=Object.fromEntries(new FormData(form));
   try{
    await request('/email-review','POST',{...data,total:Number(data.total),id:um.id});
    form.remove();await reload();notice('UM email tercatat untuk pemeriksaan Bu Riena.');
   }catch(error){message.textContent=error.message;}
  });};
  item.append(form);
 };
}
function archiveLink(box,label,value){
 try{
  const url=new URL(value);
  if(url.protocol==='https:'&&['drive.google.com','docs.google.com','mail.google.com'].includes(url.hostname)){
   box.append(el('a',label,{href:url.href,target:'_blank',rel:'noopener noreferrer',className:'secondary'}));
   return true;
  }
 }catch{}
 return false;
}
$('#document-archive').ontoggle=()=>run(async()=>{
 const panel=$('#document-archive'),box=$('#document-archive-list');
 if(!panel.open)return;
 const records=(await request('/document-archive')).filter(r=>!integratedPjum||r.type!=='PJUM');
 box.replaceChildren();
 for(const r of records){
  const card=el('article',undefined,{className:'submitted-pjum-card'});
  card.append(el('strong',[r.type,r.number,r.title].filter(Boolean).join(' · ')));
  const linked=archiveLink(card,/\.xls[xm]?$/i.test(r.name||'')?'Buka Excel '+r.type:'Buka dokumen '+r.type,r.document);
  if(!linked)card.append(el('small','Tautan file belum tercatat.'));
  archiveLink(card,'Folder arsip',r.folder);
  if(/^[a-f0-9]{12,32}$/i.test(r.email||''))archiveLink(card,'Buka email pengajuan','https://mail.google.com/mail/u/0/#all/'+r.email);
  box.append(card);
 }
 if(!records.length)box.append(el('p','Belum ada dokumen arsip.'));
});
function list(){
 const inUm=listScope==='um';
 const allowed=inUm?umListStatuses:pjumProcessStatuses;
 const filter=$('#filter');
 for(const [value,label] of Object.entries({...labels,archive:'Arsip UM',unreported:'Sudah cair · PJUM belum dilaporkan'})){
  if(![...filter.options].some(option=>option.value===value))filter.append(el('option',label,{value}));
 }
 for(const option of filter.options)option.hidden=!!option.value&&!allowed.has(option.value);
 const term=$('#search').value.toLowerCase(),status=filter.value,project=$('#overview-project').value,out=$('#requests');
 const visibleQueue=[];
 $('#request-list-title').textContent=inUm?'Daftar pengajuan UM':'Antrean PJUM';
 out.replaceChildren();
 const numberKey=value=>String(value??'').trim().toLowerCase().replace(/\s+/g,'');
 const key=(projectId,number)=>projectId+'|'+numberKey(number);
 const native=new Set(rows.filter(row=>row.number&&row.status!=='cancelled').map(row=>key(row.payload.project_id,row.number)+'|'+Math.round(row.total*100)));
 const matches=(projectId,fields)=> (!project||project===projectId)&&fields.join(' ').toLowerCase().includes(term);
 const mailLinked=linkedPjumEmails();
 const needsReport=row=>['disbursed','pjum_draft'].includes(row.status)&&(row.integrated||!mailLinked.has(row.legacy_id||'UM-WORKFLOW-'+row.id));
 const unreported=request=>request.paid&&request.amount>0&&reportingBucket(request)==='missing';
 for(const row of rows){
  const missing=needsReport(row);
  if(!allowed.has(row.status)||status&&(status==='unreported'?!missing:row.status!==status)||!matches(row.payload.project_id,[row.number,row.payload.activity,row.payload.project,row.creator_name]))continue;
  if(!inUm)visibleQueue.push(row);
  const b=el('button',row.payload.activity,{className:'record'+(current?.id===row.id?' active':'')});
  b.append(el('small',row.number+' · '+row.creator_name),el('small',(missing&&row.status==='disbursed'?'Sudah cair · PJUM belum dilaporkan':labels[row.status])+' · '+money(row.total)));
  b.onclick=()=>run(async()=>{if(dirty&&!confirm('Ada perubahan yang belum disimpan. Buka pengajuan lain?'))return;current=await request('/'+row.id);dirty=false;render();});
  out.append(b);
  appendWorkbookLinks(out,row);
  if(inUm){
   const sources=integratedAdvances.filter(({projectId,request:um})=>um.workbook&&
    (row.legacy_id===um.id||um.url==='/finance/advances?id='+row.id||
     key(projectId,um.number)===key(row.payload.project_id,row.number)&&um.amount===Math.round(row.total*100)));
   if(sources.length===1){
    const source=sources[0].request;
    if(!row.workbooks?.um)archiveLink(out,'Buka Excel UM',source.workbook);
    archiveLink(out,'Cetak PDF UM',source.printPdf);
   }
  }
 }
 const archiveQueue=[];

 for(const {projectId,request:um} of integratedAdvances){
  if(native.has(key(projectId,um.number)+'|'+um.amount)||rows.some(row=>row.status!=='cancelled'&&(row.legacy_id===um.id||um.id==='UM-WORKFLOW-'+row.id||um.url==='/finance/advances?id='+row.id)))continue;
  const missing=unreported(um),bucket=reportingBucket(um),completed=um.paid&&bucket==='complete';
  const active=um.paid&&um.amount>0&&!completed;
  const state=completed?'closed':missing?(um.draft>0||um.reportingStatus==='Draf PJUM'?'pjum_draft':'disbursed'):
   active?(awaitingApproval(um)?'pjum_checked':um.reports.some(p=>p.status==='Perlu Revisi')?'pjum_returned':'pjum_submitted'):'archive';
  const archived={status:state,id:'archive:'+um.id,legacy_id:um.id,integrated:true};
  if(active&&(!project||project===projectId))archiveQueue.push(archived);
  if(!inUm&&!active)continue;
  if(status&&(status==='unreported'?!missing:state!==status)||!matches(projectId,[um.number,um.title,projectId,um.submitter]))continue;
  if(!inUm)visibleQueue.push(archived);
  const item=el('article',undefined,{className:'record'});
  const evidence=um.emailEvidence;
  if(evidence){
   item.append(el('strong',um.title),el('small',um.number+' · '+(um.submitter||projectId)),
    el('small','PJUM dikirim via email · '+money(evidence.covered)+' · Realisasi '+money(evidence.actual)),
    el('a','Lihat email PJUM',{href:'https://mail.google.com/mail/u/0/#all/'+evidence.message,target:'_blank',rel:'noopener'}));
   const doc=evidence.driveReport;
   if(doc){
    item.append(el('small',doc.submitter+' · '+doc.title+' · '+money(doc.amount)));
    archiveLink(item,'Lihat PJUM Drive · '+doc.number,doc.url);
   }
   if(evidence.remaining)item.append(el('small','Komponen lain perlu diperiksa terpisah · '+money(evidence.remaining)));
  }else item.append(el('strong',um.title),el('small',um.number+' · '+(um.submitter||projectId)),el('small',
   (completed?'Selesai':state==='pjum_draft'?'Draf PJUM':missing?'Sudah cair · PJUM belum dilaporkan':um.reportingStatus||um.status)+' · '+money(um.amount/100)));
  if(!archiveLink(item,'Buka Excel UM',um.workbook)&&um.url)
   item.append(el('a','Buka dokumen UM',{href:um.url,target:'_blank',rel:'noopener'}));
  archiveLink(item,'Cetak PDF UM',um.printPdf);
  if(me.director&&!um.paid&&!um.reports.length&&um.submitter&&(um.workbook||um.url))emailReviewForm(item,um,projectId);
  out.append(item);
 }
 if(!out.children.length)out.append(el('p','Belum ada pengajuan sesuai filter.'));
 if(!inUm)$('#request-list-title').textContent=pjumQueueLabel(visibleQueue,mailLinked);
 renderUmSummary(archiveQueue);
 if(inUm){
  const nativeMissing=rows.filter(row=>needsReport(row)&&(!project||row.payload.project_id===project)).length;
  const archivedMissing=archiveQueue.filter(needsReport).length;
  const card=el('article','Sudah cair, PJUM belum dilaporkan');
  card.append(el('strong',nativeMissing+archivedMissing));
  const linked=integratedAdvances.filter(x=>(!project||project===x.projectId)&&x.request.emailEvidence);
  if(linked.length)card.append(el('small',linked.length+' arsip memiliki PJUM email'));
  const remaining=linked.reduce((sum,x)=>sum+x.request.emailEvidence.remaining,0);
  if(remaining)card.append(el('small','Periksa komponen terpisah '+money(remaining)));
  $('#summary').append(card);
 }
}
function addItem(target,row={},report=false){const tr=el('tr');tr.append(el('td'));const fields=report?['receipt_no','date','description','quantity','unit','times','days','rate']:['activity_code','description','quantity','unit','times','days','rate'];for(const key of fields){const td=el('td'),numeric=['quantity','days','times','rate'].includes(key),input=el('input',undefined,{type:key==='date'?'date':numeric?'number':'text',required:!['activity_code'].includes(key),value:row[key]??(key==='activity_code'?$('#activity-choice').value:undefined)??({date:date(),quantity:1,times:1,days:1,rate:0,unit:'unit'}[key]||'')});input.dataset.key=key;input.setAttribute('aria-label',key+' '+(document.querySelector(target).children.length+1));if(numeric){input.min=key==='rate'&&report?'0':key==='quantity'?'0.01':'1';input.step=key==='quantity'?'0.01':'1';}else if(key!=='date')input.maxLength=key==='description'?500:60;input.oninput=()=>{dirty=true;totals();};td.append(input);
 if(!report&&(key==='times'||key==='days')){
  const label=el('small',key==='times'?row.frequencyUnit||'':row.durationUnit||'hari');
  label.dataset.budgetUnit=key;
  td.append(label);
 }
 if(report&&key==='description'){const recipient=el('input',undefined,{value:row.recipient||'',placeholder:'Nama penerima',maxLength:240});recipient.dataset.key='recipient';recipient.oninput=()=>dirty=true;td.append(recipient);const jpik=current?.payload?.project_id==='JPIK-GCI-2027';
 const activity=jpik?el('select',undefined,{required:true}):el('input',undefined,{type:'hidden',value:row.activity_code||''});
 if(jpik){
  activity.setAttribute('aria-label','Paket RAB PJUM');
  for(const [code,title] of [['','Pilih paket RAB'],['GCI-A','A · Desk research'],['GCI-B','B · Pemantauan lapangan'],['GCI-C','C · Pelaporan dan administrasi']])activity.append(el('option',title,{value:code}));
  activity.value=row.activity_code||'';
  activity.onchange=()=>dirty=true;
 }
 activity.dataset.key='activity_code';td.append(activity);}if(report&&key==='receipt_no'){const select=el('select',undefined,{'aria-label':'Berkas bukti'});select.dataset.key='file_id';select.append(el('option','Pilih bukti',{value:''}),...visibleFiles(current,row.file_id).filter(receiptFile).map(f=>el('option',f.filename,{value:f.id})));select.value=row.file_id||'';select.onchange=()=>dirty=true;const page=el('input',undefined,{type:'number',min:'1',max:'100',step:'1',value:row.page||'',placeholder:'Halaman',required:true});page.dataset.key='page';page.oninput=()=>dirty=true;td.append(select,page);}tr.append(td);}tr.append(el('td','',{className:'subtotal'}));const td=el('td'),remove=el('button','×',{type:'button',className:'quiet',title:'Hapus baris'});remove.onclick=()=>{tr.remove();dirty=true;totals();};td.append(remove);tr.append(td);$(target).append(tr);totals();}
function items(target){return [...$(target).children].map(tr=>Object.fromEntries([...tr.querySelectorAll('input,select')].map(i=>[i.dataset.key,['quantity','days','times','rate','page'].includes(i.dataset.key)?Number(i.value):i.value])));}
function totals(){for(const [target,out] of [['#um-items','#um-total'],['#pjum-items','#pjum-total']]){let sum=0;[...$(target).children].forEach((tr,i)=>{tr.firstChild.textContent=i+1;const vals=Object.fromEntries([...tr.querySelectorAll('input,select')].map(x=>[x.dataset.key,x.value]));const n=Math.round(Number(vals.quantity)*Number(vals.days)*Number(vals.times||1)*Number(vals.rate));tr.querySelector('.subtotal').textContent=money(n);sum+=n||0;});$(out).textContent=money(sum);if(target==='#pjum-items'&&current){const diff=current.total-sum;$('#difference').textContent=diff>0?'Sisa UM yang harus dikembalikan: '+money(diff):diff<0?'Kekurangan pembayaran: '+money(-diff):'Realisasi sama dengan UM yang dicairkan.';}}}
function setMode(pjum){document.body.classList.toggle('pjum-mode',pjum);$('#page-title').textContent=pjum?'Laporkan PJUM':'Pengajuan UM & arsip';$('#page-description').textContent=pjum?'Pilih UM untuk mulai.':'Pantau pencairan dan laporan.';$('#advanced-workspace').open=!pjum;$('#quick-pjum').hidden=!pjum;if(current)permissions();}
$('#manage-advances').onclick=()=>showRequestList('um');
$('#view-pjum-process').onclick=()=>showRequestList('pjum');
function archivePanel(){
 $('#archive-confirm')?.remove();
 if(!current||!me.finance&&!me.director||!['07/YG_PPR/12/26','05/YG_SPMCLS/11/2026','10/YG_ARC3/10/2026'].includes(current.number))return;
 const record=current,path='/'+record.id+'/archive_sign',box=el('section',undefined,{id:'archive-confirm',className:'card'});
 $('#detail').prepend(box);
 function show(state){
  if(!box.isConnected||record!==current)return;
  const title=el('h3','Tanda tangan arsip UM · '+record.number);
  box.replaceChildren(title,el('p','Konfirmasi menggunakan tanggal saat ini. Pencairan dan pembukuan tetap.'));
  if(!state){
   const load=el('button','Periksa arsip dan tanda tangan',{type:'button'});
   load.onclick=()=>run(async()=>show(await request(path)));
   box.append(load);
   return;
  }
  box.append(el('a','Buka Excel di Drive',{href:state.url,target:'_blank',rel:'noopener noreferrer'}));
  if(record.number.startsWith('05/'))box.append(el('p','Pemeriksaan Riena tercantum pada formulir 14 November 2026.'));
  for(const e of state.events)box.append(el('p',(e.role==='check'?'Diperiksa':'Disetujui')+' · '+e.email+' · '+new Date(e.at).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})+' WIB'));
  box.append(el('p',state.pending?'Sinkronisasi Drive belum selesai':state.next?'Menunggu '+(state.next==='check'?'pemeriksaan Riena':'persetujuan Direktur'):'Konfirmasi lengkap · Drive sinkron'));
  if(!state.pending&&!state.canSign)return;
  const label=state.pending?'Sinkronkan kembali ke Drive':state.next==='check'?'Tanda tangani pemeriksaan arsip':'Tanda tangani persetujuan arsip';
  const button=el('button',label,{type:'button'});
  button.onclick=()=>run(async()=>{
   if(current!==record||!box.isConnected)return;
   if(!state.pending&&!confirm(label+' '+record.number+' sebesar '+money(record.total)+' sebagai '+me.email+' dengan waktu sekarang?'))return;
   try{show(await request(path,'POST',{action:state.pending?'sync':state.next,request:record.id,digest:state.digest,confirm:!state.pending}));}
   catch(error){show(null);throw error;}
  });
  box.append(button);
 }
 show(null);
}
function render(){
 if(current?.report&&reportEditable()&&!dirty&&!monitoring.has(current.id)){
  const opened=current;
  setTimeout(()=>{if(current===opened&&!dirty)monitorJob(opened).catch(()=>notice('Progres belum tersedia. Muat ulang untuk melanjutkan.'));},400);
 }
 $('#quick-pjum').hidden=!!current&&['draft','returned','submitted','checked','approved','cancelled'].includes(current.status);$('#empty').hidden=true;$('#detail').hidden=false;const data=current?{...current.payload}:{...me.recipient,project:'',activity:'',location:'',start:date(),end:date(),notes:'',items:[{}]};
 if(current&&editable()&&me.recipient?.account&&['bank','account','account_name'].every(key=>!String(data[key]||'').trim())){
  Object.assign(data,me.recipient);
 }
 $('#number').textContent=current?.number||'NOMOR OTOMATIS SETELAH DRAF DISIMPAN';$('#title').textContent=current?.payload.activity||'Pengajuan UM baru';$('#identity').textContent=(current?.creator_name||me.name)+' · '+(current?.creator_email||me.email);$('#status').textContent=labels[current?.status||'draft'];$('#review-note').hidden=!current?.note;$('#review-note').textContent=current?.note||'';
 $('#steps').textContent='Draf UM → Pemeriksaan Riena → Persetujuan Direktur → Pencairan → PJUM → Pemeriksaan & persetujuan → Penyelesaian';
 for(const name of ['project_id','project','activity','location','start','end','notes','bank','account','account_name'])$('#um-form').elements[name].value=current?.legacy_id&&!current.payload.emailIntake&&['start','end'].includes(name)?'':data[name]||'';$('#um-items').replaceChildren();for(const row of data.items)addItem('#um-items',row);
 $('#pjum-items').replaceChildren();for(const row of current?.report?.items||[])addItem('#pjum-items',row,true);$('#pjum-form').elements.notes.value=current?.report?.notes||'';$('#pjum-form').elements.report_number.value=current?.report?.report_number||'';$('#pjum-form').elements.report_date.value=current?.report?.report_date||date();renderChecks();$('#evidence-reviewed').checked=false;
 $('#files').replaceChildren();for(const file of visibleFiles(current)){const d=el('div',undefined,{className:'file-row'}),a=el('a',file.filename,{href:api+'/'+current.id+'/files/'+file.id,target:'_blank',rel:'noopener'});d.append(a,el('small',({um:'Pengajuan UM',pjum:'Bukti PJUM',payment:'Bukti pencairan',settlement:'Bukti penyelesaian'}[file.purpose])+' · '+file.actor_email));$('#files').append(d);}if(current?.payload.emailIntake)archiveLink($('#files'),'Buka Excel UM dari email',current.payload.emailIntake.document);else if(!current?.files?.length)$('#files').append(el('p','Belum ada lampiran.'));
 archivePanel();
 $('#events').replaceChildren();const eventNames={created:'Draf dibuat',updated:'Draf diperbarui',submit:'UM diajukan',check:'UM diperiksa',approve:'UM disetujui',return:'UM dikembalikan',disburse:'Pencairan dicatat',report:'Draf PJUM disimpan',report_submit:'PJUM dilaporkan',report_check:'PJUM diperiksa',report_approve:'PJUM disetujui',report_return:'PJUM dikembalikan',settle:'Selisih diselesaikan',cancel:'Pengajuan dibatalkan',file_added:'Lampiran ditambahkan',ocr_correction:'Koreksi OCR',receipt_review:'Kuitansi diperiksa pelapor'};
 for(const event of current?.events||[]){const p=el('div',eventNames[event.action]||event.action,{className:'event'});p.append(el('small',event.actor_email+' · '+new Date(event.created_at).toLocaleString('id-ID')));if(event.snapshot.note)p.append(el('p',event.snapshot.note));$('#events').append(p);}
 if(me.finance&&current?.status==='approved'&&!$('#payment-account')){
  const label=el('label','Rekening pencairan UM'),select=el('select',undefined,{id:'payment-account'});
  select.append(new Option('Mandiri Bintaro · 8440','BTR'),new Option('Mandiri Pekanbaru Nangka · 9894','PKU'));
  label.append(select);$('#payment-title').after(label);
 }
 if($('#payment-account'))$('#payment-account').value='BTR';$('#payment-date').value=date();$('#payment-reference').value='';$('#action-note').value='';$('#upload').value='';$('#settlement-amount').value=current?Math.abs(current.total-(current.actual??current.total)):0;totals();permissions();list();refreshPjumChoices();renderPairSummary();renderReviewSummary();
}
function permissions(){
 const edit=editable(),rep=reportEditable(),s=current?.status;$('#um-form').querySelectorAll('input,textarea,button').forEach(e=>e.disabled=!edit);$('#save').hidden=!edit;$('#add-um').hidden=!edit;
 $('#um-context').open=edit||!!current&&new URLSearchParams(location.search).get('id')===current.id&&listScope==='um';$('#pair-form').hidden=!!current&&!rep;$('#upload-box').hidden=rep;
 $('#pjum-section').hidden=!current||!['disbursed','pjum_draft','pjum_returned','pjum_submitted','pjum_checked','settlement','closed'].includes(s);$('#pjum-form').querySelectorAll('input,textarea,button,select').forEach(e=>e.disabled=!rep);$('#save-pjum').hidden=!rep;$('#excel-import-box').hidden=!rep;$('#scan-receipts').hidden=!(rep||me.finance&&s==='pjum_submitted');$('#evidence-review-label').hidden=!(me.finance&&s==='pjum_submitted');$('#add-pjum').hidden=!rep;
 const purposes=[];if(rep&&current.total>(current.actual??current.total))purposes.push(['settlement','Bukti transfer pengembalian sisa UM (JPEG)']);if(current&&(edit||own()&&s==='submitted'))purposes.push(['um','Dokumen UM']);if(rep)purposes.push(['pjum','Bukti PJUM']);if(me.finance&&s==='approved')purposes.push(['payment','Bukti pencairan']);if(me.finance&&s==='settlement')purposes.push(['settlement','Bukti penyelesaian']);$('#purpose').replaceChildren(...purposes.map(([v,t])=>el('option',t,{value:v})));$('#upload-box').hidden=!purposes.length;
 $('#review').hidden=!((me.finance&&['submitted','pjum_submitted'].includes(s))||(me.director&&['checked','pjum_checked'].includes(s)));$('#payment').hidden=!(me.finance&&['approved','settlement'].includes(s));if($('#payment-account'))$('#payment-account').parentElement.hidden=s!=='approved';$('#payment-title').textContent=s==='settlement'?(current.total>current.actual?'Catat pengembalian sisa UM':'Catat pelunasan kekurangan'):'Catat pencairan '+money(current?.total);$('#settlement-amount-label').hidden=s!=='settlement';
 $('#actions').replaceChildren();const add=(action,label)=>{const b=el('button',label);b.onclick=()=>run(()=>act(action));$('#actions').append(b);};
 if(current&&own()){if(['draft','returned'].includes(s)){add('submit','Ajukan UM');add('cancel','Batalkan draf');}if(s==='pjum_draft'&&!document.body.classList.contains('pjum-mode')){addReportSource($('#actions'));add('report_submit','Kirim PJUM ke Riena');}}
 if(own()&&s==='submitted'){
  const rename=el('button','Perbaiki nama kegiatan',{type:'button',className:'secondary'});
  rename.onclick=()=>{if($('#title-correction'))return;const box=el('div',undefined,{id:'title-correction'}),label=el('label','Nama kegiatan sesuai ToR'),input=el('input',undefined,{type:'text',maxLength:500,ariaLabel:'Nama kegiatan sesuai ToR'}),save=el('button','Simpan nama kegiatan',{type:'button'});input.value=current.payload.activity;label.append(input);save.onclick=()=>run(async()=>{current=await request('/'+current.id+'/title','POST',{version:current.version,activity:input.value});await reload();render();notice('Nama kegiatan diperbarui. Anggaran dan tahap pemeriksaan tetap.');});box.append(label,save);$('#actions').append(box);input.focus();};$('#actions').append(rename);
 }
 if(own()&&s==='submitted')$('#actions').append(el('a','Buka draf email ke Finance',{href:umReviewDraft(current),target:'_blank',rel:'noopener',className:'secondary'}));
 if(current?.report&&(me.finance||me.director)&&['pjum_checked','settlement','closed'].includes(s)){
  const sync=el('button','Sinkronkan tanda tangan Excel PJUM',{type:'button',className:'secondary'});
  sync.onclick=()=>run(async()=>{current=await request('/'+current.id+'/report_sign','POST',{});render();notice('Tanda tangan PJUM terverifikasi di Excel Drive.');});
  $('#actions').append(sync);
 }
 if(current?.id==='23763bf4-7376-4219-87fd-b783fe1858a1'&&(me.finance||me.director)&&!['draft','submitted'].includes(s)){
  const sync=el('button','Sinkronkan tanda tangan Excel UM',{type:'button',className:'secondary'});
  sync.onclick=()=>run(async()=>{current=await request('/'+current.id+'/drive','POST',{});render();notice('Tanda tangan Excel sudah disinkronkan.');});
  $('#actions').append(sync);
 }
 if(me.finance){if(s==='submitted'){add('check','Selesai diperiksa');add('return','Kembalikan UM');}if(s==='approved')add('disburse','Simpan pencairan');if(s==='pjum_submitted'){add('report_check','PJUM selesai diperiksa');add('report_return','Kembalikan PJUM');}if(s==='settlement')add('settle','Simpan penyelesaian');}
 if(me.director){if(s==='checked'){add('approve','Setujui UM');add('return','Kembalikan UM');}if(s==='pjum_checked'){add('report_approve','Setujui PJUM');add('report_return','Kembalikan PJUM');}}
 let sheetLink=$('#um-sheet-preview');
 if(!sheetLink){
  sheetLink=el('a','Pratinjau dan edit di Google Sheets',{id:'um-sheet-preview',className:'secondary',target:'_blank',rel:'noopener noreferrer'});
  $('#excel').before(sheetLink);
 }
 const linkedDayunDraft=current?.number==='UM-2026-00005'&&current.payload?.project_id==='APRIL';
 sheetLink.hidden=!linkedDayunDraft;
 if(linkedDayunDraft)sheetLink.href='https://docs.google.com/spreadsheets/d/1eEe3SyFtocAXLpm98VcdREhFLLceoRpO/edit';
 else sheetLink.removeAttribute('href');
 const pjumView=listScope==='pjum'||document.body.classList.contains('pjum-mode')&&!!current?.report;
 const print=$('#print');
 print.textContent=pjumView?'Cetak PJUM':'Cetak UM';
 print.onclick=()=>openPrintDocument(pjumView?'pjum':'um');
 print.hidden=!current||pjumView&&document.body.classList.contains('pjum-mode');
 $('#excel').hidden=!current||!!current.legacy_id||pjumView;
 if(current)$('#excel').href=linkedDayunDraft?'https://drive.google.com/uc?export=download&id=1eEe3SyFtocAXLpm98VcdREhFLLceoRpO':api+'/'+current.id+'/excel';
 $('#um-form').querySelectorAll('select').forEach(e=>e.disabled=!edit);if(rep)$('#upload-box').hidden=true;
}
function reportingBucket(row){
 if(row.archiveMatch)return 'complete';
 const sent=(row.reports||[]).filter(p=>p.submitted===true||p.status==='Perlu Revisi');
 if(!sent.length)return 'missing';
 if(sent.some(p=>p.workflowStatus&&p.workflowStatus!=='closed'))return 'review';
 if(row.underReview>0||sent.some(p=>p.status==='Perlu Revisi'||p.approved===false))return 'review';
 if(sent.every(p=>p.workflowStatus==='closed'))return 'complete';
 return row.outstanding===0&&row.approved>0?'complete':'review';
}
function awaitingApproval(row){
 const pending=(row.reports||[]).filter(p=>p.submitted&&!p.approved);
 return pending.length>0&&pending.every(p=>p.workflowStatus==='pjum_checked')&&
  !row.reports.some(p=>p.status==='Perlu Revisi')&&reportingBucket(row)==='review';
}
function normalizeUmSnapshot(data){
 if(!Array.isArray(data?.projects)||!data.projects.length)throw Error('Register UM belum lengkap.');
 const seen=new Map();
 const projects=data.projects.map(project=>{
  if(!Array.isArray(project.requests))throw Error('Arsip UM belum lengkap.');
  const requests=project.requests.filter(um=>{
   if(!um.id||!Array.isArray(um.reports))throw Error('Rincian UM belum lengkap.');
   const key=JSON.stringify([project.id,um.id]);
   const signature=JSON.stringify([um.paid,um.amount,um.refund,um.reported,um.unaccounted,um.approved,um.underReview,um.outstanding,um.reportingStatus,um.reports.map(p=>[p.id,p.status,p.workflowStatus,p.submitted,p.approved,p.amount])]);
   if(seen.has(key)){
    if(seen.get(key)!==signature)throw Error('Status UM bertentangan. Sistem akan mencoba lagi.');
    return false;
   }
   seen.set(key,signature);
   return true;
  });
  return {...project,requests:requests.map(r=>({...r}))};
 });
 reconcileArchive(projects.flatMap(p=>p.requests));
 return {...data,projects};
}
function reconcileArchive(rows){
 const clean=value=>String(value??'').trim().replace(/\s+/g,' ');
 // The two audited register entries use Indonesian submission dates, distinct from bank dates.
 const archiveDay=value=>{
  const date=clean(value);
  if(/^0?8 Apr(il)? 2025$/i.test(date))return '2025-04-08';
  if(/^12 Des(ember)? 2025$/i.test(date))return '2025-12-12';
  return /^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(date)?date.slice(0,10):null;
 };
 const ledger='https://docs.google.com/spreadsheets/d/1MOxrm9HXCgLdtGgxo7kdh9rjiTrUcZTY/edit';
 const mail='https://mail.google.com/mail/u/0/#all/';
 for(const rule of [
  {amount:8810800000,number:'Corefund',title:'Core Funding & Servis Laptop',day:'2025-04-08',email:'19c19aacd274f749',
   detail:'GL_2025 baris 41 · 11 Apr 2025. Core Fund Rp85.000.000 dan servis Acer Rp3.108.000. PJUM Core Fund Rp99.999.770 mencakup tambahan Rp14.999.770 yang dibayar terpisah pada 3 Feb 2026. Hanya nilai register awal diperhitungkan di sini.',
   extra:'https://docs.google.com/spreadsheets/d/14kxpQbJMdJYDKUQeif2dQz-nJGIhRfgX/edit'},
  {amount:19600000000,number:'BPDP',title:'Workshop Agroforestri Kopi Siak & Bengkalis',day:'2025-12-12',email:'19b0ec9be29508de',
   detail:'GL_2025 baris 102 dan 137 · UM Rp108.000.000 pada 23 Sep 2025 dan penggantian Rp88.000.000 pada 17 Des 2025. Jumlah sesuai PJUM Rp196.000.000.'}
 ]){
  const hits=rows.filter(r=>r.paid&&r.amount===rule.amount&&archiveDay(r.date)===rule.day&&clean(r.number)===rule.number&&clean(r.title)===rule.title&&clean(r.submitter)==='Riandra Hamdani');
  if(hits.length!==1)continue;
  const r=hits[0];
  if(r.reports.length||r.draft||r.reported||r.approved||r.refund||r.underReview||r.unaccounted!==rule.amount)continue;
  r.archiveMatch={ledger,email:mail+rule.email,detail:rule.detail,extra:rule.extra};
  r.reportingStatus='Selesai · rekonsiliasi arsip';
  r.reported=r.amount;
  r.unaccounted=0;
 }
}
let syncVersion=0,refreshing=false,repeatSync=false,lastSnapshot='';
const umChannel=typeof BroadcastChannel==='function'?new BroadcastChannel('yg-um-status-v1'):null;
function syncWarning(message){
 let box=$('#um-sync-warning');
 if(!box){box=el('p',undefined,{id:'um-sync-warning'});box.setAttribute('role','status');$('#notice').after(box);}
 box.textContent=message;box.hidden=!message;
}
async function reload(background=false){
 const version=++syncVersion;
 const valid=()=>version===syncVersion&&(!background||!busy);
 const register=async()=>{
  if(!me.dashboard)return null;
  const response=await fetch('/finance/integration/api',{cache:'no-store',signal:globalThis.AbortSignal?.timeout?.(45000)});
  if(!response.ok)throw Error('Register UM terintegrasi belum dapat dimuat.');
  return normalizeUmSnapshot(await response.json());
 };
 let next,data,archive;
 try{
  [next,data,archive]=await Promise.all([request(),register(),me.director||me.finance?request('/legacy'):Promise.resolve([])]);
  if(!valid())return;
  if(!Array.isArray(next)||!Array.isArray(archive)||next.some(r=>!r.id))throw Error('Daftar UM belum lengkap.');
  next=[...new Map(next.map(r=>[r.id,r])).values()];
  if(integratedAdvances.length&&!data?.projects.some(p=>p.requests.length))throw Error('Register UM kosong.');
 }catch(e){
  if(valid())syncWarning('Sinkronisasi tertunda. '+(lastSnapshot?'Data terakhir tetap ditampilkan. ':'')+'Sistem akan mencoba lagi otomatis.');
  return;
 }
 syncWarning('');
 const fingerprint=JSON.stringify([next,data?.projects,data?.records,archive]);
 if(background&&fingerprint===lastSnapshot)return;
 rows=next;integratedPjum=data;pjumArchive=archive;
 integratedAdvances=data?data.projects.flatMap(project=>project.requests.map(request=>({projectId:project.id,request}))):[];
 if(!background||(!dirty&&!pjumSelection&&!document.querySelector('#pair-form input[type=file]')?.files?.length))refreshPjumChoices();
 renderSubmittedPjum();list();lastSnapshot=fingerprint;
 if(!background&&$('#overview-project').value)await loadOverview();
}
async function syncVisibleUm(){
 if(!me||document.hidden)return;
 if(refreshing||busy){repeatSync=true;return;}
 refreshing=true;repeatSync=false;
 try{await reload(true);}finally{
  refreshing=false;
  if(repeatSync&&!busy)queueMicrotask(syncVisibleUm);
 }
}
if(umChannel)umChannel.onmessage=syncVisibleUm;
window.addEventListener('focus',syncVisibleUm);
window.addEventListener('pageshow',syncVisibleUm);
document.addEventListener('visibilitychange',syncVisibleUm);
if(typeof setInterval==='function')setInterval(syncVisibleUm,30000);
async function saveUm(){if(!$('#um-form').reportValidity())return;const form=$('#um-form'),data=Object.fromEntries(['project_id','project','activity','location','start','end','notes','bank','account','account_name'].map(k=>[k,form.elements[k].value]));data.items=items('#um-items');current=await request(current?'/'+current.id:'',current?'PUT':'POST',{...data,...(current?{version:current.version}:{})});dirty=false;await reload();render();notice('Draf UM tersimpan.');}
function umReviewDraft(row){
 const url=new URL('https://mail.google.com/mail/'),p=row.payload;
 const code=p.allocations?.[0]?.code||p.items?.[0]?.activity_code||'';
 const activity=p.activity.replace(/^\d+(?:\.\d+)*\s*[·:\-]\s*/,'').split(':')[0];
 const april=p.project_id==='APRIL'&&row.document_number;
 const subject=april?'Pengajuan UM No. '+row.document_number+' – '+activity+' – APRIL Dayun':'Pengajuan UM '+row.number+' – '+activity;
 const formatDate=s=>new Date(s+'T12:00:00Z').toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
 const director=me.email?.toLowerCase()==='mulyadi@yayasangambut.org';
 const body=['Dear Buk Riena,','',
  'Bersama email ini saya mengajukan uang muka '+(row.document_number||row.number)+' sebesar '+money(row.total)+' untuk kegiatan '+p.activity+', yang dilaksanakan pada '+formatDate(p.start)+' s.d. '+formatDate(p.end)+' di '+p.location+', dalam program '+p.project+'.','',
  'Mohon dokumen pengajuan UM dapat diperiksa dan diproses sesuai ketentuan keuangan Yayasan Gambut.','',
  'Dokumen pengajuan UM: '+location.origin+'/finance/advances?id='+encodeURIComponent(row.id),
  ...(row.download_filename?['Nama file Excel: '+row.download_filename]:[]),'',
  'Best Regards,',director?'Mulyadi S.P.':row.creator_name,director?'Director | Yayasan Gambut':'Yayasan Gambut','Website: www.yayasangambut.org'].join('\n');
 url.search=new URLSearchParams({authuser:me.email,view:'cm',fs:'1',to:'rienaprasiddha@yayasangambut.org',su:subject,body});
 return url.href;
}
const reportSources=new Map();
function addReportSource(box){
 if(!me.director||current?.status!=='pjum_draft'||!own())return;
 const id=current.id,field=el('input',undefined,{type:'text',maxLength:500,value:reportSources.get(id)||'',placeholder:'Kosongkan untuk pengajuan aplikasi'});
 field.oninput=()=>reportSources.set(id,field.value.trim());
 const label=el('label','PJUM dari email · ID pesan Gmail asli atau tautan dengan ID heksadesimal');
 label.append(field);box.append(label);
}
async function act(action){if(dirty)throw Error('Simpan perubahan draf sebelum melanjutkan.');const data={version:current.version,note:$('#action-note').value,evidence_reviewed:$('#evidence-reviewed').checked};if(['return','report_return'].includes(action)&&!data.note.trim())throw Error('Isi catatan perbaikan terlebih dahulu.');if(['disburse','settle'].includes(action)){if(action==='disburse')data.payment_account=$('#payment-account').value;data.date=$('#payment-date').value;data.reference=$('#payment-reference').value;if(action==='settle')data.amount=Number($('#settlement-amount').value);}if(action==='cancel'&&!confirm('Batalkan draf UM ini? Arsip tetap disimpan.'))return;if(['approve','report_approve'].includes(action)&&!confirm('Setujui '+(action==='approve'?'UM '+money(current.total):'PJUM '+money(current.actual))+' ini?'))return;const draftTab=action==='submit'?window.open('about:blank','_blank'):null;
 if(action==='report_submit'&&me.director)data.sourceEmailId=reportSources.get(current.id)||'';
 if(draftTab)draftTab.opener=null;
 try{current=await request('/'+current.id+'/'+action,'POST',data);}catch(error){draftTab?.close();throw error;}
 if(action==='report_submit')reportSources.delete(current.id);
 if(draftTab&&!draftTab.closed)draftTab.location.replace(umReviewDraft(current));
 dirty=false;await reload();render();notice(current.workbookSyncWarning||(action==='report_submit'?'PJUM tersimpan untuk pemeriksaan Riena. Sistem memeriksa kebutuhan notifikasi.':'Status pengajuan diperbarui.'));}
$('#new').onclick=()=>run(async()=>{if(dirty&&!confirm('Ada draf belum disimpan. Buat pengajuan baru?'))return;showRequestList('um');current=null;dirty=false;render();$('#quick-pjum').hidden=true;});$('#refresh').onclick=()=>run(async()=>{if(dirty&&!confirm('Muat ulang dan abaikan perubahan belum disimpan?'))return;await reload();if(current){current=await request('/'+current.id);dirty=false;render();}});$('#search').oninput=list;$('#filter').onchange=list;
$('#add-um').onclick=()=>{addItem('#um-items');dirty=true;};$('#add-pjum').onclick=()=>{addItem('#pjum-items',{},true);dirty=true;};$('#um-form').onsubmit=e=>{e.preventDefault();run(saveUm);};$('#um-form').addEventListener('input',()=>dirty=true);$('#pjum-form').addEventListener('input',e=>{if(e.target.type!=='file')dirty=true;});
$('#pjum-form').onsubmit=e=>{e.preventDefault();run(async()=>{if(!$('#pjum-form').reportValidity())return;current=await request('/'+current.id+'/report','POST',{version:current.version,items:items('#pjum-items'),report_date:$('#pjum-form').elements.report_date.value,report_number:$('#pjum-form').elements.report_number.value,notes:$('#pjum-form').elements.notes.value});dirty=false;await reload();render();notice('Draf PJUM tersimpan.');if(hasReceiptPair(current))await scanSavedReport();});};
$('#upload').onchange=()=>run(async()=>{const file=$('#upload').files[0];if(!file)return;if(dirty)throw Error('Simpan draf sebelum mengunggah lampiran.');if(file.size>5*1024*1024)throw Error('Berkas maksimal 5 MB.');const response=await fetch(api+'/'+current.id+'/files?'+new URLSearchParams({purpose:$('#purpose').value,name:file.name,version:current.version}),{method:'POST',headers:{'Content-Type':file.type||'application/octet-stream'},body:file});const out=await response.json();if(!response.ok)throw Error(out.error||'Unggah belum berhasil.');current=out;render();notice('Dokumen tersimpan.');if(reportEditable()&&hasReceiptPair(current))await scanSavedReport();});
function printDocument(kind){
 if(!current)return null;
 const fileUrl=api+'/'+current.id+'/files/';
 const files=visibleFiles(current).filter(file=>file.purpose===kind);
 const spreadsheet=files.findLast(file=>file.mime==='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
 const workbook=file=>{
  const url=current.drive?.files?.find(entry=>entry.file_id===file.id&&entry.status==='archived')?.web_url;
  return url?{url,sheet:true}:{sheet:true};
 };
 if(kind==='pjum')return spreadsheet?workbook(spreadsheet):null;

 const source=integratedAdvances.find(({request})=>request.id===current.legacy_id||
  request.url==='/finance/advances?id='+current.id)?.request;
 const pdf=files.findLast(file=>file.mime==='application/pdf');
 if(pdf)return {url:fileUrl+pdf.id+'?preview=1'};
 if(source?.printPdf)return {url:source.printPdf};
 if(spreadsheet)return workbook(spreadsheet);
 const original=source?.workbook||($('#um-sheet-preview').hidden?null:$('#um-sheet-preview').href);
 if(original)return {url:original,sheet:true};
 return current.legacy_id?null:{sheet:true};
}
function googleWorkbookUrl(value){
 const url=new URL(value);
 const id=url.hostname==='drive.google.com'&&url.pathname.match(/^\/file\/d\/([\w-]+)(?:\/|$)/)?.[1];
 return id?'https://docs.google.com/spreadsheets/d/'+id+'/edit':url.href;
}
function openPrintDocument(kind){
 const label=kind.toUpperCase();
 if(dirty){notice('Simpan draf sebelum mencetak '+label+'.');return;}
 const document=printDocument(kind);
 if(!document){notice('File '+label+' belum tersedia untuk dicetak.');return;}
 if(document.url){
  window.open(document.sheet?googleWorkbookUrl(document.url):document.url,'_blank','noopener,noreferrer');
  return;
 }
 const tab=window.open('about:blank','_blank');
 if(!tab){notice('Izinkan tab baru untuk membuka Google Spreadsheet.');return;}
 tab.opener=null;
 run(async()=>{
  notice('Menyiapkan Excel '+label+' di Google Drive…');
  try{
   const result=await request('/'+current.id+'/print_sheet','POST',{kind,version:current.version});
   if(result.preview){tab.location.replace(result.preview);notice('Pratinjau UM dibuka tanpa membuat arsip baru.');return;}
   tab.location.replace(googleWorkbookUrl(result.url));
   notice('Excel '+label+' dibuka di Google Spreadsheet.');
  }catch(error){tab.close();throw error;}
 });
}
function pjumPrintButton(){
 const button=el('button','Cetak PJUM',{type:'button',className:'secondary'});
 button.onclick=()=>openPrintDocument('pjum');
 return button;
}
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
run(async()=>{me=await request('/me');$('#document-archive').hidden=!(me.director||me.finance);$('#account').textContent=me.name;$('#dashboard').hidden=!me.dashboard;$('#payroll').hidden=!me.payroll;await reload();await setupProjects();$('#legacy-panel').hidden=!(me.director||me.finance);$('#new').disabled=false;}).catch(e=>notice(e.message));

let projects=[],activeBudget=null;
function projectLink(p){const a=$('#project-detail');a.hidden=!p?.url;if(p?.url)a.href=p.url;}
async function setupProjects(){
 projects=await request('/projects');
 for(const id of ['#project-choice','#overview-project'])$(id).replaceChildren(el('option','Pilih proyek',{value:''}),...projects.map(p=>el('option',p.name+(p.closed?' · ditutup':''),{value:p.id,disabled:id==='#project-choice'&&p.closed})));
 const params=new URLSearchParams(location.search),id=params.get('project');
 if(['um','pjum'].includes(params.get('list')))showRequestList(params.get('list'));
 const advanceId=params.get('id');
 if(advanceId && /^[a-f0-9-]{36}$/.test(advanceId)){
  current=await request('/'+advanceId);
  dirty=false;
  const report=params.get('view')!=='um' && (!!current.report||current.status==='disbursed'&&own());
  listScope=report?'pjum':'um';
  setMode(false);
  render();
  $('#page-title').textContent=(report?'PJUM':'UM')+' · '+(labels[current.status]||'Rincian pengajuan');
  $('#page-description').textContent=current.number||'';
  $('#submitted-pjum').hidden=true;
  $('#view-submitted').onclick=()=>{
   $('#submitted-pjum').hidden=false;
   $('#submitted-pjum').scrollIntoView({block:'start'});
  };
  const target=report&&reportEditable()?'#quick-pjum':'#detail';
  requestAnimationFrame(()=>$(target).scrollIntoView({block:'start'}));
  return;
 }
 if(projects.some(p=>p.id===id)){$('#overview-project').value=id;await loadOverview();if(params.get('activity'))await chooseActivity(id,params.get('activity'));}
}
async function loadBudget(){
 const id=$('#project-choice').value;if(!id){activeBudget=null;$('#budget-info').textContent='';return;}
 activeBudget=await request('/project?'+new URLSearchParams({id,exclude:current?.id||''}));
 for(const tr of $('#um-items').children){
  const value=key=>tr.querySelector('[data-key="'+key+'"]')?.value;
  const activity=activeBudget.activities.find(entry=>entry.code===value('activity_code'));
  const line=activity?.detailLines?.find(entry=>entry.description===value('description'));
  if(line){
   tr.querySelector('[data-budget-unit="times"]').textContent=line.frequencyUnit||'';
   tr.querySelector('[data-budget-unit="days"]').textContent=line.durationUnit||'hari';
  }
 }
 $('#um-form').elements.project.value=activeBudget.name;projectLink(activeBudget);
 $('#activity-choice').replaceChildren(el('option','Pilih kegiatan',{value:''}),...activeBudget.activities.filter(a=>!a.management||a.advanceEligible).map(a=>el('option',a.code+' · '+a.name+' · sisa '+money(a.remaining),{value:a.code,disabled:activeBudget.closed||(a.remaining!==null&&a.remaining<=0)})));
 if(activeBudget.id==='JPIK-GCI-2027'){
  for(const key of ['AB','ABC']){
   const groups=[...key].map(c=>activeBudget.activities.find(a=>a.code==='GCI-'+c));
   const available=groups.reduce((n,g)=>n+g.remaining,0);
   $('#activity-choice').append(el('option','Paket '+[...key].join(' + ')+' · sisa '+money(available),{value:'GCI-'+key,disabled:groups.some(g=>g.remaining<=0)}));
  }
 }
 $('#budget-info').textContent=activeBudget.unconfigured||activeBudget.missingBudget?'RAB lengkap belum tersedia. Daftar kegiatan mengikuti arsip terdahulu; isi kode untuk kegiatan baru dan lampirkan dasar anggarannya. Pengajuan akan diperiksa Bagian Keuangan.':'Pilih kode kegiatan. Sisa pagu memperhitungkan komitmen lama serta pengajuan baru yang sudah dikirim.';
}
async function loadOverview(){
 const id=$('#overview-project').value,out=$('#activity-overview');out.replaceChildren();list();if(!id)return;
 const data=await request('/project?'+new URLSearchParams({id}));
 if(data.budgetSummary){const s=data.budgetSummary;out.append(el('h3','Jasa pendampingan · 12 bulan: '+money(s.servicesTotal)),el('p','Kegiatan termin '+s.periodStart+' – '+s.periodEnd+': '+money(s.periodTotal)+' · Kegiatan proposal 12 bulan: '+money(s.annualActivitiesTotal)),el('a','Lihat rincian anggaran jasa & kegiatan',{href:'/finance/advances/budget'}));}
 if(data.closed)out.append(el('p','Proyek sudah ditutup; pengajuan UM baru tidak tersedia.'));if(data.missingBudget||data.unconfigured)out.append(el('p','RAB lengkap belum tersedia. Pagu dan sisa yang belum diajukan belum dapat ditentukan; kegiatan baru perlu dasar anggaran untuk diperiksa.'));if(data.unallocated)out.append(el('p',data.unallocated+' pengajuan email belum memiliki rincian alokasi kegiatan yang cocok. Periksa arsip sebelum mengajukan UM tambahan.'));if(data.unconfigured)return;
 out.append(el('p','Arsip email dan pengajuan aplikasi diperbarui bersama. Sisa belum diajukan adalah pagu yang belum terikat UM; pelaporan PJUM tidak membuka kembali pagu.'));
 const table=el('table'),head=el('tr');for(const label of ['Kegiatan',data.budgetSummary?'Pagu sesuai periode':'Pagu','Komitmen terdahulu','Draf UM','Menunggu proses','UM aplikasi dicairkan','Sisa belum diajukan',''])head.append(el('th',label));table.append(head);
 for(const a of data.activities){const tr=el('tr');tr.append(el('th',a.code+' · '+a.name));for(const value of [a.budget,a.legacyCommitted,a.draft,a.pending,a.disbursed,a.remaining])tr.append(el('td',money(value)));
 const td=el('td');if(!data.closed&&(!a.management||a.advanceEligible)&&(a.remaining===null||a.remaining>0)){const b=el('button','Ajukan UM',{type:'button',className:'secondary'});b.onclick=()=>run(()=>chooseActivity(id,a.code));td.append(b);}else td.textContent=a.management?'Jasa / pengajuan gaji':data.budgetSummary&&a.budget===0?'Di luar termin berjalan':'Pagu terkomitmen';tr.append(td);table.append(tr);
 const detail=el('details'),summary=el('summary','PJUM & rincian');detail.append(summary,el('p','Realisasi tercatat: '+money(a.reported)+' · Draf PJUM: '+money(a.reportDraft)+' · UM belum dilaporkan: '+money(a.outstanding)));tr.firstChild.append(detail);}
 const scroll=el('div',undefined,{className:'scroll'});scroll.append(table);out.append(scroll);
}
async function chooseActivity(project,code){
 if(dirty&&!confirm('Buka draf baru dan abaikan perubahan yang belum disimpan?'))return;
 current=null;dirty=false;render();$('#quick-pjum').hidden=true;$('#project-choice').value=project;await loadBudget();$('#activity-choice').value=code;fillActivity();$('#um-form').scrollIntoView({behavior:'smooth',block:'start'});
}
function fillActivity(){
 const code=$('#activity-choice').value;if(!code||!activeBudget)return;
 let a=activeBudget.activities.find(x=>x.code===code);
 const jpik=activeBudget.id==='JPIK-GCI-2027';
 if(jpik){
  const selected=[...code.slice(4)].map(c=>'GCI-'+c);
  const groups=selected.map(k=>activeBudget.activities.find(g=>g.code===k));
  if(!groups.length||groups.some(g=>!g||g.remaining<=0))return;
  const container=$('#um-items');
  const value=(tr,k)=>tr.querySelector('[data-key="'+k+'"]').value;
  const rows=[...container.children];
  const filled=rows.filter(tr=>value(tr,'description')||Number(value(tr,'rate')));
  const removed=filled.filter(tr=>!selected.includes(value(tr,'activity_code')));
  if(removed.length&&!confirm('Ganti pilihan paket? Rincian di luar paket yang dipilih akan dihapus dari formulir ini.')){
   $('#activity-choice').value='GCI-'+[...new Set(filled.map(tr=>value(tr,'activity_code').slice(4)))].sort().join('');
   return;
  }
  for(const tr of rows)if(!filled.includes(tr)||removed.includes(tr))tr.remove();
  for(const g of groups){
   if(filled.some(tr=>value(tr,'activity_code')===g.code))continue;
   if(g.remaining<g.budget)addItem('#um-items',{activity_code:g.code,description:g.name,rate:g.remaining});
   else for(const line of g.detailLines)addItem('#um-items',{...line,activity_code:g.code});
  }
  const sum=k=>groups.reduce((n,g)=>n+(g[k]||0),0);
  a={detailLines:groups.flatMap(g=>g.detailLines),...Object.fromEntries(['budget','legacyCommitted','pending','disbursed','remaining'].map(k=>[k,sum(k)]))};
  totals();
 }
 if(!a)return;
 const f=$('#um-form'),codes=[...$('#um-items').querySelectorAll('[data-key="activity_code"]')];const lines=a.detailLines||[];
 if(!jpik&&lines.length){
  const blank=Array.from($('#um-items').children).filter(tr=>{
   const val=k=>tr.querySelector('[data-key="'+k+'"]').value;
   return (!val('activity_code')||val('activity_code')===code)&&!val('description')&&!Number(val('rate'));
  });
  const hasItems=codes.some(input=>input.value===code&&!blank.includes(input.closest('tr')));
  if(!hasItems){blank.forEach(tr=>tr.remove());for(const line of lines)addItem('#um-items',{...line,activity_code:code});}
 }else if(!jpik){
 const empty=codes.find(input=>!input.value);if(empty)empty.value=code;else if(!codes.some(input=>input.value===code))addItem('#um-items',{activity_code:code});
 }
 const selected=[...new Set([...$('#um-items').querySelectorAll('[data-key="activity_code"]')].map(input=>input.value).filter(Boolean))];
 f.elements.activity.value=selected.map(key=>key+' · '+(activeBudget.activities.find(x=>x.code===key)?.name||key)).join('; ').slice(0,240);
 $('#budget-info').textContent='Pagu '+money(a.budget)+' · Terdahulu '+money(a.legacyCommitted)+' · Sedang diproses '+money(a.pending)+' · Sudah dicairkan '+money(a.disbursed)+' · Sisa '+money(a.remaining);
 if(lines.length){
  const details=el('details'),list=el('ul');details.open=true;
  details.append(el('summary',(activeBudget.id==='JPIK-GCI-2027'?'Rincian kelompok RAB · ':'Rincian anggaran termin · ')+lines.length+' komponen'));
  for(const line of lines)list.append(el('li',line.description+' — '+line.quantity+' '+line.unit+' × '+line.times+' '+line.frequencyUnit+' × '+line.days+' '+line.durationUnit+' × '+money(line.rate)+' = '+money(line.quantity*line.times*line.days*line.rate)));
  details.append(list);$('#budget-info').append(details);
 }
 dirty=true;
}
$('#project-choice').onchange=()=>run(loadBudget);$('#activity-choice').onchange=fillActivity;$('#overview-project').onchange=()=>run(loadOverview);
$('#excel').onclick=e=>{if(dirty){e.preventDefault();notice('Simpan perubahan draf sebelum mengunduh Excel.');}};

function priorReceiptVersions(record){
 const files=record?.files||[],items=record?.report?.items||[];
 const pdfs=files.filter(f=>f.purpose==='pjum'&&/\.pdf$/i.test(f.filename||''));
 if(pdfs.length<2||!items.length||!items.every(i=>i.file_id&&files.some(f=>f.id===i.file_id)))return [];
 const used=new Set(items.map(i=>i.file_id));
 // A revision is active only if the saved lines actually refer to it.
 const revised=new Set(pdfs.filter(f=>used.has(f.id)&&/[_ .-]revisi\.pdf$/i.test(f.filename))
  .map(f=>f.filename.toLowerCase().replace(/[_ .-]revisi\.pdf$/,'.pdf')));
 return pdfs.filter(f=>!used.has(f.id)&&revised.has(f.filename.toLowerCase()));
}
function visibleFiles(record,selectedId){
 const files=record?.files||[],prior=new Set(priorReceiptVersions(record));
 const selected=selectedId&&files.find(f=>f.id===selectedId);
 return files.filter(f=>f===selected||(!prior.has(f)&&!f.duplicate_of&&f.id!==selected?.duplicate_of));
}
function receiptFile(f){return f.purpose==='pjum'&&['application/pdf','image/jpeg','image/png'].includes(f.mime);}
function renderChecks(){
 const out=$('#receipt-checks');out.replaceChildren();const checks=reviewQueue(current);if(!checks){out.append(el('p','Simpan rincian PJUM untuk melihat kelengkapan bukti.'));return;}
 out.append(el('p',checks.rows.length+' rincian; '+checks.matched+' cocok tanpa tinjauan tambahan; '+checks.rows.filter(r=>r.issues.length).length+' belum lengkap.'));
 for(const r of checks.rows){const line=el('details'),summary=el('summary','Kuitansi '+r.receipt_no+' — '+r.status);line.append(summary);for(const issue of [...r.issues,...r.warnings,...(r.notes||[])])line.append(el('p',issue));const item=current.report.items[r.index],file=current.files.find(f=>f.id===item.file_id);if(file){const a=el('a','Buka '+file.filename+' · halaman '+item.page,{href:api+'/'+current.id+'/files/'+file.id+'#page='+item.page,target:'_blank',rel:'noopener'});line.append(a);}if(r.result&&!r.result.error)line.append(el('p','Terbaca: '+[r.result.receipt_no,r.result.recipient,r.result.date,money(r.result.amount),r.result.description].filter(Boolean).join(' · ')));out.append(line);}
 if(checks.unused.length)out.append(el('p',checks.unused.length+' halaman bukti belum ditautkan ke rincian.'));
}
async function sendFile(file,purpose='pjum'){
 if(file.size>5*1024*1024)throw Error('Berkas maksimal 5 MB.');
 const response=await fetch(api+'/'+current.id+'/files?'+new URLSearchParams({purpose,name:file.name,version:current.version}),{method:'POST',body:file});const out=await response.json();if(!response.ok)throw Error(out.error||'Unggah belum berhasil.');current=out;
}
$('#import-pjum').onchange=()=>run(async()=>{
 const file=$('#import-pjum').files[0];if(!file)return;if(dirty)throw Error('Simpan perubahan sebelum mengimpor Excel.');
 if(file.size>5*1024*1024)throw Error('Excel maksimal 5 MB.');
 const response=await fetch(api+'/'+current.id+'/import_excel?version='+current.version,{method:'POST',body:file}),parsed=await response.json();if(!response.ok)throw Error(parsed.error||'Excel belum dapat dibaca.');
 const saved=current.report?.items||[];
 const matchesDraft=parsed.report_number===current.report?.report_number&&parsed.items.length===saved.length&&parsed.items.every((item,index)=>{
  const draft=saved[index];
  return item.receipt_no===draft.receipt_no&&item.date===draft.date&&item.subtotal===draft.subtotal&&item.description===draft.description;
 });
 if(!matchesDraft&&saved.length&&!confirm('Ganti rincian draf dengan isi Excel ini?'))return;
 await sendFile(file);render();
 if(matchesDraft){
  notice('Excel tersimpan. Rincian dan tautan kuitansi tetap digunakan.');
  if(hasReceiptPair(current))await scanSavedReport();
  return;
 }
 const proofs=current.files.filter(receiptFile),only=proofs.length===1?proofs[0].id:'';
 $('#pjum-items').replaceChildren();for(const item of parsed.items)addItem('#pjum-items',{...item,file_id:only},true);$('#pjum-form').elements.report_number.value=parsed.report_number;dirty=true;permissions();notice(parsed.items.length+' rincian diimpor, total '+money(parsed.total)+'. Periksa halaman bukti, isi tanggal laporan, lalu simpan draf.');
});
function hasReceiptPair(row){
 return row?.files?.some(f=>f.purpose==='pjum'&&f.mime==='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  &&row.report?.items?.some(i=>i.file_id&&i.page&&row.files.some(f=>f.id===i.file_id&&receiptFile(f)));
}
function savedReceiptPages(row){
 return new Map((row.report?.items||[]).filter(i=>i.file_id&&i.page).map(i=>[i.file_id+':'+i.page,{file_id:i.file_id,page:i.page}]));
}
function progressText(p){
 const processed=p.processed,remaining=p.total-p.done;
 const seconds=processed?Math.ceil((Date.now()-p.started)*remaining/processed/1000):0;
 const eta=seconds>0?' Perkiraan sisa '+(seconds<60?seconds+' detik':Math.ceil(seconds/60)+' menit')+'.':'';
 const manual=p.failed.length?' '+p.failed.length+' halaman perlu ditinjau.':'';
 return 'Diperiksa '+p.done+' dari '+p.total+' halaman ('+Math.floor(100*p.done/p.total)+'%).'+manual+
  (p.stopped?' Pemeriksaan terhenti. Pilih Baca ulang.':remaining?eta+' Draf tersimpan. Pemeriksaan berlanjut di server meski tab ditutup.':' Periksa hasil sebelum mengirim.');
}
function showScanProgress(message){
 for(const id of ['#scan-progress','#pair-progress']){
  const node=$(id);node.setAttribute('role','status');node.textContent=message;
 }
}
const monitoring=new Set();
async function monitorJob(row,start=false,retry=false){
 const id=row.id;
 if(monitoring.has(id)){if(start)throw Error('Pemeriksaan sedang berjalan. Tunggu hasil halaman yang sedang dibaca.');return row;}
 monitoring.add(id);
 try{
  const poll=body=>request('/'+id+'/receipt_job','POST',body);
  let status=await poll({version:row.version,start,retry});
  const watchStart=Date.now();
  if(status.inactive&&!start)return row;
  while(!status.inactive&&current?.id===id&&!dirty){
   showScanProgress(progressText(status));
   if(status.done===status.total||status.stopped)break;
   if(Date.now()-watchStart>90000&&start){
    showScanProgress('Pemeriksaan berlanjut di server. Buka draf untuk melihat hasil terbaru.');
    return request('/'+id);
   }
   await new Promise(resolve=>setTimeout(resolve,3000));
   status=await poll({});
  }
  const latest=await request('/'+id);
  if(current?.id===id&&!dirty){
   current=latest;
   render();
   showScanProgress(status.stopped?progressText(status):reportEditable()?
    'Pemeriksaan selesai. '+pjumReviewSummary(reviewQueue(latest),latest.report?.items?.length):'Tahap laporan berubah.');
  }
  return latest;
 }finally{monitoring.delete(id)}
}
async function scanSavedReport(retry=false){
 if(dirty)throw Error('Simpan rincian PJUM sebelum memeriksa kuitansi.');
 if(!savedReceiptPages(current).size)throw Error('Tautkan bukti dan halaman pada rincian.');
 $('#pjum-form').querySelectorAll('input,textarea,select').forEach(e=>e.disabled=true);
 await monitorJob(current,true,retry);
}
$('#scan-receipts').onclick=()=>run(()=>scanSavedReport(true));
let selectedLegacy=null;
$('#load-legacy').onclick=()=>run(async()=>{
 const records=await request('/legacy'),out=$('#legacy-list');out.replaceChildren();
 for(const r of records){const b=el('button',r.number+' · '+r.title+' · '+money(r.amount),{className:'record',type:'button'});b.onclick=()=>run(async()=>{
  if(dirty&&!confirm('Abaikan perubahan draf yang belum disimpan?'))return;
  if(r.linked){current=await request('/'+r.linked.id);dirty=false;render();return;}
  selectedLegacy=r;const f=$('#legacy-form');f.hidden=false;$('#legacy-title').textContent=r.title;f.elements.paid_date.value=r.paid_date;f.elements.reference.value=r.reference;f.elements.confirmed.checked=false;f.elements.owner_email.value=/riena/i.test(r.applicant)?'rienaprasiddha@yayasangambut.org':/zamhar|ariel/i.test(r.applicant)?'zamharier@yayasangambut.org':'mulyadi@yayasangambut.org';
 });out.append(b);}if(!records.length)out.append(el('p','UM arsip belum tersedia.'));
});
$('#legacy-form').onsubmit=e=>{e.preventDefault();run(async()=>{const f=e.target;if(!f.reportValidity())return;current=await request('/legacy','POST',{id:selectedLegacy.id,owner_email:f.elements.owner_email.value,paid_date:f.elements.paid_date.value,reference:f.elements.reference.value,confirm_existing_payment:f.elements.confirmed.checked});dirty=false;f.hidden=true;await reload();render();notice('UM lama terhubung. Unggah PDF kuitansi dan impor Excel PJUM.');});};

$('#view-submitted').onclick=()=>$('#submitted-pjum').scrollIntoView({behavior:'smooth',block:'start'});
// Keep archived UM evidence on its existing PJUM card, including reports that cover multiple advances.
const archivedPjumAdvanceEmails=new Map([
 ['1a06b5dd51c7687d',[['08/YG_ARC3/07/2026','19fbc20daeb03096']]],
 ['1a08c402ef4a9bc6',[['09/YG_ARC3/07/2026','19fb8d8143718991']]],

]);

function renderSubmittedPjum(){
 const reports=pjumRegister(rows,integratedPjum),box=$('#submitted-pjum-list');
 const search=$('#pjum-register-search');
 const groups=[['draft','Draf dan perlu revisi'],['review','Dalam proses'],['done','Selesai']];
 $('#submitted-pjum').hidden=false;
 $('#view-submitted').hidden=false;
 $('#view-submitted').textContent='Laporan PJUM ('+reports.length+')';
 $('#pjum-register-notice').textContent=me.dashboard&&!integratedPjum
  ?'Arsip email belum berhasil dimuat. Daftar di bawah menampilkan laporan dari aplikasi.':'';
 function build(){
  const term=search.value.trim().toLowerCase();
  const opened=new Map([...box.querySelectorAll('details')].map(d=>[d.dataset.group,d.open]));
  box.replaceChildren();
  for(const [group,label] of groups){
   const matches=reports.filter(r=>r.group===group&&[r.number,r.title,r.project,r.submitter,r.um?.number].join(' ').toLowerCase().includes(term));
   const details=el('details',undefined,{className:'pjum-register-group'});
   details.dataset.group=group;
   details.open=!!term||(opened.get(group)??(group==='review'||group==='done'));
   details.append(el('summary',(group==='review'&&matches.length&&matches.every(r=>r.status==='Menunggu Persetujuan'||r.status==='pjum_checked')?'Menunggu Persetujuan':label)+' ('+matches.length+')'));
   if(!matches.length)details.append(el('p',term?'Tidak ada laporan yang sesuai.':'Belum ada laporan.'));
   for(const r of matches){
    const card=el('article',undefined,{className:'pjum-register-card'});
    card.append(el('strong',r.number+' · '+r.title),
     el('p',[r.project,r.submitter,labels[r.status]||r.status,r.amount==null?'Nominal belum tercatat':money(r.amount/100)].filter(Boolean).join(' · ')));
    const links=el('div',undefined,{className:'pjum-register-links'});
    const emailAdvances=archivedPjumAdvanceEmails.get(r.source.sourceEmailId)||[];
    const umLabel=r.um?'UM asal '+r.um.number:'UM asal belum terverifikasi';
    if(r.um?.url?.startsWith('/finance/')){
     links.append(el('a',umLabel,{href:r.um.url}));
    }else if(!archiveLink(links,umLabel,r.um?.url)){
     if(!emailAdvances.length)links.append(el('span',umLabel));
     for(const [label,emailId] of emailAdvances){
      archiveLink(links,'UM asal '+label,'https://mail.google.com/mail/u/0/#all/'+emailId);
     }
    }
    if(r.row){
     const button=el('button','Pratinjau laporan',{type:'button',className:'secondary'});
     button.onclick=()=>run(async()=>{
      if(dirty&&!confirm('Abaikan perubahan draf yang belum disimpan?'))return;
      current=await request('/'+r.row.id);dirty=false;setMode(true);render();
      $('#quick-pjum').scrollIntoView({behavior:'smooth',block:'start'});
     });
     links.append(button);
     appendWorkbookLinks(links,{workbooks:r.row.workbooks?.pjum?{pjum:r.row.workbooks.pjum}:{}});
    }else if(r.url?.startsWith('/finance/'))links.append(el('a','Buka laporan',{href:r.url}));
    else archiveLink(links,'Buka laporan PJUM',r.url);
    for(const file of r.source.evidenceFiles??[]){
     if(file.url&&file.url!==r.url)archiveLink(links,file.name||'Bukti pendukung',file.url);
    }
    const email=r.source.sourceEmailId;
    if(/^[a-f0-9]{12,32}$/i.test(email||''))archiveLink(links,'Email sumber','https://mail.google.com/mail/u/0/#all/'+email);
    card.append(links);details.append(card);
   }
   box.append(details);
  }
 }
 search.oninput=build;
 build();
}
function refreshPjumChoices(){
 pjumOptions=pjumChoices(rows,pjumArchive,me);const select=$('#pjum-um');
 select.replaceChildren(el('option',pjumOptions.length?'Pilih UM asal':'Tidak ada UM yang belum dilaporkan',{value:''}),...pjumOptions.map(r=>el('option',r.number+' · '+r.title+' · '+money(r.amount)+(r.needsReview?' · Periksa pencairan di arsip':''),{value:r.key,disabled:r.needsReview})));
 const match=current&&pjumOptions.find(r=>r.id===current.id)||pjumSelection&&pjumOptions.find(r=>r.key===pjumSelection.key);pjumSelection=match||null;select.value=match?.key||'';
 $('#pjum-choice-note').textContent=match?match.number+' · '+match.project+' · '+money(match.amount):pjumOptions.length?'Daftar ini khusus UM atas nama Anda dari arsip dan pengajuan aplikasi. Pemantauan seluruh pengaju tersedia pada Ringkasan keuangan. PJUM yang telah dikirim tidak ditampilkan.':'Belum ada UM yang dapat dilaporkan untuk akun ini. UM arsip yang belum terhubung perlu diperiksa Finance.';
}
$('#pjum-um').onchange=()=>run(async()=>{
 const selected=pjumOptions.find(r=>r.key===$('#pjum-um').value);
 if(dirty&&!confirm('Abaikan perubahan draf yang belum disimpan?')){refreshPjumChoices();return;}
 pjumSelection=selected||null;dirty=false;current=selected?.id?await request('/'+selected.id):null;
 if(current)render();else{$('#detail').hidden=true;$('#pair-form').hidden=false;$('#pair-result').replaceChildren();$('#pair-uploads').open=true;}
 refreshPjumChoices();$('#pair-progress').textContent='';
});
function receiptTrial(box,row){
 const panel=el('details'),summary=el('summary','Uji baca kuitansi tanpa menyimpan hasil');
 const out=el('p','Baca ulang dari berkas asli dan bandingkan dengan Excel. Hasil uji tidak mengubah laporan atau persetujuan.',{role:'status'});
 const start=el('button','Uji semua kuitansi',{type:'button',className:'secondary'});
 const stop=el('button','Hentikan setelah kelompok ini',{type:'button',hidden:true});
 const notes=el('ol');
 let running=false,cancel=false;
 stop.onclick=()=>{cancel=true;stop.disabled=true};
 start.onclick=async()=>{
  if(running)return;
  running=true;cancel=false;stop.hidden=false;stop.disabled=false;start.disabled=true;notes.replaceChildren();
  const total=row.report.items.length,begin=Date.now();
  const retries={nomor:0,kolom:0,respons:0};
  let done=0,matched=0,unread=0,different=0,available=0,retried=0,server=0,failed=0,exact=0;
  function progress(label){
   out.textContent=label+' · '+done+'/'+total+' kuitansi · '+exact+' cocok penuh · '+matched+'/'+available+' kolom cocok, '+different+' berbeda, '+unread+' belum terbaca · '+failed+' halaman gagal · '+retried+' dicoba ulang · '+(server/1000).toFixed(1)+' detik kumulatif server, '+((Date.now()-begin)/1000).toFixed(1)+' detik total. Kolom kosong di Excel dikecualikan.';
  }
  try{
   // Only parallelize read-only trials. A single cursor leases each offset once.
   let cursor=0,firstError=null;
   const consume=async()=>{
    while(cursor<total&&!cancel&&!firstError&&panel.isConnected&&current?.id===row.id){
     const offset=cursor;
     cursor+=3;
     progress('Membaca kuitansi');
     try{
      const batch=await request('/'+row.id+'/receipt_trial','POST',{offset,version:row.version});
      if(!Array.isArray(batch.rows)||batch.rows.length!==Math.min(3,total-offset)||
         batch.rows.some((r,i)=>r.index!==offset+i+1))throw Error('Urutan hasil uji tidak sesuai.');
      server+=batch.elapsed;
      for(const r of batch.rows){
       done++;if(r.retried){retried++;if(Object.hasOwn(retries,r.retryReason))retries[r.retryReason]++;}if(r.error)failed++;
       const issues=r.reason?[r.reason]:[];
       for(const f of r.fields){
        if(f.status==='Tidak tercantum di Excel'){issues.push(f.label+' kosong di Excel');continue;}
        available++;
        if(f.status==='Cocok'){matched++;continue}
        if(f.status==='Berbeda')different++;else unread++;
        issues.push(f.label+' '+f.status.toLowerCase()+(f.actual!=null?' (OCR '+String(f.actual).slice(0,100)+' / Excel '+String(f.expected).slice(0,100)+')':''));
       }
       if(!r.error&&!issues.length&&r.fields.length===4)exact++;
       if(issues.length)notes.append(el('li','Kuitansi '+r.index+' · '+issues.join(', ')));
      }
     }catch(e){firstError??=e;}
    }
   };
   await Promise.all([consume(),consume(),consume()]);
   if(firstError)throw firstError;
   progress(done===total?'Uji selesai':'Uji dihentikan');
   if(retried)out.textContent+=' Ulang nomor '+retries.nomor+', kolom lain '+retries.kolom+', respons gagal '+retries.respons+'.';
   if(done===total){
    const ms=Date.now()-begin,required=Math.ceil(total*4*0.95);
    const passed=available===total*4&&matched>=required&&ms<60000&&!failed;
    out.textContent+=' '+matched+'/'+(total*4)+' kolom ('+(matched*100/(total*4)).toFixed(1)+'%). '+
     (passed?'Target tercapai.':'Target belum tercapai.')+' Ambang '+required+' kolom, kurang dari 60 detik, tanpa halaman gagal.';
   }
  }catch(e){progress('Uji terhenti. '+e.message)}
  finally{running=false;stop.hidden=true;start.disabled=false}
 };
 panel.append(summary,out,start,stop,notes);box.append(panel);
 // Inspect only the PDF already referenced by the submitted report. Never invoke the upload path.
 const items=row.report.items;
 const proof=row.files?.find(f=>f.purpose==='pjum'&&f.mime==='application/pdf'&&f.pages>items.length&&f.pages<=100&&items.every(item=>item.file_id===f.id));
 if(!proof)return;
 const layout=el('button','Uji halaman kuitansi dan SPK',{type:'button',className:'secondary'});
 const status=el('p','Bandingkan jenis halaman dengan pemetaan tersimpan tanpa mengubah laporan.',{role:'status'});
 layout.onclick=async()=>{
  if(running||layout.disabled)return;
  layout.disabled=true;start.disabled=true;
  try{
   const {mapReceipts}=await import('/pjum-pair.js');
   const kinds=new Array(proof.pages),begin=Date.now();
   let cursor=0,done=0,firstError=null;
   const active=()=>panel.isConnected&&current?.id===row.id;
   async function inspectGroup(){
    while(active()&&!firstError&&cursor<proof.pages){
     const offset=cursor;
     cursor+=3;
     try{
      const batch=await request('/'+row.id+'/receipt_layout','POST',{version:row.version,file_id:proof.id,offset,trial:true});
      if(!Array.isArray(batch.kinds)||batch.kinds.length!==Math.min(3,proof.pages-offset))throw Error('Jumlah hasil tidak lengkap.');
      batch.kinds.forEach((kind,i)=>{kinds[offset+i]=kind});
      done+=batch.kinds.length;
      status.textContent='Menguji halaman '+done+' dari '+proof.pages;
     }catch(e){firstError??=e}
    }
   }
   status.textContent='Menguji halaman 0 dari '+proof.pages;
   await Promise.all([inspectGroup(),inspectGroup(),inspectGroup()]);
   if(!active())return;
   if(firstError)throw firstError;
   if(done!==proof.pages)throw Error('Jumlah hasil tidak lengkap.');
   const mapping=mapReceipts(kinds,items);
   const same=mapping&&items.every((item,i)=>item.page===mapping.pages[i]);
   const list=kind=>kinds.flatMap((v,i)=>v===kind?[i+1]:[]).join(', ')||'—';
   status.textContent=(same?'Pemetaan sesuai. ':'Pemetaan perlu ditinjau. ')+'Halaman kuitansi '+list('receipt')+'. Awal SPK '+list('spk')+'. Lanjutan '+list('continuation')+'. Belum dikenali '+list('unknown')+'.';
   status.textContent+=' Waktu '+((Date.now()-begin)/1000).toFixed(1)+' detik.';
  }catch(e){status.textContent='Uji halaman terhenti. '+e.message;}
  finally{layout.disabled=false;start.disabled=false;}
 };
 panel.append(layout,status);
}
function renderPairSummary(){
 const box=$('#pair-result');box.replaceChildren();if(!current?.report){$('#quick-pjum').classList.remove('pjum-viewing');$('#pjum-section-title').textContent='1. Pilih UM yang dilaporkan';$('#pair-uploads').open=true;return;}
 const report=current.report,checks=reviewQueue(current),ready=pjumReadiness(current,date()),sent=['pjum_submitted','pjum_checked','settlement','closed'].includes(current.status);$('#pair-uploads').open=false;$('#quick-pjum').classList.toggle('pjum-viewing',sent);$('#pjum-section-title').textContent=sent?'Pratinjau PJUM':'1. Pilih UM yang dilaporkan';
 if(me.director&&own()&&sent&&report.items?.length)receiptTrial(box,current);
 if(me.director&&sent)box.append(el('a','Tampilan pemeriksaan PJUM',{href:'/finance/advances?id='+encodeURIComponent(current.id)+'&view=review',className:'secondary'}));
 box.append(el('h2',current.status==='pjum_checked'?'Menunggu Persetujuan':sent?'PJUM sudah dikirim':'3. Hasil kelengkapan PJUM'));
 if(document.body.classList.contains('pjum-mode')&&printDocument('pjum'))box.append(pjumPrintButton());
 const heading=el('div',undefined,{className:'pjum-outcome '+(ready.complete?'complete':'incomplete')});heading.append(el('strong',ready.complete?'Berkas kuitansi lengkap: '+ready.total+' dari '+ready.total:'Masih ada kuitansi yang perlu dilengkapi'),el('p',sent?'Penerima: Riena · Bagian Keuangan':'Draf tersimpan. Penerima laporan: Riena · Bagian Keuangan.'));box.append(heading,el('p',current.number+' · '+current.payload.activity));
 const summary=el('div',undefined,{className:'pair-summary'});for(const [label,value] of [['UM dicairkan',money(current.total)],['Realisasi PJUM',money(report.total)],['Sisa / selisih',money(current.total-report.total)],['Tanggal laporan',report.report_date]]){const d=el('div',label);d.append(el('strong',value));summary.append(d);}box.append(summary);
 const compare=el('section',undefined,{className:'pjum-comparison'});compare.append(el('h3','Kesesuaian Excel dan kuitansi'));const results=checks?.rows||[],all=results.flatMap(r=>r.comparisons||[]);compare.append(el('strong',pjumReviewSummary(checks,report.items.length)));compare.append(el('p','Hasil setelah koreksi visual · '+all.filter(x=>x.status==='Cocok').length+' cocok · '+all.filter(x=>x.status==='Berbeda').length+' berbeda · '+all.filter(x=>x.status==='Belum terbaca').length+' belum terbaca (pemeriksaan per kolom)'));
 for(const [field,label] of [['amount','Nominal'],['receipt_no','Nomor'],['date','Tanggal']]){
  const list=all.filter(c=>c.field===field&&c.status==='Cocok');
  compare.append(el('p',label+' cocok '+list.length+'/'+results.length+' · '+list.filter(c=>c.rawStatus).length+' melalui koreksi visual'+(field==='receipt_no'?' · '+list.filter(c=>!c.rawStatus&&c.source).length+' berdasarkan urutan atau bulan':'') ));
 }
 const flaggedFields=r=>(r.comparisons||[]).filter(c=>c.status==='Berbeda'||c.status==='Belum terbaca');
 const rankIssue=r=>r.pending===false?2:r.issues.length||r.manual?.status==='needs_fix'||flaggedFields(r).some(c=>c.status==='Berbeda')?0:flaggedFields(r).length||r.pending?1:2;
 const issueOnly=el('button','Tampilkan yang perlu ditinjau',{type:'button',className:'secondary'});
 const panels=[];
 issueOnly.onclick=()=>{const filter=issueOnly.getAttribute('aria-pressed')!=='true';issueOnly.setAttribute('aria-pressed',String(filter));issueOnly.textContent=filter?'Tampilkan semua kuitansi':'Tampilkan yang perlu ditinjau';for(const [node,priority] of panels)node.hidden=filter&&priority===2;};
 compare.append(issueOnly);
 for(const r of [...results].sort((a,b)=>rankIssue(a)-rankIssue(b)||a.index-b.index)){const item=report.items[r.index],d=el('details');panels.push([d,rankIssue(r)]);d.append(el('summary','Kuitansi '+r.receipt_no+' · hlm. '+item.page+' · '+(flaggedFields(r).map(c=>c.label+' '+c.status.toLowerCase()).join(', ')||(r.issues.length?'Belum lengkap':r.manual?.status==='needs_fix'?'Perlu diperbaiki':r.resolved?'Cocok · dikonfirmasi pelapor':r.warnings.length?'Perlu diperiksa':r.status))));const t=el('table'),h=el('tr');for(const label of ['Data','Excel PJUM','Terbaca pada kuitansi','Hasil'])h.append(el('th',label));t.append(h);for(const c of r.comparisons||[]){const tr=el('tr');for(const v of [c.label,c.field==='amount'?money(c.expected):c.expected,c.actual===null?'—':c.field==='amount'?money(c.actual):c.actual,c.rawStatus?c.status+' (visual) · OCR awal '+c.rawStatus:c.status])tr.append(el('td',String(v??'—')));t.append(tr);}d.append(t);
 if(reportEditable()&&item.file_id&&item.page){
  const reread=el('button','Baca ulang halaman '+item.page,{type:'button',className:'secondary'});
  reread.onclick=()=>run(()=>scanSavedReport([item.file_id+':'+item.page]));d.append(reread);
 }
 {
  const key=JSON.stringify([item.file_id,item.page,item.receipt_no,item.recipient,item.date,item.subtotal,item.description]);
  const history=(current.events||[]).filter(e=>e.action==='ocr_correction'&&e.snapshot.key===key);
  const labels={amount:'Nominal',date:'Tanggal',receipt_no:'Nomor kuitansi',recipient:'Penerima'};
  const box=el('details');
  box.append(el('summary','Koreksi OCR dan riwayat verifikasi · '+history.length));
  for(const [field,label] of Object.entries(labels)){
   const last=history.filter(e=>e.snapshot.field===field).at(-1);
   if(!last)continue;
   const v=last.snapshot.value,expected=field==='amount'?item.subtotal:item[field];
   d.append(el('p',label+' hasil koreksi · '+(field==='amount'?money(v):v)+(String(v)===String(expected)?' · Sama dengan PJUM':' · Berbeda dari PJUM')));
  }
  for(const e of history){
   const s=e.snapshot;
   box.append(el('p',[e.created_at,e.actor_email,labels[s.field],'OCR asli '+(s.original??'—'),'Koreksi '+s.value,s.note].join(' · ')));
  }
  if(reportEditable()&&r.read){
   const field=el('select',undefined,{ariaLabel:'Kolom koreksi'}),value=el('input',undefined,{placeholder:'Rupiah tanpa titik'}),note=el('textarea',undefined,{placeholder:'Alasan koreksi berdasarkan bukti asli'}),save=el('button','Simpan koreksi OCR',{type:'button',className:'secondary'});
   for(const [v,label] of Object.entries(labels))field.append(el('option',label,{value:v}));
   field.onchange=()=>{value.value='';value.type=field.value==='date'?'date':'text';value.placeholder=field.value==='amount'?'Rupiah tanpa titik':labels[field.value];};
   save.onclick=()=>run(async()=>{
    if(dirty)throw Error('Simpan perubahan draf terlebih dahulu.');
    if(!value.value.trim()||!note.value.trim())throw Error('Isi nilai dan alasan koreksi.');
    save.disabled=true;
    try{
     current=await request('/'+current.id+'/ocr_correction','POST',{version:current.version,index:r.index,key,field:field.value,value:value.value.trim(),note:note.value.trim()});
     await reload();render();notice('Koreksi tersimpan. OCR asli dan nilai PJUM tetap.');
    }finally{save.disabled=false;}
   });
   box.append(el('p','Koreksi dicatat terpisah dari hasil scan dan konfirmasi kuitansi.'),field,value,note,save);
  }
  if(history.length||reportEditable()&&r.read)d.append(box);
 }
 if(r.result?.vendor_reference)d.append(el('p','Referensi vendor · '+r.result.vendor_reference+' (terpisah dari nomor urut PJUM)'));
 if(r.result?.currency&&r.result.currency!=='IDR')d.append(el('p','Nominal asli · '+(r.result.original_amount??'—')+' · Mata uang · '+r.result.currency+'. Periksa bukti kurs dan nilai rupiah sebelum menyetujui.'));
 if(r.result?.date_text)d.append(el('p','Tanggal pada bukti · '+r.result.date_text+(r.result.date_conflict?' · Periksa perbedaan tanggal':'')));
 if(item.file_id){const b=el('button','Lihat kuitansi asli',{type:'button',className:'secondary'});b.onclick=()=>{if(d.querySelector('img'))return;const img=el('img',undefined,{src:api+'/'+current.id+'/files/'+item.file_id+'?image_page='+item.page,alt:'Kuitansi '+r.receipt_no+' halaman '+item.page});img.style.maxWidth='100%';img.onerror=()=>{img.remove();d.append(el('p','Gambar halaman belum dapat ditampilkan. Unduh PDF untuk memeriksa bukti ini.'));};d.append(img);};d.append(b);}if(r.manual){d.append(el('p',(r.manual.status==='matched'?'Cocok · dikonfirmasi pelapor':'Perlu diperbaiki')+' · '+r.manual.actor_name+' · '+new Date(r.manual.created_at).toLocaleString('id-ID')));if(r.manual.fields?.length)d.append(el('p','Bidang perbaikan: '+r.manual.fields.map(f=>({receipt_no:'Nomor kuitansi',recipient:'Penerima',amount:'Jumlah',date:'Tanggal',description:'Uraian',other:'Lainnya'})[f]||f).join(', ')));if(r.manual.note)d.append(el('p',r.manual.note));}

 const suggested=String(r.result?.recipient||'').trim();
 if(reportEditable()&&!item.recipient&&!r.issues.length&&suggested&&!r.result?.error){
  const use=el('button','Gunakan penerima: '+suggested,{type:'button',className:'secondary'});
  use.onclick=()=>run(async()=>{
   if(dirty)throw Error('Simpan perubahan draf terlebih dahulu.');
   const updated=report.items.map((line,index)=>index===r.index?{...line,recipient:suggested}:line);
   current=await request('/'+current.id+'/report','POST',{version:current.version,items:updated,report_date:report.report_date,report_number:report.report_number,notes:report.notes});
   await reload();render();notice('Penerima disimpan ke draf PJUM.');
  });
  d.append(use);
 }
 if(reportEditable()&&r.read&&(r.manual||r.pending)){
  const actions=el('div',undefined,{className:'receipt-manual-review'}),match=el('button','Saya sudah periksa dan semua data cocok',{type:'button',className:'secondary'}),fix=el('button','Ada data yang perlu diperbaiki',{type:'button',className:'secondary'});
  const save=async(status,note='',fields=[])=>{if(dirty)throw Error('Simpan perubahan draf terlebih dahulu.');current=await request('/'+current.id+'/receipt_review','POST',{version:current.version,index:r.index,status,note,fields});await reload();render();showScanProgress(pjumReviewSummary(reviewQueue(current),current.report?.items?.length));notice(status==='matched'?'Kuitansi '+r.receipt_no+' dikonfirmasi cocok.':'Kuitansi '+r.receipt_no+' ditandai perlu diperbaiki.');};
  if(internalReceiptNumber(r,item,report.items)){
   const note='Bukti asli tanpa nomor tercetak. Nomor urut internal '+item.receipt_no+' sesuai baris rincian Excel dan halaman PDF '+item.page+'. Penerima, nominal dan tanggal telah diperiksa.';
   const internal=el('button','Konfirmasi nomor urut internal · halaman '+item.page,{type:'button',className:'secondary'});
   internal.onclick=()=>{if(confirm(note+' Simpan konfirmasi pelapor untuk kuitansi ini?'))run(()=>save('matched',note));};
   actions.append(internal);
  }
  match.disabled=!!r.issues.length;match.onclick=()=>run(()=>save('matched'));fix.onclick=()=>{if(actions.querySelector('textarea'))return;const fields=el('fieldset'),legend=el('legend','Pilih data yang perlu diperbaiki');fields.append(legend);for(const [value,title] of [['receipt_no','Nomor kuitansi'],['recipient','Penerima'],['amount','Jumlah'],['date','Tanggal'],['description','Uraian'],['other','Lainnya']]){const label=el('label'),input=el('input',undefined,{type:'checkbox',value});input.checked=!!r.manual?.fields?.includes(value);label.append(input,document.createTextNode(title));fields.append(label);}const note=el('textarea',undefined,{placeholder:'Jelaskan data yang tidak cocok dan perbaikan yang diperlukan',maxLength:2000,ariaLabel:'Catatan perbaikan kuitansi '+r.receipt_no}),submit=el('button','Simpan catatan perbaikan',{type:'button'});submit.onclick=()=>run(()=>{if(!note.value.trim())throw Error('Isi catatan perbaikan.');const selected=[...fields.querySelectorAll('input:checked')].map(e=>e.value);if(!selected.length)throw Error('Pilih bidang data yang perlu diperbaiki.');return save('needs_fix',note.value,selected);});note.value=r.manual?.note||'';actions.append(fields,note,submit);};actions.append(match,fix);d.append(actions);
 }compare.append(d);}box.append(compare);
 const preview=el('details',undefined,{className:'pjum-report-preview'});preview.open=sent;preview.append(el('summary','Pratinjau rincian laporan · '+report.items.length+' kuitansi'));const scroll=el('div',undefined,{className:'scroll'}),table=el('table'),head=el('tr');for(const title of ['Kuitansi','Tanggal','Penerima / uraian','Jumlah','Bukti'])head.append(el('th',title));const thead=el('thead');thead.append(head);table.append(thead);const tbody=el('tbody');for(const i of report.items){const tr=el('tr'),description=el('td',i.recipient||'');description.append(el('small',i.description));tr.append(el('td',i.receipt_no),el('td',i.date),description,el('td',money(i.subtotal)));const proof=el('td');if(i.file_id)proof.append(el('a','Buka kuitansi',{href:api+'/'+current.id+'/files/'+i.file_id+'?preview=1#page='+i.page,target:'_blank',rel:'noopener'}));tr.append(proof);tbody.append(tr);}table.append(tbody);scroll.append(table);preview.append(scroll);box.append(preview);
 const files=el('div',undefined,{className:'pjum-saved-files'});for(const mime of ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/pdf']){const f=visibleFiles(current).filter(f=>f.purpose==='pjum'&&f.mime===mime).at(-1);if(f)files.append(el('a',(mime==='application/pdf'?'Pratinjau kuitansi: ':current.drive?.files?.some(d=>d.file_id===f.id&&d.status==='archived')?'Buka Excel PJUM di Drive: ':'Unduh Excel PJUM: ')+(f.archive_name||f.filename),{href:current.drive?.files?.find(d=>d.file_id===f.id&&d.status==='archived')?.web_url||api+'/'+current.id+'/files/'+f.id+(mime==='application/pdf'?'?preview=1':''),target:'_blank',rel:'noopener'}));}const workbook=current.files.filter(f=>f.purpose==='pjum'&&f.mime==='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').at(-1);
 if(workbook&&report.items.some(i=>i.recipient))files.append(el('a','Unduh salinan Excel dengan penerima',{href:api+'/'+current.id+'/files/'+workbook.id+'?recipients=1'}));
 box.append(files);

 const refunds=(current.files||[]).filter(f=>f.purpose==='settlement');
 if(current.total>report.total&&!refunds.length)box.append(el('p','Unggah bukti pengembalian sisa UM sebelum mengirim PJUM.',{className:'note'}));
 if(reportEditable()||current.total>report.total||refunds.length){
 const section=el('section',undefined,{className:'panel'});section.append(el('h3','Pengembalian sisa UM'));
 section.append(el('p','Sisa dana: '+money(Math.max(0,current.total-report.total))+'. Bukti pengembalian dicatat terpisah dari biaya kegiatan dan diverifikasi oleh Riena.'));
 const refund=current.postedRefund;
 if(refund){
  const bankUrl='/finance/journal?view=rekonsiliasi-bank&mutasi=semua&bulan='+encodeURIComponent(refund.date.slice(0,7))+'#mutasi-'+encodeURIComponent(refund.bankId);
  const journalUrl='/finance/journal?view=jurnal&status=posted#'+encodeURIComponent(refund.journalId);
  section.append(el('p','Pengembalian dibukukan · '+money(refund.amount)+' · '+refund.date));
  const links=el('p');
  links.append(el('a','Mutasi Mandiri '+refund.bankId,{href:bankUrl}),document.createTextNode(' · '),el('a','Jurnal '+refund.journalId,{href:journalUrl}));
  section.append(links);
 }
 for(const file of refunds)section.append(el('a','Lihat bukti pengembalian: '+file.filename,{href:current.drive?.files?.find(d=>d.file_id===file.id&&d.status==='archived')?.web_url||api+'/'+current.id+'/files/'+file.id+'?preview=1',target:'_blank',rel:'noopener'}));
 if(reportEditable()&&current.total>report.total){
 const label=el('label','Bukti pengembalian sisa UM (PDF, JPG, PNG)'),picker=el('input',undefined,{type:'file',accept:'.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png'});
 picker.onchange=()=>run(async()=>{const file=picker.files[0];if(!file)return;if(dirty)throw Error('Simpan rincian PJUM sebelum mengunggah bukti.');if(!/\.(pdf|jpe?g|png)$/i.test(file.name))throw Error('Gunakan PDF, JPG, atau PNG.');await sendFile(file,'settlement');dirty=false;await reload();render();notice('Bukti pengembalian tersimpan. Riena akan memverifikasinya; biaya kegiatan tetap sama.');});
 label.append(picker);section.append(label,el('p','Jika ada sisa UM, unggah bukti pengembaliannya sebelum mengirim PJUM. Jika sisa Rp0, bukti ini opsional.'));
 }
 box.append(section);
 }

 if(current.drive?.enabled){
 const archive=el('section',undefined,{className:'panel'});archive.append(el('h3','Arsip Google Drive'));
 const archived=new Map((current.drive.files||[]).map(f=>[f.file_id,f]));
 for(const file of visibleFiles(current)){const state=archived.get(file.id),line=el('p',file.filename+' — '+(state?.status==='archived'?'Tersimpan di Drive':state?.status==='error'?'Perlu sinkronisasi ulang':'Menunggu penyimpanan Drive'));if(state?.status==='archived'&&state.web_url)line.append(el('a',' Buka di Google Drive',{href:state.web_url,target:'_blank',rel:'noopener'}));archive.append(line);}
 const prior=[...(current.receipt_history||[]),...priorReceiptVersions(current)];
 if(prior.length){
  const history=el('details');
  history.append(el('summary','Riwayat versi kuitansi ('+prior.length+')'));
  for(const file of prior){
   const state=archived.get(file.id);
   const href=state?.status==='archived'&&state.web_url||api+'/'+current.id+'/files/'+file.id+'?preview=1';
   const entry=el('p');
   entry.append(el('a',file.filename,{href,target:'_blank',rel:'noopener'}));
   history.append(entry);
  }
  archive.append(history);
 }
 const sync=el('button','Sinkronkan arsip Drive',{type:'button',className:'secondary'});sync.onclick=()=>run(async()=>{current=await request('/'+current.id+'/drive','POST',{});render();});archive.append(sync);box.append(archive);
 }
 for(const r of ready.missing)box.append(el('p','Kuitansi '+r.receipt_no+': '+r.issues.join('; '),{className:'note'}));
 const flagged=checks?.rows.filter(r=>r.warnings.length||r.notes?.length)||[];if(flagged.length){const d=el('details',undefined,{className:'pjum-read-notes'});d.append(el('summary','Catatan pembacaan otomatis · '+ready.read+'/'+ready.total+' terbaca sebelum koreksi'),el('p','Kelengkapan berkas berbeda dari kesesuaian isi. Catatan informasi dan riwayat tidak menambah antrean.'));for(const r of flagged){const line=el('p','Kuitansi '+r.receipt_no+': '+[...r.warnings,...(r.notes||[])].join('; ')),i=report.items[r.index];if(i?.file_id)line.append(el('a',' Buka bukti',{href:api+'/'+current.id+'/files/'+i.file_id+'?preview=1#page='+i.page,target:'_blank',rel:'noopener'}));d.append(line);}box.append(d);}
 if(report.report_date>date())box.append(el('p','Tanggal laporan '+report.report_date+' belum tiba. Perbaiki tanggal laporan jika keliru.',{className:'note'}));if(checks?.unresolved)box.append(el('p',checks.unresolved+' kuitansi memiliki catatan yang akan diteruskan kepada Riena untuk diperiksa.',{className:'note'}));
 if(report.report_date>date())box.append(el('p','Laporan dapat dikirim mulai '+report.report_date,{className:'note'}));
 if(ready.unread.length&&!report.notes?.trim())box.append(el('p','Ada bukti yang belum terbaca. Catatan ini diteruskan kepada Riena untuk pemeriksaan.',{className:'note'}));
 if((ready.blocked||checks?.rows.some(r=>r.pending&&(!r.read||flaggedFields(r).length)))&&reportEditable()){const retry=el('button','Baca ulang kuitansi yang belum lengkap',{type:'button',className:'secondary'});retry.onclick=()=>run(()=>scanSavedReport(results.filter(r=>r.pending&&(!r.read||flaggedFields(r).length)).map(r=>report.items[r.index]).filter(i=>i?.file_id&&i.page).map(i=>i.file_id+':'+i.page)));box.append(retry);}
 if(reportEditable()&&current.status==='pjum_draft'){addReportSource(box);const label=el('label'),ack=el('input',undefined,{id:'preview-confirmed',type:'checkbox'});ack.onchange=()=>{$('#send-pjum').disabled=busy||dirty||ready.blocked||!ack.checked;};label.append(ack,document.createTextNode('Saya telah melihat rincian Excel dan kuitansi serta memeriksa catatan perbedaannya.'));box.append(label);const send=el('button','Laporkan PJUM untuk pemeriksaan',{id:'send-pjum',type:'button',disabled:true});send.onclick=()=>run(()=>{if(!$('#preview-confirmed').checked)throw Error('Lihat dokumen dan konfirmasi pemeriksaan terlebih dahulu.');return act('report_submit');});box.append(send,el('p','Laporan akan tersedia di akun Riena untuk diperiksa. Jika pesan asli ditautkan, sistem memeriksa To dan CC sebelum mengirim notifikasi.',{className:'footnote'}));}
 if(sent){const back=el('button','Laporkan PJUM lain',{type:'button',className:'secondary'});back.onclick=()=>$('#new-pjum').click();box.append(back);}
 if(sent&&current.creator===me.id){const draftUrl=pjumEmailDraft(current,me.email);if(draftUrl)box.append(el('a','Buka draf pengingat manual',{href:draftUrl,target:'_blank',rel:'noopener',className:'secondary'}));box.append(el('p','Gunakan draf hanya jika perlu mengirim pengingat tambahan.',{className:'footnote'}));}if(sent)box.append(el('p',current.status==='pjum_submitted'?'Laporan tersedia untuk Riena — menunggu pemeriksaan.':labels[current.status],{className:'pjum-delivery'}));
}
$('#new-pjum').onclick=()=>run(async()=>{
 if(dirty&&!confirm('Buka pelaporan baru dan abaikan perubahan yang belum disimpan?'))return;
 setMode(true);current=null;pjumSelection=null;dirty=false;await reload();$('#quick-pjum').hidden=false;$('#detail').hidden=true;$('#empty').hidden=false;$('#pair-form').hidden=false;$('#pair-result').replaceChildren();$('#pair-uploads').open=true;$('#pair-progress').textContent='';renderPairSummary();$('#quick-pjum').scrollIntoView({behavior:'smooth',block:'start'});
});
$('#pair-form').onsubmit=e=>{e.preventDefault();run(async()=>{
 const excel=$('#pair-excel').files[0],receipts=$('#pair-receipts').files[0];if(dirty)throw Error('Ada perubahan manual yang belum disimpan. Simpan rincian atau muat ulang sebelum memproses berkas.');
 const {processPjumPair}=await import('/pjum-pair.js');
 const progress=s=>$('#pair-progress').textContent=s;$('#quick-pjum').setAttribute('aria-busy','true');$('#pjum-form').querySelectorAll('input,select,textarea').forEach(e=>e.disabled=true);$('#pair-form').querySelectorAll('input').forEach(e=>e.disabled=true);
 try{
  current=await processPjumPair({indexPDF:async(row,file)=>(await request('/'+row.id+'/receipt_layout','POST',{version:row.version,file_id:file.id,offset:0,indexOnly:true})).index,classify:async(row,file,offset)=>(await request('/'+row.id+'/receipt_layout','POST',{version:row.version,file_id:file.id,offset})).kinds,excel,receipts,refund:$('#pair-refund').files[0],selected:current&&reportEditable()?current:pjumSelection,
   preview:async file=>{const r=await fetch(api+'/pjum_preview',{method:'POST',body:file}),p=await r.json();if(!r.ok)throw Error(p.error||'Excel belum dapat dibaca.');return p;},
   resolve:async um_number=>(current=await request('/pjum_resolve','POST',{um_number})),
   upload:async(row,file,purpose='pjum')=>{current=row;await sendFile(file,purpose);return current;},
   save:async(row,report)=>(current=await request('/'+row.id+'/report','POST',{version:row.version,...report})),
   background:async row=>{dirty=false;return monitorJob(row,true);},progress});
  dirty=false;render();$('#pjum-manual').open=false;$('#receipt-notes').open=false;notice('Draf PJUM tersimpan. Tinjau hasil pemeriksaan sebelum mengirim.');
 }catch(error){if(current){dirty=false;await reload();render();$('#pjum-manual').open=/Jumlah halaman|rincian|Nomor kuitansi|Penerima/i.test(error.message);}progress(error.message);throw error;}finally{$('#quick-pjum').setAttribute('aria-busy','false');$('#pair-form').querySelectorAll('input').forEach(e=>e.disabled=false);}
});};

function renderReviewSummary(){
 const box=$('#simple-pjum-review'),review=!!current?.report&&!reportEditable()&&new URLSearchParams(location.search).get('view')!=='um'&&(me.finance||me.director&&(new URLSearchParams(location.search).get('id')===current.id||new URLSearchParams(location.search).get('view')==='review'))&&['pjum_submitted','pjum_checked','pjum_returned','settlement','closed'].includes(current.status);
 document.body.classList.toggle('pjum-review',review);document.body.classList.toggle('pjum-settlement',review&&current.status==='settlement');
 box.hidden=!review;box.replaceChildren();if(!review)return;
 $('#advanced-workspace').open=true;$('#quick-pjum').hidden=true;$('#detail').hidden=false;document.body.classList.remove('pjum-mode');
 $('#page-title').textContent='Pemeriksaan PJUM';$('#page-description').textContent='Periksa ringkasan dan dokumen laporan, lalu catat hasil pemeriksaan.';
 $('#title').textContent=(current.payload.activity||'').replace(/^(?:pengajuan\s+)?(?:uang\s+muka|UM)\b[\s:–—-]*/i,'');
 const report=current.report,difference=current.total-report.total,summary=el('div',undefined,{className:'pair-summary'});
 for(const [label,value] of [['UM diterima',money(current.total)],['Realisasi pengeluaran',money(report.total)],[difference<0?'Kekurangan dana':'Sisa UM',money(Math.abs(difference))],['Tanggal laporan',report.report_date]]){const card=el('div',label);card.append(el('strong',value));summary.append(card);}
 box.append(summary,el('p','Laporan memuat '+report.items.length+' kuitansi dengan total realisasi '+money(report.total)+'.'),el('h3','Dokumen untuk diperiksa'));
 const documents=el('div',undefined,{className:'review-documents'}),files=visibleFiles(current).filter((f,index,all)=>f.purpose==='settlement'||f.purpose==='pjum'&&(f.mime==='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'?!all.slice(index+1).some(next=>next.purpose==='pjum'&&next.mime===f.mime):report.items.some(item=>item.file_id===f.id)));
 for(const file of files){
 const archive=current.drive?.files?.find(d=>d.file_id===file.id&&d.status==='archived'),excel=file.mime==='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',label=file.purpose==='settlement'?'Bukti pengembalian sisa UM':excel?'Laporan Excel':file.mime==='application/pdf'?'PDF kuitansi':'Dokumen pendukung';
 const card=el('article'),url=archive?.web_url||api+'/'+current.id+'/files/'+file.id+(excel?'':'?preview=1');
 card.append(el('strong',label),el('p',file.archive_name||file.filename),el('a',excel?(archive?'Buka Excel di Drive':'Unduh Excel'):'Lihat dokumen',{href:url,target:'_blank',rel:'noopener',className:'secondary'}));documents.append(card);
 }
 if(!files.length)documents.append(el('p','Dokumen laporan belum tersedia.'));box.append(documents);
 if(printDocument('pjum'))box.append(pjumPrintButton());
 if(difference===0)box.append(el('p','Tidak ada sisa UM yang perlu dikembalikan.',{className:'footnote'}));
 else if(difference<0)box.append(el('p','Selisih penggantian biaya '+money(-difference)+'. Gunakan penyelesaian PJUM ini. Jangan ajukan KPB atau UM lagi untuk biaya yang sama.',{className:'note'}));
 else if(difference>0&&!files.some(f=>f.purpose==='settlement'))box.append(el('p','Bukti pengembalian sisa UM belum dilampirkan.',{className:'note'}));
 if(me.director&&current.status==='pjum_submitted')box.append(el('p','Menunggu pemeriksaan Bu Riena.',{className:'note'}));
}

function internalReceiptNumber(r,item,items){
 const n=r.index+1;
 return r.read&&!r.manual&&!r.issues.length&&r.warnings.length===1&&r.warnings[0]==='Nomor kuitansi perlu diperiksa'
  &&!r.result?.receipt_no&&!r.result?.error&&r.result?.document_type!=='spk'
  &&r.comparisons?.length===4&&r.comparisons.some(c=>c.field==='receipt_no'&&c.status==='Belum terbaca')
  &&['recipient','amount','date'].every(field=>r.comparisons.some(c=>c.field===field&&c.status==='Cocok'))
  &&!!item.file_id&&String(item.receipt_no)===String(n)&&Number(item.page)===n
  &&items.filter(i=>Number(i.receipt_no)===n).length===1
  &&items.filter(i=>i.file_id===item.file_id&&Number(i.page)===n).length===1;
}

// Derive the review queue without changing evidence, attestations or submission gates.
function reviewQueue(data){
 const checks=data?.checks;
 if(!checks?.rows)return checks;
 const rows=checks.rows.map(r=>{
  const item=data.report?.items?.[r.index];
  if(!item||!r.comparisons?.length)return r;
  const cols=r.comparisons, core=['amount','date','receipt_no'].map(f=>cols.find(c=>c.field===f));
  const ok=core.every(c=>c?.status==='Cocok')&&cols.every(c=>c.status==='Cocok'||(c.field==='recipient'&&c.status==='Tidak tercantum di Excel'));
  const notes=(r.notes||[]).map(n=>n.startsWith('Uraian Excel dan hasil')?'Redaksi uraian berbeda. Bandingkan konteks kegiatan bila diperlukan.':n);
  const key=JSON.stringify([item.file_id,item.page,item.receipt_no,item.recipient,item.date,item.subtotal,item.description]);
  const entry=data.events?.findLast(e=>e.action==='ocr_correction'&&e.snapshot.key===key&&e.snapshot.field==='amount')?.snapshot;
  const signed=entry?.note?.match(/(\d+) baris penerima bertanda tangan\s*[×x]\s*Rp\s*(\d{1,3}(?:\.\d{3})+|\d+)\b/i);
  const collective=ok&&core.every(c=>c.visual===c.expected)&&signed&&entry.value===item.subtotal&&Number(signed[1])>1&&Number(signed[1])*Number(signed[2].replaceAll('.',''))===item.subtotal;
  const warnings=r.warnings.filter(w=>{
   if(w.startsWith('Penerima tidak tercantum di Excel')&&cols.some(c=>c.field==='recipient'&&c.status==='Tidak tercantum di Excel'))return false;
   if(ok&&w.startsWith('Hasil baca ulang berubah')&&!r.result?.error){notes.push(w.replace('. Periksa bukti asli',' (riwayat)'));return false;}
   if(collective&&w==='Halaman SPK, periksa pemetaan kuitansi.'&&w===r.result?.error){notes.push('Daftar pembayaran kolektif sesuai koreksi visual. '+entry.note);return false;}
   return true;
  });
  const confirmed=r.resolved&&r.manual?.status==='matched';
  const pending=!!(r.issues.length||r.manual?.status==='needs_fix'||(!confirmed&&(!ok||!r.read||warnings.length||r.result?.error&&!collective)));
  return {...r,notes,warnings,pending,status:r.issues.length||r.manual?r.status:pending?'Perlu diperiksa':core.some(c=>c.rawStatus)?'Cocok setelah koreksi visual':'Data cocok'};
 });
 return {...checks,rows,unresolved:rows.filter(r=>r.pending!==false).length,matched:rows.filter(r=>r.pending===false&&!r.manual).length};
}
function pjumReviewSummary(checks,total){
 const rows=checks?.rows||[];
 if(!total||rows.length!==total)return 'Menunggu hasil pemeriksaan lengkap.';
 const confirmed=rows.filter(r=>r.resolved&&r.manual?.status==='matched'&&!r.issues?.length).length;
 const pending=rows.filter(r=>r.pending??(r.issues?.length||r.manual?.status==='needs_fix'||!(r.resolved&&r.manual?.status==='matched')&&(!r.read||r.result?.error||r.warnings?.length||!r.comparisons?.length||r.comparisons.some(c=>c.status!=='Cocok')))).length;
 const prefix=rows.some(r=>r.comparisons?.some(c=>c.field==='amount'))?'Nominal cocok '+rows.filter(r=>r.comparisons?.some(c=>c.field==='amount'&&c.status==='Cocok')).length+'/'+total+' · ':'';
 return prefix+Math.max(pending,checks.unresolved||0)+' kuitansi perlu ditinjau · '+confirmed+' dikonfirmasi pelapor dari '+total+' kuitansi.';
}
