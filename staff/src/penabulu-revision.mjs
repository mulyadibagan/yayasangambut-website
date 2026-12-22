const account='117 · Uang muka kegiatan',bank='1102 · Bank';
const specs=[
 {um:'UM-2026-EMAIL-005',number:'02/YG_PPR/06/26',amount:4991500000,refund:8500000,date:'2026-06-25',paid:'2026-06-11',index:70,
 payment:'JV-UM-2026:70-UM-2026-EMAIL-005',email:'19eff23e2afaa004',file:'1VivOyfkcHh-i9NgsJ_yQJdY8q06zSBvL',
 receipts:['1NgE6xOHcZ_zIn0unX3ICvq21AN_6uRt5','1Z9_azSGfRLVoSpyz3RmsWp3ykqVOyrRC'],
 note:'Bukti menara 3 · nota halaman 7 dan rincian halaman 6 Rp45.000 + Rp240.000 = Rp285.000. Koreksi J45 tanpa mengubah total. Setoran Rp85.000 sudah dibukukan.'},
 {um:'UM-2026-EMAIL-025',number:'05/YG_PPR/09/26',amount:400000000,refund:0,date:'2026-09-07',paid:'2026-09-04',index:113,
 payment:'JV-M-6d6cdcc5-c22e-4370-8500-e9a67dbea007',email:'1a07a2d16c306e55',file:'1-x162kPKKSS3Tgt6MhzVITmA9dpirq3A',
 receipts:['1nZaMJqvd0GHtv4c2AsOfH-imZCj0vK7j'],
 note:'Gaji Agustus · empat kuitansi 3 September 2026. Tanggal pelapor dikoreksi. Donasi terpisah.'}
];
const url=s=>'https://docs.google.com/spreadsheets/d/'+s.file+'/edit';
const proof=s=>s.receipts.map(id=>'https://drive.google.com/file/d/'+id+'/view');
const base=id=>String(id||'').split(':').slice(0,2).join(':');
export function revisionFor(u,r,project){
 const s=specs.find(x=>x.um===u.id);
 if(!s||!r?.id||u.workflowId||r.workflowId||r.parentUmId!==u.id||r.type!=='PJUM'||u.type!=='UM'||
    r.status!=='Perlu Revisi'||project(u.project)!=='PENABULU'||project(r.project)!=='PENABULU'||
    Number(u.advanceAmount??u.amount)*100!==s.amount+s.refund||Number(r.actualAmount??r.amount)*100!==s.amount||
    (r.advanceAmount&&Number(r.advanceAmount)*100!==s.amount+s.refund)||
    !(r.sourceEmailId===s.email||r.documentUrl?.includes('/'+s.file+'/')||
      (s.index===70?r.id==='PJUM-2026-002':r.documentNumber===s.number)))return;
 return s;
}
export function applyCorrections(records,project){
 for(const s of specs){
  const u=records.get(s.um),reports=[...records.values()].filter(r=>r.type==='PJUM'&&r.parentUmId===s.um&&!r.archiveCopyOf);
  if(!u||reports.length!==1||!revisionFor(u,reports[0],project))continue;
  const r=reports[0];
  Object.assign(r,{verifiedProjectSubmission:true,documentUrl:url(s),documentNumber:s.number,advanceAmount:(s.amount+s.refund)/100});
 }
}
export function penabuluPlan({entries,register,documents,project},closed,issues){
 const list=register?.records||[],result=[];
 for(const p of register?.projects||[])if(p.id==='PENABULU')for(const req of p.requests){
  const u=list.find(x=>x.id===req.id),r=list.find(x=>x.id===req.reports?.[0]?.id);
  const s=u&&revisionFor(u,r,project);
  if(!s)continue;
  const refs=s.refund?['2026:70','2026:75']:['2026:113'];
  const source='JV-PJUM-'+r.id;
  const checks=(ref,date,amount,debit,credit,key)=>{
   const matches=entries.filter(e=>base(e.bankId)===ref&&project(e.project)==='PENABULU');
   const e=matches[0];
   return matches.length===1&&e.posted&&e.source===key&&e.date===date&&e.debit===debit&&e.credit===credit&&
    e.amount===amount&&(!e.requestId||e.requestId===u.id)&&documents.get(e)?.size;
  };
  const debit=s.refund?'5201 · Beban kegiatan program':'511 · Beban gaji';
  const conflict=entries.some(e=>e.source===source||e.reports?.some(a=>a.id===r.id||a.url?.includes('/'+s.file+'/'))||
    (!e.bankId&&(e.requestId===u.id||project(e.project)==='PENABULU'&&
     (e.relatedMovements?.some(id=>refs.includes(base(id)))||e.amount===s.amount&&(e.credit===account||e.debit===debit)))));
  const ready=!conflict&&req.reports.length===1&&req.paid&&req.underReview===s.amount&&!req.approved&&!req.draft&&!req.reimbursement&&
    req.refund===s.refund&&req.amount===s.amount+s.refund&&
    !closed.some(c=>c.month===s.date.slice(0,7))&&!issues.some(x=>[u.id,r.id,...refs].includes(x.id))&&
    checks(refs[0],s.paid,req.amount,account,bank,s.payment)&&
    (!s.refund||checks(refs[1],s.date,s.refund,bank,account,'JV-M-fc040385-3ad4-497a-a526-048eb605447d'));
  const decision={report:r.id,um:u.id,project:p.id,amount:s.amount,advance:req.amount,refund:s.refund,title:u.title,previous:r.status,note:s.note};
  const line={source,date:s.date,amount:s.amount,project:p.id,kind:'pjum',stage:'Realisasi PJUM',requestId:u.id,advance:req.number,url:req.url||url(s),
   debit,credit:account,relatedMovements:refs,reviewedRealization:true,correction:s.note,
   reports:[{id:r.id,number:s.number,url:url(s),amount:s.amount}],supporting:proof(s).map((url,i)=>({number:'Bukti '+(i+1),url}))};
  result.push({ready,decision,line,s});
 }
 return result;
}
export function revisionPanel(items,rev){
 if(!items.length)return '';
 return '<section><h2>Finalisasi revisi Penabulu</h2><form method="post"><input type="hidden" name="action" value="pen-rev"><input type="hidden" name="rev" value="'+rev+'">'+
 items.map(({ready,line,s})=>'<p><a href="'+url(s)+'">'+s.number+'</a> · '+s.date+' · Rp'+(s.amount/100).toLocaleString('id-ID')+' · '+line.debit+' / kredit 117<br>'+s.note+' '+
 proof(s).map((v,i)=>'<a href="'+v+'">Bukti '+(i+1)+'</a>').join(' ')+
 (ready?'<label><input type="checkbox" name="um" value="'+s.um+'">Setujui dan bukukan</label>':' · Periksa pasangan UM, setoran, periode atau jurnal terkait')+'</p>').join('')+
 (items.some(x=>x.ready)?'<button>Finalkan revisi terpilih tanpa transaksi bank</button>':'')+'</form></section>';
}
