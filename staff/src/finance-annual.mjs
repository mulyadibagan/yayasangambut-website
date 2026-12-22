// One-year contracts. End dates are exclusive. Amounts are integer cents.
const prepaid='1141 · Beban dibayar di muka';
const contracts=[
 {id:'SEWA',title:'Sewa kantor',project:'YG',report:'PJUM-2026-EMAIL-020',start:'2026-01-15',end:'2027-01-15',amount:3000000000,debit:'1131 · Beban sewa',bank:'2026:6',file:'1UXDRv5dxV1BnRkJgMdIb25kRGu6I3r4q'},
 {id:'HOSTING',title:'Hosting dan domain',project:'SPMCLS',report:'PJUM-2026-EMAIL-021',start:'2026-01-01',end:'2027-01-01',amount:327000000,debit:'5201 · Beban kegiatan program',bank:'2026:3',file:'1MIh_l6hpmHV0lFJlNG3Au5FxFpxJ46WF'}
];
const days=(a,b)=>(Date.parse(b)-Date.parse(a))/86400000;
export function schedule(entries){
 const result=[];
 for(const c of contracts){
  const parent='JV-PJUM-'+c.report;
  const candidates=entries.filter(e=>e.source===parent||e.reports?.some(r=>r.id===c.report));
  const p=candidates[0];
  const valid=candidates.length===1&&p.source===parent&&p.posted&&p.project===c.project&&p.debit===prepaid&&
   p.credit==='117 · Uang muka kegiatan'&&p.amount===c.amount&&p.reports?.length===1&&p.reports[0].id===c.report&&
   p.relatedMovements?.includes(c.bank)&&p.date.startsWith('2026-')&&p.stage==='Realisasi PJUM';
  let previous=0,priorOk=true;
  for(let year=2026;days(year+'-01-01',c.end)>0;year++){
   const until=(year+1)+'-01-01';
   const used=days(c.start,until<c.end?until:c.end);
   const cumulative=Math.round(c.amount*used/days(c.start,c.end));
   const amount=cumulative-previous,date=year+'-12-31';
   const source='JV-ANNUAL-'+c.id+'-2026-'+year;
   const line={source,date,reference:source,project:c.project,amount,debit:c.debit,credit:prepaid,
    stage:'Pembebanan tahunan · '+c.title,annualParent:parent,advance:c.report,
    url:'/finance/journal?view=jurnal&status=posted#'+parent,
    reports:[{number:c.title,url:'https://drive.google.com/file/d/'+c.file+'/view'}]};
   const linked=entries.filter(e=>e.source===source||e.date?.startsWith(year+'-')&&
    (e.annualParent===parent||e.project===c.project&&(/^1141\b/.test(e.credit)||
     e.debit===c.debit&&(e.amount===amount||e.amount===c.amount)&&e.stage!=='Realisasi PJUM')));
   const exact=linked.length===1&&linked[0].posted&&!linked[0].bankId&&
    ['date','source','project','debit','credit','amount','annualParent'].every(k=>linked[0][k]===line[k]);
   const error=!valid?'Periksa jurnal PJUM asal':!priorOk?'Tunggu pembebanan tahun sebelumnya':
    linked.length&&!exact?'Periksa jurnal terkait sebelum menutup tahun':'';
   result.push({line,error,posted:!!exact,balance:c.amount-cumulative,title:c.title,start:c.start,end:c.end});
   previous=cumulative;priorOk=!!exact&&!error;
  }
 }
 return result;
}
export function annualPanel(plan,money){
 return '<h2>Pembebanan tahunan</h2><p>Jurnal dibuat saat Desember dikunci setelah tahun berakhir. Tanggal jurnal 31 Desember. Kredit 1141 tanpa mutasi bank baru. Saldo rencana dihitung per kontrak.</p><section><table><tr><th>Proyek dan periode (akhir eksklusif)</th><th>Tanggal jurnal</th><th>Debit</th><th>Beban</th><th>Sisa 1141</th><th>Status</th></tr>'+
 plan.map(({line:l,title,start,end,balance,error,posted})=>'<tr><td><a href="'+l.url+'">'+l.project+' · '+title+'</a><br>'+start+' – '+end+'</td><td>'+l.date+'</td><td>'+l.debit+'</td><td>'+money(l.amount)+'</td><td>'+money(balance)+'</td><td>'+(error||(posted?'<a href="/finance/journal?view=jurnal&status=posted#'+l.source+'">Dibukukan</a>':'Terjadwal'))+'</td></tr>').join('')+'</table></section>';
}
// D1 batch rolls back all writes on a failed guard, uniqueness constraint or lock.
export async function closeAnnual(db,month,actor,total,rev,lines){
 const stamp=new Date().toISOString();
 const batch=[db.prepare(`SELECT CASE WHEN (SELECT coalesce(max(seq),0) FROM yg_book_log)=?
 AND NOT EXISTS(SELECT 1 FROM yg_close WHERE month=?) THEN 1 ELSE json('STALE') END AS ok`).bind(rev,month)];
 for(const line of lines)batch.push(db.prepare('INSERT INTO finance_settings(setting_key,setting_value) VALUES(?,?)')
  .bind('journal_manual:'+line.source,JSON.stringify({...line,posted:true,postedBy:actor,postedAt:stamp})));
 batch.push(db.prepare('INSERT INTO yg_close(month,actor,total) VALUES(?,?,?)').bind(month,actor,total+lines.length));
 await db.batch(batch);
}
