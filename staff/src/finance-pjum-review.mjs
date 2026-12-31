// Reviewed pairs from the Mandiri reconciliation. IDs locate evidence only.
// Never infer an expense from a bank amount or create another cash movement.
const december=new Map([
 ['PJUM-WORKFLOW-b4397146-3c90-42a0-993e-289c778374a7',['APRIL',143,157,2137870000,2497130000]],
 ['PJUM-WORKFLOW-3a225c65-206f-4082-9f85-0c5c73798c89',['YG',144,158,2922041300,12138000]]
]);
const spm05='PJUM-WORKFLOW-a06763dc-b158-4942-a4cc-2f6ef64e30b1';
const dayunService='522 · Beban jasa profesional';
const dayun03='PJUM-WORKFLOW-0438be4b-74b2-4aa8-8a65-1b36a6772840';
const links=new Map([
 [dayun03,['APRIL',151]],
 [spm05,['SPMCLS',136]],
 ...december,
 ['PJUM-2026-EMAIL-017',['ARC3',21,24]],['PJUM-2026-EMAIL-010',['ARC3',40,48]],
 ['PJUM-2026-EMAIL-002',['ARC3',58,85]],['06/YG_ARC3/08/2026',['ARC3',73,94]],
 ['07/YG_ARC3/07/2026',['ARC3',83]],['10/YG_ARC3/11/2026',['ARC3',127]],
 ['PJUM-2026-EMAIL-015',['PPCF',26,32]],['PJUM-2026-EMAIL-011',['PPCF',35,41]],
 ['PJUM-2026-003',['PENABULU',80,89]],['PJUM-2026-EMAIL-004',['SPMCLS',71,81]],
 ['02/YG_SPMCLS/07/2026',['SPMCLS',84]],['03/YG_SPMCLS/08/2026',['SPMCLS',101,110]],
 ['PJUM-2026-EMAIL-006',['RESTO',70]],['PJUM-2026-EMAIL-020',['YG',6]],
 ['PJUM-2026-EMAIL-021',['YG',3]],['02/YG_Sav/11/2026',['YG',135]]
]);
const returns=new Map([['PJUM-2025-020',0],['05/YG_PPCF/01/2026',4],
 ['06/YG_PPCF/01/2026',8],['04/YG_SPM/12/2025',2]]);
const account='117 · Uang muka kegiatan',bank='1102 · Bank';
const bankId=e=>String(e.bankId||'').split(':').slice(0,2).join(':');
function reportDate(value){
 const s=String(value||'');
 const match=s.match(/^(\d{1,2}) (Jan|Feb|Mar|Apr|Mei|Jun|Jul|Agu|Sep|Okt|Nov|Des) (20\d\d)\b/);
 if(match)return match[3]+'-'+String(1+'Jan Feb Mar Apr Mei Jun Jul Agu Sep Okt Nov Des'.split(' ').indexOf(match[2])).padStart(2,'0')+'-'+match[1].padStart(2,'0');
 return /^20\d\d-\d\d-\d\d/.test(s)?s.slice(0,10):'';
}
// Each opening component is backed by one posted credit, never another withdrawal.
function openingItems(register,entries,documents,project,request,report,item,record){
 const specs=new Map([
  ['PJUM-2026-EMAIL-022',['PPCF',8]],['PJUM-2025-SPM25-04',['SPM25',2]],
  ['PJUM-2025-020',['ARC3',0]],['05/YG_PPCF/01/2026',['PPCF',4]]]);
 const spec=specs.get(report.id)||specs.get(report.number);
 if(!spec||!register.opening?.rows)return;
 const [fund,id]=spec;
 const refs=['2026:'+id];
 const matched=entries.filter(e=>bankId(e)===refs[0]);
 const receipt=matched[0];
 if(matched.length!==1||!documents.get(receipt)?.size||!receipt.posted||receipt.credit!==account||
    receipt.debit!==bank||project(receipt.project)!==fund||receipt.amount<=0)return;
 const opening=register.opening.rows.filter(o=>o.code==='117'&&o.date==='2026-01-01'&&!o.c&&o.notes?.includes(request.id));
 item.refs=refs;
 if((request.id==='UM-2025-021'&&id===4||request.id==='UM-2025-022'&&id===0)&&opening.length===1&&
    opening[0].d*100===receipt.amount&&request.amount-report.amount===receipt.amount&&request.refund===receipt.amount){
  item.reason='Saldo awal hanya sisa UM · setoran cocok. Jangan bukukan beban kembali.';
  item.settled=receipt.source;
  return;
 }
 if(request.id!=='UM-2025-023'||![2,8].includes(id)||opening.length!==2||request.reports.length!==2||
   request.reports.some(x=>!x.approved)||request.reimbursement||request.draft||request.underReview||!request.paid||
   request.amount!==request.approved+request.refund||request.amount!==opening.reduce((sum,o)=>sum+o.d*100,0)||
   opening.filter(o=>o.d*100===report.amount+receipt.amount&&o.name?.includes(id===8?'PPCF':'SPM')).length!==1||
   !item.date.startsWith('2026-01-')||report.amount<=0||!Number.isSafeInteger(report.amount))return;
 const url=report.url||(/^[a-f0-9]{12,24}$/i.test(record?.sourceEmailId||'')?'https://mail.google.com/mail/u/0/#all/'+record.sourceEmailId:null);
 if(!url||!/^https:\/\/|^\/finance\//.test(url)||entries.some(e=>!e.bankId&&(e.requestId===request.id||
  e.reports?.some(y=>y.id===report.id||y.url===url)||e.source==='JV-PJUM-'+report.id||
  (project(e.project)===fund&&e.credit===account&&e.amount===report.amount&&!independent(e)))))return;
 item.source=url;
 item.openingFund=fund;
 item.line={kind:'pjum',stage:'Realisasi PJUM',source:'JV-PJUM-'+report.id,date:item.date,dateBasis:'Tanggal laporan PJUM',project:fund,
  openingGroup:true,requestId:request.id,advance:request.number,url:request.url,reports:[{id:report.id,number:report.number,url,amount:report.amount}],
  amount:report.amount,debit:'5201 · Beban kegiatan program',credit:account,relatedMovements:refs};
 item.reason='Pilih kedua bagian UM gabungan · debit 5201, kredit 117';
}
// GL YG 2025 for Audit, revised 3 June 2026. Display only, never a posting source.
const audited2025=new Map([
 ['YG','001',30000000],['Wilmar Carbon Assessment','004',197800000],
 ['Aliansi Kolibri','010',59954400],
 ['ARC2','002',111550000],['ARC2','003',72200648],['ARC2','005',104250000],
 ['ARC2','006',43061500],['ARC2','007',98067500],['ARC2','008',71850000],
 ['ARC3','014A',63797400],['ARC3','014B',63600000],['ARC3','015A',127912000],
 ['ARC3','016',119356992],['ARC3','019',79655000],
 ['PPCF','009',43658870],['PPCF','011',108558870],['PPCF','012',75559500],
 ['PPCF','013',101914468],['SPM25','017',21300000],['SPM25','018',18200000]
].map(([project,id,value])=>['PJUM-2025-'+id,{project,amount:value*100}]));

export function auditSheet(request,report,project){
 const share=report.auditShare;
 if(share&&report.approved&&share.project===project&&share.amount===report.amount&&request.amount===report.amount)return share.sheet;
 if(!report.approved||!/^UM-2025-/.test(request.id))return null;
 const row=audited2025.get(report.id);
 if(row&&row.amount===report.amount&&row.project===project){
  return ({YG:'BB Lem',ARC2:'BB Aramco ok',ARC3:'BB Aramco ok',SPM25:'BB SPM_ok',PPCF:'BB PPCF Ok',
   'Wilmar Carbon Assessment':'BB WILMAR CARBON ASSESMENT OK','Aliansi Kolibri':'BB Kolibri Restorasi ok'})[project];
 }
 if(report.id==='PJUM-2025-015B'&&project==='SPM25'&&report.amount===4140000000&&
    request.amount===4141000000&&request.refund===1000000)return 'BB SPM_ok';
 if(report.id==='PJUM-2026-EMAIL-008'&&project==='Aliansi Kolibri'&&request.id==='UM-2025-013'&&
    request.amount===3000000000&&report.amount===request.amount)return 'BB Kolibri Restorasi ok';
 return null;
}
export const auditUrl='https://docs.google.com/spreadsheets/d/1OfaeExkNoIvixVHu8uwYDx2-0lucbW2M/edit';
const prepaid='1141 · Beban dibayar di muka';
const reviewed=new Map([
 ['PJUM-2026-EMAIL-006',[70,'UM-2026-RESTORASI-001','RESTO',500000000,'2026-06-11','2026-06-09','5201 · Beban kegiatan program','19eab5395e8b7b2c']],
 ['PJUM-2026-EMAIL-020',[6,'UM-2026-EMAIL-016','YG',3000000000,'2026-01-21','2026-02-10',prepaid,'19c464640395db23']],
 ['PJUM-2026-EMAIL-021',[3,'UM-2026-BANK-001','SPMCLS',327000000,'2026-01-13','2026-02-01',prepaid,'19c19b6375035f93']],
 ['PJUM-WORKFLOW-113d9d19-1155-466c-baff-706f759aa73b',[135,'MAIL-1A1D833EBC88B1FE','YG',4350000000,'2026-11-16','2026-11-17','1201 · Aset tetap — biaya perolehan']]
]);
export function reviewReports({register={},entries,documents,project=x=>x}){
 const list=[];
 const records=new Map((register.records||[]).map(x=>[x.id,x]));
 for(const p of register.projects||[])for(const r of p.requests)for(const report of r.reports||[]){
  if(!report.approved)continue;
  const key=links.has(report.id)||returns.has(report.id)?report.id:report.number;
  const [fund,paid,refund]=links.get(key)||[];
  const found=entries.filter(e=>e.stage==='Realisasi PJUM'&&e.reports?.some(y=>y.id===report.id));
  const refs=[paid,refund,returns.get(key)].filter(Number.isInteger).map(n=>'2026:'+n);
  const date=reportDate(report.date);
  const item={id:report.id,number:report.number,um:r.number,request:r.id,project:p.id,amount:report.amount,
   date,refs,source:report.url,reason:'Periksa dokumen dan akun realisasi'};
  if(found.length===1&&found[0].correction){
   item.refs=found[0].relatedMovements||[];
   item.date=found[0].date;
  }
  list.push(item);
  if(found.length&&auditSheet(r,report,p.id)){
   item.reason='Potensi pembukuan ulang beban audit 2025 · periksa jurnal terkait';
   continue;
  }
  if(found.length){
   const line=found[0];
   if(report.id===dayun03&&line.debit!==dayunService){
    item.reason='Periksa akun jasa pada jurnal yang sudah ada';continue;
   }
   if(line.openingGroup&&r.id==='UM-2025-023')item.openingFund=report.id==='PJUM-2026-EMAIL-022'?'PPCF':report.id==='PJUM-2025-SPM25-04'?'SPM25':null;
   const expected=reviewed.get(report.id);
   if(expected&&(line.debit!==expected[6]||line.project!==expected[2]||line.amount!==expected[3]||line.date!==(expected[4]>expected[5]?expected[4]:expected[5])||line.requestId!==expected[1]||!line.relatedMovements?.includes('2026:'+expected[0]))){
    item.reason='Periksa akun, tanggal dan referensi jurnal yang sudah ada';continue;
   }
   if(found.length===1&&line.requestId===r.id&&line.credit===account&&line.amount===report.amount&&
    project(line.project)===project(item.openingFund||p.id)){
    item.journal=line.source;item.reason=line.correction?'Dibukukan · '+line.correction:'Dibukukan';
   }else item.reason='Periksa jurnal yang sudah ada, termasuk pemisahan baris';
   continue;
  }
  if(report.auditShare||/^UM-2025-/.test(r.id)||/^PJUM-2025-/.test(report.id)||returns.has(key)){
   item.reason='UM tahun sebelumnya · cocokkan dengan GL audit dan saldo awal. Jangan ulangi beban.';
   const sheet=auditSheet(r,report,p.id);
   if(sheet){
    const clash=entries.some(e=>e.reports?.some(y=>y.id===report.id)||e.source==='JV-PJUM-'+report.id||
      (e.requestId===r.id&&e.stage==='Realisasi PJUM'));
    if(clash){item.reason='Periksa jurnal terkait arsip 2025 sebelum rekonsiliasi';continue;}
    item.auditSheet=sheet;
    if(report.auditShare){
     item.auditUrl='https://docs.google.com/spreadsheets/d/'+report.auditShare.file+'/edit';
     item.refs=[report.auditShare.bank];
     item.reason='Bagian dari mutasi gabungan GL 2025 · tanpa pembukuan ulang';
     continue;
    }
   }
   const audit=audited2025.get(report.id);
   if(audit&&audit.project===p.id&&audit.amount===report.amount&&/^UM-2025-/.test(r.id)){
    item.reason='Nominal sesuai GL audit 2025 · arsip periode sebelumnya. Tidak dijurnal ulang.';
    continue;
   }
   if(report.id==='PJUM-2025-015B'&&records.get(report.id)?.auditSplit&&report.amount===4140000000){
    item.reason='GL 2025 · SPM25 Rp41.400.000. Setoran 19 Nov Rp100.000 terdiri dari sisa UM Rp10.000 dan donasi lembaga Rp90.000. Tidak dijurnal ulang.';
    continue;
   }
   if(report.id==='PJUM-2026-EMAIL-008'&&r.id==='UM-2025-013'&&report.amount===3000000000&&r.amount===report.amount){
    item.reason='BB Kolibri Restorasi 2025 · termin 2 Rp30.000.000 sudah menjadi beban September 2025. Tidak dijurnal ulang.';
    continue;
   }
   openingItems(register,entries,documents,project,r,report,item,records.get(report.id));
   continue;
  }
  const rule=reviewed.get(report.id);
  if(rule){
   const [index,parent,target,value,day,submitted,dr,email]=rule;
   const ref='2026:'+index;
   const payments=entries.filter(e=>bankId(e)===ref&&e.credit===bank&&e.debit===account&&e.amount===value);
   const e=payments[0],source='JV-PJUM-'+report.id;
   const url=email?'https://mail.google.com/mail/u/0/#all/'+email:report.url;
   item.source=url;
   if(r.id!==parent||project(p.id)!==target||report.amount!==value||r.amount!==value||r.approved!==value||
     r.reports.length!==1||r.refund||r.reimbursement||r.draft||r.underReview||date!==submitted||
     !url||(!email&&url!=='/finance/advances?id='+report.id.slice('PJUM-WORKFLOW-'.length))||
     register.warnings?.some(w=>[r.id,report.id].includes(w.id))||register.allocationIssues?.some(w=>w.bank===ref)){
    item.reason='Periksa pasangan UM, proyek, nilai atau tanggal laporan';continue;
   }
   if(payments.length!==1||!e.posted||!e.source||e.date!==day||project(e.project)!==target||
      !documents.get(e)?.size||(e.requestId&&e.requestId!==r.id)){
    item.reason='Periksa pencairan dan bukti '+ref;continue;
   }
   if(entries.some(x=>x!==e&&(x.source===source||x.source===e.source||x.requestId===r.id||
     x.reports?.some(t=>t.id===report.id||t.url===url)||
     (x.credit===account&&project(x.project)===target&&(x.amount===value||x.relatedMovements?.includes(ref)))||
     (x.debit===dr&&x.amount===value&&project(x.project)===target)))){
    item.reason='Periksa jurnal terkait sebelum realisasi';continue;
   }
   item.date=date<day?day:date;
   item.refs=[ref];
   item.reason='Debit '+dr+' · kredit 117 · pencairan '+e.source+' sudah tercatat';
   item.line={source,kind:'pjum',stage:'Realisasi PJUM',date:item.date,dateBasis:date<day?'Tanggal pencairan setelah laporan '+date:'Tanggal laporan PJUM',
    project:target,requestId:r.id,advance:r.number==='-'?r.id:r.number,url:r.url||url,
    reports:[{id:report.id,number:report.number,url,amount:value}],amount:value,debit:dr,credit:account,relatedMovements:[ref],paymentSource:e.source};
   continue;
  }
  if(!fund)continue;
  const workflow=december.get(report.id);
  if(workflow&&(report.workflowStatus!=='closed'||report.amount!==workflow[3]||r.refund!==workflow[4]||
    report.url!=='/finance/advances?id='+report.id.slice('PJUM-WORKFLOW-'.length))){
   item.reason='Periksa penutupan, nominal dan setoran PJUM';continue;
  }
  if(!workflow&&(fund==='YG'||fund==='RESTO')){
   const advice={
    3:'Hosting 12 bulan · periksa alokasi SPMCLS versus YG dan beban dibayar di muka',
    6:'Sewa kantor · periksa periode kontrak dan beban dibayar di muka',
    135:'Notebook Lenovo · periksa register aset dan akun 1201 sebelum realisasi',
    70:'Restorasi · laporan 9 Juni mendahului pembayaran gabungan 11 Juni. Periksa periode dan bagian UM'
   };
   const payments=entries.filter(e=>bankId(e)==='2026:'+paid&&e.credit===bank&&e.debit===account&&e.amount===r.amount);
   const e=payments[0];
   item.reason=advice[paid]+(payments.length===1&&e.posted&&documents.get(e)?.size&&(!e.requestId||e.requestId===r.id)?
    ' · Pencairan '+e.source+' · '+e.project+' sudah tercatat. Jangan ulangi pencairan.':
    ' · Verifikasi bukti dan jurnal pencairan terlebih dahulu.');
   continue;
  }
  const check=(index,amount,dr,cr)=>{
   const candidates=entries.filter(e=>bankId(e)==='2026:'+index);
   const e=candidates[0];
   return candidates.length===1&&e.posted&&e.debit===dr&&e.credit===cr&&project(e.project)===fund&&
    e.amount===amount&&documents.get(e)?.size&&(!e.requestId||e.requestId===r.id)&&e;
  };
  const payment=check(paid,r.amount,account,bank);
  // Only release the noncash realization against the verified Dayun cheque.
  if(report.id===dayun03&&(
   report.workflowStatus!=='closed'||r.status!=='closed'||r.number!=='03/YG-APRDYN/12/2026'||
   report.number!==r.number||report.url!=='/finance/advances?id='+dayun03.slice('PJUM-WORKFLOW-'.length)||
   r.url!==report.url||date!=='2026-12-22'||report.amount!==16268000000||r.refund!==0||
   !/jasa tim/i.test(r.title)||!/(?:^|\D)0*699041(?:\D|$)/.test(r.paymentReference||'')||
   payment?.source!=='JV-2026-UM-151'||payment.date!=='2026-12-09'||
   entries.some(e=>e!==payment&&(e.source===payment.source||e.requestId===r.id||
    e.reports?.some(y=>y.id===report.id||y.url===report.url)||
    (project(e.project)===fund&&e.amount===report.amount&&
     (e.credit===account||e.debit?.startsWith('5'))))))){
   item.reason='Periksa PJUM jasa Dayun, cek 00699041 dan jurnal terkait';continue;
  }
  // Closed, fully spent SPM advance. Only propose a non-cash realization.
  if(report.id===spm05&&(
    report.workflowStatus!=='closed'||r.id!=='MAIL-1A1D94484560204D'||
    r.number!=='05/YG_SPMCLS/11/2026'||report.number!==r.number||
    date!=='2026-12-22'||report.amount!==8616000000||r.refund!==0||
    report.url!=='/finance/advances?id='+spm05.slice('PJUM-WORKFLOW-'.length)||
    payment?.date!=='2026-11-16'||payment.source!=='JV-M-9427fc90-0dbc-4371-bd9d-1432b464f5d0'||
    entries.some(e=>e!==payment&&(e.source===payment.source||e.requestId===r.id||
      e.reports?.some(y=>y.id===report.id||y.url===report.url)||
      (project(e.project)===fund&&e.amount===report.amount&&
       (e.credit===account||e.debit===dayunService||e.debit==='5201 · Beban kegiatan program')))))){
    item.reason='Periksa penutupan UM 05, bukti pencairan dan jurnal terkait';continue;
  }
  const receipt=refund==null?r.refund===0:check(refund,r.refund,bank,account);
  if(workflow&&(payment?.date!=='2026-11-25'||receipt?.date!=='2026-12-20'||
    entries.some(e=>e.relatedMovements?.some(id=>refs.includes(id))||e.reports?.some(y=>y.id===report.id)))){
   item.reason='Periksa tanggal dan penggunaan mutasi PJUM';continue;
  }
  if(!r.paid||!payment||!receipt||payment.date?.slice(0,4)!=='2026'||(refund!=null&&receipt.date<payment.date)||project(p.id)!==fund||r.reports.length!==1||r.underReview||r.draft||r.reimbursement||
     !r.id||!report.id||!Number.isSafeInteger(report.amount)||report.amount<=0||r.approved!==report.amount||
     r.approved+r.refund!==r.amount||!date.startsWith('2026-')||date<payment.date||!Number.isFinite(Date.parse(date))||
     new Date(date).toISOString().slice(0,10)!==date||register.warnings?.some(w=>[report.id,r.id].includes(w.id))){
   item.reason='Periksa UM, tanggal, proyek, bukti atau setoran';continue;
  }
  const record=records.get(report.id);
  const url=report.url||(/^[a-f0-9]{12,24}$/i.test(record?.sourceEmailId||'')?'https://mail.google.com/mail/u/0/#all/'+record.sourceEmailId:null);
  if(!url||!/^https:\/\/|^\/finance\//.test(url)){item.reason='Dokumen PJUM belum tertaut';continue}
  const source='JV-PJUM-'+report.id;
  // Equal installments can only be separated when the prior expense has
  // its own verified advance, report and distinct bank transaction.
  const independent=e=>{
   if(!e.posted||e.stage!=='Realisasi PJUM'||!e.requestId||e.requestId===r.id||
      e.reports?.length!==1||!e.reports[0].id||!e.reports[0].url||
      !e.source||!e.date||e.date>=payment.date||!r.number||!payment.stage?.includes(r.number))return false;
   const other=entries.filter(a=>a.requestId===e.requestId&&a.stage==='Pencairan UM'&&a.posted&&
     a.debit===account&&a.credit===bank&&project(a.project)===fund);
   const a=other[0];
   return other.length===1&&a.amount===e.amount&&a.date<=e.date&&a.advance&&a.advance!==r.number&&
     a.bankId&&bankId(a)!==bankId(payment)&&documents.get(a)?.size>0&&
     entries.filter(x=>x.stage==='Realisasi PJUM'&&x.requestId===e.requestId).length===1;
  };
  if(entries.some(e=>e.source===source||e.relatedMovements?.includes(bankId(payment))||(!e.bankId&&(e.requestId===r.id||e.reports?.some(y=>y.id===report.id||y.url===url)||
   (project(e.project)===fund&&e.credit===account&&e.amount===report.amount&&!independent(e)))))){
   item.reason='Ada jurnal terkait · periksa sebelum pembukuan';continue;
  }
  if((register.allocationIssues||[]).some(w=>refs.includes(w.bank))){
   item.reason='Pembagian mutasi belum terverifikasi';continue;
  }
  item.source=url;
  const debit=report.id===dayun03?dayunService:'5201 · Beban kegiatan program';
  item.reason='Siap diperiksa · debit '+debit.split(' ')[0]+', kredit 117';
  item.line={source,kind:'pjum',stage:'Realisasi PJUM',date,dateBasis:'Tanggal laporan PJUM',project:fund,
   requestId:r.id,advance:r.number,url:r.url,reports:[{id:report.id,number:report.number,url,amount:report.amount}],
   amount:report.amount,debit,credit:account,relatedMovements:refs};
 }
 const pair=list.filter(x=>x.line?.openingGroup);
 if(pair.length!==2||new Set(pair.map(x=>x.openingFund)).size!==2)for(const x of pair){
  delete x.line;x.reason='Kedua komponen saldo awal harus cocok';
 }
 for(const x of list)if(x.line&&list.some(y=>x!==y&&(x.id===y.id||(!x.line.openingGroup&&x.request===y.request)||x.refs.some(id=>y.refs.includes(id))))){
  delete x.line;x.reason='Referensi digunakan lebih dari sekali';
 }
 const unique=new Set(),duplicates=new Set();
 for(const item of list){
  if(unique.has(item.id))duplicates.add(item.id);
  unique.add(item.id);
 }
 for(const item of list)if(duplicates.has(item.id)){
  delete item.auditSheet;
  delete item.line;
  item.reason='Referensi PJUM berulang · periksa pasangan UM';
 }
 return list;
}
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export function renderReview(list,other,owner,rev,closed){
 const money=n=>Number.isSafeInteger(n)?'Rp'+(n/100).toLocaleString('id-ID'):'—';
 const approved=list.filter(x=>x.line&&!closed.some(c=>c.month===x.date.slice(0,7)));
 return `<section id="pjums"><h2>Pencocokan PJUM</h2>
 <p>${list.length} laporan disetujui · ${approved.length} siap dibukukan. Tautan mutasi menunjukkan sumber kas. Pembukuan realisasi hanya memindahkan nilai dari uang muka ke akun realisasi tanpa mengubah kas.</p>
 <form method="post" action="/finance/controls"><input type="hidden" name="action" value="pjums"><input type="hidden" name="rev" value="${rev}">
 <table><tr><th>UM dan laporan</th><th>Realisasi</th><th>Mutasi dan buku besar</th><th>Hasil</th></tr>
 ${list.map(x=>`<tr id="report-${esc(x.id)}"><td><a href="/finance/journal?project=${encodeURIComponent(x.project)}&amp;um=${encodeURIComponent(x.request)}">${esc(x.project)} · ${esc(x.um)}</a><br>${/^https:\/\/|^\/finance\//.test(x.source||'')?`<a href="${esc(x.source)}">${esc(x.number)}</a>`:esc(x.number)}<br>${esc(x.date)}</td><td>${money(x.amount)}</td><td>${x.refs.map(id=>`<a href="/finance/journal?view=rekonsiliasi-bank&amp;mutasi=semua#mutasi-${id}">${id}</a>`).join(' ')}
 <a href="/finance/journal?view=buku-besar&amp;proyek=${encodeURIComponent(x.openingFund||x.project)}">Buku besar</a>
 ${x.auditSheet?`<br><a href="${esc(x.auditUrl||auditUrl)}">GL audit 2025 · ${esc(x.auditSheet)}</a>`:''}
 ${(x.journal||x.settled)?`<a href="/finance/journal?view=jurnal&amp;status=posted#${encodeURIComponent(x.journal||x.settled)}">${esc(x.journal||x.settled)}</a>`:''}</td>
 <td>${owner&&approved.includes(x)?`<label><input type="checkbox" name="line" value="${esc(JSON.stringify(x.line))}">${esc(x.reason)}</label>`:esc(x.reason)}</td></tr>`).join('')}</table>
 ${owner&&approved.length?'<button>Bukukan realisasi terpilih tanpa transaksi bank</button>':''}</form>
 ${other.length?'<h3>Korespondensi dan lampiran di luar transaksi</h3>'+other.map(r=>`<p>${esc(r.id)} · ${esc(r.note)} ${r.mail?'<a href="https://mail.google.com/mail/u/0/#all/'+encodeURIComponent(r.mail)+'">Email sumber</a> · <a href="#report-'+encodeURIComponent(r.target)+'">'+(r.bundle?'1.2 sesi 1':'PJUM asal')+'</a>'+(r.bundle?' · <a href="/finance/advances">UM 04</a> · <a href="/finance/advances/claims">KPB 3.1</a>':''):''} ${r.claim?'<a href="/finance/advances/claims/3#rincian">KPB 2 APRIL</a>':''}</p>`).join(''):''}</section>`;
}
