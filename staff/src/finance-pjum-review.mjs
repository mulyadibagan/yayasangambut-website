// Reviewed pairs from the Mandiri reconciliation. IDs locate evidence only.
// Never infer an expense from a bank amount or create another cash movement.
const links=new Map([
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
  list.push(item);
  if(found.length){
   const line=found[0];
   if(found.length===1&&line.requestId===r.id&&line.credit===account&&line.amount===report.amount&&
    project(line.project)===project(p.id)){
    item.journal=line.source;item.reason='Dibukukan';
   }else item.reason='Periksa jurnal yang sudah ada, termasuk pemisahan baris';
   continue;
  }
  if(/^UM-2025-/.test(r.id)||/^PJUM-2025-/.test(report.id)||returns.has(key)){
   item.reason='UM tahun sebelumnya · cocokkan dengan GL audit dan saldo awal. Jangan ulangi beban.';
   continue;
  }
  if(!fund)continue;
  if(fund==='YG'){item.reason='Operasional · pastikan klasifikasi beban, pembayaran di muka atau aset';continue}
  if(fund==='RESTO'){item.reason='Cek gabungan · tanggal laporan mendahului pencairan. Periksa periode.';continue}
  const check=(index,amount,dr,cr)=>{
   const candidates=entries.filter(e=>bankId(e)==='2026:'+index);
   const e=candidates[0];
   return candidates.length===1&&e.posted&&e.debit===dr&&e.credit===cr&&project(e.project)===fund&&
    e.amount===amount&&documents.get(e)?.size&&(!e.requestId||e.requestId===r.id)&&e;
  };
  const payment=check(paid,r.amount,account,bank);
  const receipt=refund==null?r.refund===0:check(refund,r.refund,bank,account);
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
  if(entries.some(e=>e.source===source||(!e.bankId&&(e.requestId===r.id||e.reports?.some(y=>y.id===report.id||y.url===url)||
   (project(e.project)===fund&&e.credit===account&&e.amount===report.amount))))){
   item.reason='Ada jurnal terkait · periksa sebelum pembukuan';continue;
  }
  if((register.allocationIssues||[]).some(w=>refs.includes(w.bank))){
   item.reason='Pembagian mutasi belum terverifikasi';continue;
  }
  item.source=url;
  item.reason='Siap diperiksa · debit 5201, kredit 117';
  item.line={source,kind:'pjum',stage:'Realisasi PJUM',date,dateBasis:'Tanggal laporan PJUM',project:fund,
   requestId:r.id,advance:r.number,url:r.url,reports:[{id:report.id,number:report.number,url,amount:report.amount}],
   amount:report.amount,debit:'5201 · Beban kegiatan program',credit:account,relatedMovements:refs};
 }
 for(const x of list)if(x.line&&list.some(y=>x!==y&&(x.id===y.id||x.request===y.request||x.refs.some(id=>y.refs.includes(id))))){
  delete x.line;x.reason='Referensi digunakan lebih dari sekali';
 }
 return list;
}
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export function renderReview(list,other,owner,rev,closed){
 const money=n=>Number.isSafeInteger(n)?'Rp'+(n/100).toLocaleString('id-ID'):'—';
 const approved=list.filter(x=>x.line&&!closed.some(c=>c.month===x.date.slice(0,7)));
 return `<section id="pjums"><h2>Pencocokan PJUM</h2>
 <p>${list.length} laporan disetujui · ${approved.length} siap dibukukan. Tautan mutasi menunjukkan sumber kas. Pembukuan realisasi hanya memindahkan nilai dari uang muka ke beban.</p>
 <form method="post" action="/finance/controls"><input type="hidden" name="action" value="pjums"><input type="hidden" name="rev" value="${rev}">
 <table><tr><th>UM dan laporan</th><th>Realisasi</th><th>Mutasi dan buku besar</th><th>Hasil</th></tr>
 ${list.map(x=>`<tr id="report-${esc(x.id)}"><td><a href="/finance/journal?project=${encodeURIComponent(x.project)}&amp;um=${encodeURIComponent(x.request)}">${esc(x.project)} · ${esc(x.um)}</a><br>${/^https:\/\/|^\/finance\//.test(x.source||'')?`<a href="${esc(x.source)}">${esc(x.number)}</a>`:esc(x.number)}<br>${esc(x.date)}</td><td>${money(x.amount)}</td><td>${x.refs.map(id=>`<a href="/finance/journal?view=rekonsiliasi-bank&amp;mutasi=semua#mutasi-${id}">${id}</a>`).join(' ')}
 <a href="/finance/journal?view=buku-besar&amp;proyek=${encodeURIComponent(x.project)}">Buku besar</a>
 ${x.journal?`<a href="/finance/journal?view=jurnal&amp;status=posted#${encodeURIComponent(x.journal)}">${esc(x.journal)}</a>`:''}</td>
 <td>${owner&&approved.includes(x)?`<label><input type="checkbox" name="line" value="${esc(JSON.stringify(x.line))}">${x.reason}</label>`:esc(x.reason)}</td></tr>`).join('')}</table>
 ${owner&&approved.length?'<button>Bukukan realisasi terpilih tanpa transaksi bank</button>':''}</form>
 ${other.length?'<h3>Arsip di luar PJUM Mandiri</h3>'+other.map(r=>`<p>${esc(r.id)} · ${esc(r.note)} ${r.claim?'<a href="/finance/advances/claims/3#rincian">KPB 2 APRIL</a>':''}</p>`).join(''):''}</section>`;
}
