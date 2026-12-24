import {createHash} from 'node:crypto';
import {supportRegister} from './support-register.mjs';

// Dated review of the payment evidence, independent of OCR and PJUM authorization.
// The register contains only digests. It records links seen on the review date.
// A link match is not a live check of the underlying file version.
const sha=x=>createHash('sha256').update(x).digest('hex');
export function reviewKey(row){
 if(row.account!=='BTR'||!row.allocations?.length||
  ![row.incoming,row.outgoing,row.balance].every(Number.isSafeInteger)||
  row.incoming<0||row.outgoing<0||!!row.incoming===!!row.outgoing||
  !row.allocations.every(([p,n])=>p&&Number.isSafeInteger(n)&&n!==0)||
  row.allocations.reduce((n,[,x])=>n+x,0)!==row.incoming-row.outgoing)return null;
 return sha(JSON.stringify([row.account,row.id,row.date,row.time,row.incoming,row.outgoing,row.balance,
   [...row.allocations].sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:a[1]-b[1])]));
}
export function linkKey(href){
 let u;
 try{u=new URL(href)}catch{return null}
 if(u.protocol!=='https:'||u.username||u.password)return null;
 let id;
 if(['drive.google.com','docs.google.com'].includes(u.hostname))
  id=u.pathname.match(/\/d\/([\w-]{12,150})(?:\/|$)/)?.[1]||u.searchParams.get('id');
 else if(u.hostname==='mail.google.com'&&/^\/mail\/u\/\d+\/$/.test(u.pathname))
  id=u.hash.match(/^#all\/([a-f0-9]{16})$/i)?.[1];
 else if(['finance.yayasangambut.org','staff.yayasangambut.org'].includes(u.hostname)&&u.pathname.startsWith('/finance/'))
  id=u.pathname==='/finance/advances'?u.searchParams.get('id'):u.pathname;
 return id?sha(id):null;
}
const labels={shortfall:'Pelunasan kekurangan UM',bank:'Biaya, bunga atau pajak pada rekening koran',donation:'Bukti penerimaan donasi',
 repayment:'Kuitansi dan transfer angsuran',salary:'Formulir gaji',invoice:'Tagihan atau dokumen kontrak',
 transfer:'Bukti transfer',advance:'Dokumen uang muka',return:'Pengembalian sisa UM',rent:'Sewa kantor',
 split:'Cek gabungan dan rincian alokasi',forex:'Invoice dan referensi transfer valuta asing'};
export function checkSupport(row,source,bankMatched,balanced,register=supportRegister){
 if(!source?.matched||source.id!==row.id||!bankMatched||!balanced||row.status!=='Cocok dengan jurnal')return;
 const key=reviewKey(row);
 const entry=key&&register.get(key);
 if(!entry)return;
 const [kind,expected]=entry;
 const ids=new Set([...source.documents.keys()].map(linkKey).filter(Boolean));
 if(!expected.length||!labels[kind]||!(kind==='bank'?expected.some(h=>ids.has(h)):expected.every(h=>ids.has(h))))return;
 const refs=source.matches.map(m=>m.source);
 if(!refs.length||refs.some(x=>!x)||new Set(refs).size!==refs.length||
    source.matches.some(m=>m.date!==row.date)||source.matches.reduce((s,m)=>s+m.amount,0)!==row.incoming+row.outgoing)return;
 if(kind==='bank'&&refs[0]!=='JV-KAS-'+row.id.replace(':','-'))return;
 if(kind==='repayment'&&refs[0]!=='JV-2026-PIUTANG-STAF-18-25')return;
 if(kind==='split'&&refs.length<2)return;
 return labels[kind];
}
