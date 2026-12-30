import {PDFDocument} from 'pdf-lib';
import {createHash} from 'node:crypto';
import {driveAccess} from './agenda-drive.mjs';
import {financeDashboardAccess} from './finance-access.mjs';

// Only reviewed files and referenced pages. Reject changed PDFs before extraction.
const sources=new Map(Object.entries({
 "1NgE6xOHcZ_zIn0unX3ICvq21AN_6uRt5": [
  "6b8d7b1cba952f358b8fd4ba4c25546b7fb9241792fdab9915df9b14ed1df47c",
  [
   4
  ]
 ],
 "1Z9_azSGfRLVoSpyz3RmsWp3ykqVOyrRC": [
  "ee30c0a85459110524c2f93f8577b5e09f028981e924ecf7f3fb72c7811d9067",
  [
   4,
   7,
   9,
   16
  ]
 ],
 "1iQ4Atv1FV52w4nd283rKSuMWU2gRDBmD": [
  "15347eeff487e912660fb153474e292bd678a53c69537d634b882213d06d82ba",
  [
   1,
   2,
   3,
   4
  ]
 ],
 "1Vo_CjrXq_HPQieMAMXNyvbElojcwOjEu": [
  "1df4dcbe6c04cf1c03a82b8ea0388117206c35423631d9f42718e886483d2bbf",
  [
   1,
   2,
   3,
   4
  ]
 ],
 "18-ZuerMAI4SQzPKztyE0OeExrPNL-BO7": [
  "d6b1df01b3f162dd9756523196c486f3f65efd1827915ea48bf0b5a499c9da2e",
  [
   1,
   2,
   3,
   4
  ]
 ],
 "1i78Vj8MH3muB-eZqIrcT4rLYUI78TMsy": [
  "acd49f1c571c4c31f3ce051072b9d927ddebd483adbce986be4bac982515e421",
  [
   1,
   2,
   3,
   4
  ]
 ],
 "1jP94aMSJKr6oo5KAWIMK6Rpv6nMtmkNP": [
  "dc4b330a43371c990e7e16e10e8aba17bdeabfcfc8d389fbedb632da95f3d90e",
  [
   1,
   2,
   3,
   4
  ]
 ],
 "1VUN8T7xrgrcUNkJCKjtKj-zb7tBbX_9C": [
  "c28cc8be52807c74e9dd982616da16a7cb45b90de8a7f943f004def5a3e81f96",
  [
   1,
   2,
   3
  ]
 ],
 "1Thlxq_rAHZearhXoyxwu5fNg-DW1wQyk": [
  "93c54a7bf814e52860c0709f3bd35ac13a1c034f55919fb4d7d63a697ef23af2",
  [
   1,
   2,
   3,
   4,
   5,
   6,
   7
  ]
 ],
 "1W7j2-8BHwTxVFNM6xeqcjrLwSKKaAJSl": [
  "0ed60d1e57c55b946063703a8fee6384ab0098c400938383beb3e8487300fcb7",
  [
   1,
   2,
   3,
   4
  ]
 ],
 "18IzMTU0gCZ8wm4_lohw5T9KGk2qrmN_P": [
  "a3ad905b4d30669d12d0931b8cd3314bd25b911cb892f048336683f42e8c5d4f",
  [
   1,
   2,
   3,
   4,
   5,
   6,
   7,
   8,
   9
  ]
 ],
 "1IftGG3AcY2aA2hy8ud_iz3GxAokrR3bE": [
  "2d6f08a18e2e859270fe3373f6efe4c15c2d12bbcb1190988d9104241acbb15c",
  [
   1,
   2,
   3,
   4,
   5,
   6,
   7,
   8,
   10
  ]
 ],
 "1VpMBLCle21WCK-IUwQ1f09S4MlOzZG15": [
  "2f08883b667372cdd8d95e43c7099c97824e091944df61e1323c5e957d3941d8",
  [
   1,
   2,
   3
  ]
 ],
 "1VtYgdIq_wZwvukmaSXIy1wICDI4maOUG": [
  "efd951122016e14781ee8a0d1a0c58e8594d7c2be5e7e18b4d83a86a643fc3fe",
  [
   1,
   2,
   3,
   4,
   5,
   6
  ]
 ],
 "1ZTkdJ9_h5PiSCX2HwBUqsXTDlKjqyX3R": [
  "7fd7e3944a467aaff9b1f3d30e89bcf0cbde73cd47faab35e7ceff25f7245b77",
  [
   1,
   2,
   3,
   4
  ]
 ],
 "1OG5ZqO4tqxm14tuILU9nxK7LQbVjLlZg": [
  "83d6addc990c14871f88edf4944a5993ea9c52165c82f15929e09f6838de1325",
  [
   1
  ]
 ]
}));
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'SAMEORIGIN'};
const error=(status,message)=>new Response(message,{status,headers:{...headers,'Content-Type':'text/plain; charset=utf-8'}});
export async function receiptPage(req,env,user){
 if(!financeDashboardAccess(user))return error(403,'Akses keuangan diperlukan.');
 if(req.method!=='GET')return error(405,'Hanya untuk membaca.');
 const q=new URL(req.url).searchParams,id=q.get('file'),page=Number(q.get('page'));
 const src=sources.get(id);
 if(!src||!src[1].includes(page)||q.getAll('file').length!==1||q.getAll('page').length!==1)
  return error(404,'Halaman bukti tidak ditemukan.');
 try{
  const {access}=await driveAccess(env);
  const r=await fetch('https://www.googleapis.com/drive/v3/files/'+id+'?alt=media',{headers:{Authorization:'Bearer '+access},redirect:'error'});
  if(!r.ok||Number(r.headers.get('content-length'))>12000000)throw Error();
  const bytes=new Uint8Array(await r.arrayBuffer());
  if(createHash('sha256').update(bytes).digest('hex')!==src[0])
   return error(409,'Berkas sumber berubah. Periksa kembali nomor halaman pada PDF lengkap.');
  const original=await PDFDocument.load(bytes,{updateMetadata:false});
  const out=await PDFDocument.create();
  const [part]=await out.copyPages(original,[page-1]);
  out.addPage(part);
  out.setTitle('Bukti pengeluaran · halaman '+page);
  return new Response(await out.save(),{headers:{...headers,'Content-Type':'application/pdf','Content-Disposition':'inline; filename="bukti-halaman-'+page+'.pdf"'}});
 }catch{
  return error(503,'Halaman bukti belum dapat dimuat. Kembali ke rincian dan buka PDF lengkap halaman '+page+'.');
 }
}
