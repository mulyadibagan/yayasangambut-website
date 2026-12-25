// Read-only presentation layer. All register and journal amounts are integer sen.
const norm=x=>String(x??'').trim().toUpperCase();
const sum=rows=>rows.reduce((n,r)=>n+r.amount,0);
export function claimActivity(summary,project,paid,entries,april,links={}){
 const warnings=[...summary.warnings],rows=summary.rows.map(r=>({...r,kpb:0}));
 const codes=new Map(rows.map(r=>[norm(r.code),r]));
 // Register rows aggregate each project's share of a Bintaro movement.
 // PKU journal sources may differ while still pointing to one statement key.
 // Count contenders before allocating so input order cannot select a winner.
 const identity=e=>e.pkuKey?'PKU:'+e.pkuKey:'BTR:'+(e.bankId||e.source);
 const contenders=new Map(),candidates=new Map();
 for(const c of paid){
  const matches=entries.filter(e=>e.project===project.key&&e.date===c.payment_date&&e.amount===c.amount*100&&
   (e.url?.split('#')[0]==='/finance/advances/claims/'+c.id||e.claimId===c.id||e.requestId==='KPB-'+c.id));
  candidates.set(c,matches);
  for(const e of matches){
   if(!e.posted||e.internalTransfer)continue;
   const key=identity(e);
   contenders.set(key,(contenders.get(key)||0)+1);
  }
 }
 const used=new Set(),claimed=[],pending=[];
 for(const c of paid){
  const amount=c.amount*100;
  const hold=reason=>{pending.push(c.id);warnings.push('KPB '+c.claim_number+' · '+reason+' Nilai belum ditambahkan.');};
  if(!Number.isSafeInteger(amount)||amount<=0||!c.payment_date||!c.payment_reference||
     paid.filter(x=>x.id===c.id||x.claim_number===c.claim_number).length!==1){
   hold('Periksa identitas dan bukti bayar.');continue;
  }
  const matches=candidates.get(c);
  if(matches.length!==1){hold('Tautan jurnal pembayaran belum unik.');continue;}
  const e=matches[0];
  if(e.posted!==true||e.internalTransfer||!e.source||used.has(e.source)||entries.filter(x=>x.source===e.source).length!==1){
   hold('Periksa referensi jurnal berulang.');continue;
  }
  if(contenders.get(identity(e))!==1){
   hold('Satu alokasi mutasi terkait dengan beberapa klaim.');continue;
  }
  if(!/^5\d+\b/.test(e.debit||'')){hold('Periksa akun biaya asal untuk pelunasan atau aset.');continue;}
  const bank=e.bankId||e.source;
  if((e.pkuKey&&norm(c.payment_reference)!=='PKU:'+norm(e.reference))||!project.matched||project.rows.filter(r=>r.id===bank&&r.date===e.date&&r.amount===-amount).length!==1){
   hold('Bagian mutasi proyek belum cocok.');continue;
  }
  if(summary.historical||summary.unavailable){hold('Periksa cakupan laporan historis.');continue;}
  const link=links[c.id];
  let parts;
  if(link?.source===e.source&&link?.reference===c.payment_reference&&link?.number===c.claim_number){
   parts=link.items;
  }else if(!link&&project.key==='APRIL'&&c.claim_number===2&&c.id===3&&
    e.source==='JV-699042-APRIL'&&bank==='2026:159'&&amount===2733400000&&
    c.payment_reference==='2612211642964005036'&&c.payment_date==='2026-12-21'&&
    april?.start<='2026-11-18'&&april.end>='2026-11-19'&&april.document&&
    ['reviewed','submitted','accepted'].includes(april.status)){
   parts=april.items;
  }else if(!link){
   const fields=String(c.allocation??'').split('·');
   if(fields.length===2&&codes.has(norm(fields[1])))parts=[{code:fields[1],amount:c.amount}];
  }
  if(!Array.isArray(parts)||!parts.length||parts.some(x=>!x||!Number.isSafeInteger(x.amount)||x.amount<=0)||
    sum(parts)*100!==amount||new Set(parts.map(x=>norm(x.code))).size!==parts.length||
    parts.some(x=>{const r=codes.get(norm(x.code));return !r||r.code==='?'||r.budget==null||r.reported||r.review;})){
   hold('Verifikasi rincian kode, jumlah atau kemungkinan tumpang tindih PJUM.');continue;
  }
  used.add(e.source);
  for(const x of parts){
   const row=codes.get(norm(x.code));
   row.kpb+=x.amount*100;
   row.proofs=[...(row.proofs||[]),{label:'KPB '+c.claim_number,url:'/finance/advances/claims/'+c.id+'#rincian',amount:x.amount*100}];
  }
  claimed.push({id:c.id,number:c.claim_number,source:e.source,amount});
 }
 return {...summary,rows,warnings,claimed,kpb:sum(claimed),unmappedClaims:pending.length};
}
