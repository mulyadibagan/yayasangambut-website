import {PDFDocument} from 'pdf-lib';
import {createHash} from 'node:crypto';
import {driveAccess} from './agenda-drive.mjs';
import {financeDashboardAccess,financeOwner} from './finance-access.mjs';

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
   6,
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
// Rendered previews, not ledger rows. One immutable, private cache across all projects.
const previewIndex={"1NgE6xOHcZ_zIn0unX3ICvq21AN_6uRt5":{"4":[0,168411,"0dccca702e95a5e2a4c029ca878e4406b29e59227d61fe5447ba4108eac0cad3"]},"1Z9_azSGfRLVoSpyz3RmsWp3ykqVOyrRC":{"4":[168411,161035,"e1bde07eed6910aa808984b93a2bc72a3bfe846a46c31b1ee7bc346ff12517ed"],"7":[329446,120450,"76780d1fba5fefef25f7b41778824f4eea7739c1bf307546665f99afdef25cfc"],"9":[449896,199897,"82131135063fbaaca3583be2234bbf31f1c7a322e7510c9024d515a814da6b80"],"16":[649793,172016,"88a80ba746e04c82f54b35cd025070c2bfd259eaa1a1c4c67cc39dcc106fbf21"]},"1iQ4Atv1FV52w4nd283rKSuMWU2gRDBmD":{"1":[821809,151992,"c39a371af6bb6f28466894b23c365f2428b7453e3ec8eccc4fe39ae8e2d1858b"],"2":[973801,152461,"29ded5c415a04a30f128bf6dbca866318e40a160b571270fd2214ade78a7b5ad"],"3":[1126262,153329,"e22030d30126a5eb4e2a6d3842921cb6e3c2d6ec7608c957f5e89d0ff9ff1938"],"4":[1279591,148785,"4190fbd95a165e4152de22615999d6a62ecc54467f6bc9a105d7b816c6f53251"]},"1Vo_CjrXq_HPQieMAMXNyvbElojcwOjEu":{"1":[1428376,151148,"2e1c11d546680dd0d1f6a6d4b72bbbdb49221db32a1efdc09791757781c65361"],"2":[1579524,151601,"edcd00aaa46902f4af90678cfc76e86ab65479b6ef0817ff43c3d8d762eda5e2"],"3":[1731125,152505,"74c2d653df9e7689fde6f45e5be9831ecdde6649a75f5e5ffc2da42589b52434"],"4":[1883630,148041,"3bf7aee6a7e9e9bceacdc755b1b3fb91177da5c042604b74f49439d96363f3d1"]},"18-ZuerMAI4SQzPKztyE0OeExrPNL-BO7":{"1":[2031671,157671,"c9ddfd416474834144cbb47e7c337e231e82dac721e70f81eb354e40ed044798"],"2":[2189342,154239,"050e46eda30b7df04b16ba64b54ea03d1ff966e66fffdc470dc6d67db0e80943"],"3":[2343581,155734,"d68e728404d5aaac3c2b307dab9359405a1b656c335a1ea2423868284ccd8b1a"],"4":[2499315,152282,"36489d55ab48c7c37fbb808a8bdfe4d24bb0c40c851474b96c499b51e6f27422"]},"1i78Vj8MH3muB-eZqIrcT4rLYUI78TMsy":{"1":[2651597,151104,"8ac5437fc8266f8d6fab1f2a0ed18fac8ab154d4aac4b733fe94f0610bb546ff"],"2":[2802701,151642,"34f64829442e5afbbc564a33434f7e5131cfb57d1176eb79e439c0c86b68ecb8"],"3":[2954343,152612,"92f0cd6cfa31260aa999ef9a9746a72826bd86d3555d383d913ca01ee463025d"],"4":[3106955,148008,"2a2187063175ab648ea37fbe8d3a6a8492eccc56c20d2105eebcc170c5a8f126"]},"1jP94aMSJKr6oo5KAWIMK6Rpv6nMtmkNP":{"1":[3254963,149198,"67fb92258facd20c8b4391d2b2e03efca54bfdd3a465fa916334c53ee6da9063"],"2":[3404161,149900,"b33d1b174fc6690c5233c1a283d14cd452b6476e71f541fcdf42215422602fcc"],"3":[3554061,150859,"42258527a4824dd3e0e3980e8f6ca15347b1f8e8be73f669c87700a6e3112626"],"4":[3704920,146012,"a801f63cc38c0acc73ceae643970c62c5d52eb737f33696f247ed33cdb50a7a3"]},"1VUN8T7xrgrcUNkJCKjtKj-zb7tBbX_9C":{"1":[3850932,163462,"32952c4e0849b0e488801b36c39b93df6acad817a520c655c2e40bae681831b1"],"2":[4014394,162773,"29237347566fb614e78e76cb16a0827d346d920b39e300186672740963d912c8"],"3":[4177167,217878,"be4e59ca37708aafa6cc77bbbfe861faed4ba252a2e037dc1bf5d009f0e91e40"]},"1Thlxq_rAHZearhXoyxwu5fNg-DW1wQyk":{"1":[4395045,319553,"9648719a72a922f948abe8c214a7dd2f80f9102211528b3b86812040b253de5a"],"2":[4714598,161360,"93fd65785883f1a32044513d870b2a1e6e4300b3c163c2ad9cb1adaff4ee591e"],"3":[4875958,162670,"3051669c9a8e7a35c639fb512ec40c3ca95907ec7caf08364c21e7111882c6c6"],"4":[5038628,154851,"d33260a48340ad248b6b99fa9630a3064d3a5bc902c614065df3918fa729fe33"],"5":[5193479,162936,"9615c20ed054aeac2e142bb3b25d3c629d6d9c2bbfbb31bf9efc2e908a3fbc2a"],"6":[5356415,153783,"5848158bb5d7909302d7a070f3d86afcd342b2b8d421cf4146088781123ce2eb"],"7":[5510198,169965,"d18e9ab26a96daae219510f4d7ad2fba8fe8343b8bbceb61cca70c7b64265316"]},"1W7j2-8BHwTxVFNM6xeqcjrLwSKKaAJSl":{"1":[5680163,143366,"6ad0ceb165e4a2a600db45f40519ae61d952ea9d8a19c6db438c1b92cdcd1b76"],"2":[5823529,160907,"c638572dc2d6030828463eb4f2ca563172c4c197b3fd4fc6babf2707c5c56983"],"3":[5984436,335197,"06006ad6d605a2e3cf7d984d0fc8f0ff6276fb49de3fc620a58645a3ef6cff17"],"4":[6319633,121205,"5c87dd37bae11f55617ff4c3cc08ea8b98a41aeb194ffba977431a87874d0553"]},"18IzMTU0gCZ8wm4_lohw5T9KGk2qrmN_P":{"1":[6440838,158900,"eb130fc06e4b5aa3ea62566c221e436a23ba9bde810468c9a5b7729c8db79282"],"2":[6599738,151481,"cdad32094fda2ea5ca181458fbe1588b12852d98c2061780bbcde576dc64cf91"],"3":[6751219,163302,"c00ebb675e84ff4b6405ace4fe1bc25a7d202cd413d176b8ef2a2f0c170f9b10"],"4":[6914521,156882,"bb08db8da436e9ae5944f2d793acd7e4c5d9881f260d7ea92480caeac4198418"],"5":[7071403,148429,"f527272dd310151e3977a3d181381ffc5518eb53a117541e17d9a5da97fa76ed"],"6":[7219832,147528,"c466c9dea2d7ee41c3e3d755e58c256cad472dfc73ff5df3c846b87d8e839125"],"7":[7367360,146991,"05a5b803d93f3cb0095011d0fd92e0d705761a79216654ca7765a3a8a9257131"],"8":[7514351,156385,"1ce0fcd3c5fbc98af28e6c3d431110b878e5ab86aad44f239a257b5a0e365f11"],"9":[7670736,208021,"02c0e08ecc78cc7127ba0ea985bcefd7b2c47c6c72b80601e2f1af4050efe9f0"]},"1IftGG3AcY2aA2hy8ud_iz3GxAokrR3bE":{"1":[7878757,167662,"b1661ba56ceb53f972a732497b7f1012dcd17df43418640e33baaac030c235c1"],"2":[8046419,168306,"167ba8480ecaca1fece858116ed952edf8c21345451ad40ed2b6f929fe8c1d36"],"3":[8214725,239295,"f90b12d6552939b835f5e67a1afca828d333191548690dbabd1ba32134ea9c45"],"4":[8454020,311631,"5aadec9afe7e2c4dd3d8b3f27e7c71880120af838326a6dca9d4b70198ca96b8"],"5":[8765651,221839,"25bb007fe0ecd5188f4e037e1c27349e2948616f4a02415f515a3756d96b8a9e"],"6":[8987490,481720,"6f86e57ec267c86d36afa8409c7e40f8c25b17f1deff3099ac9f7f1b53db0cbb"],"7":[9469210,567673,"2f38ad4821515b3bab6466e8a6b509145242c87515285e3bd2c27f504df9064d"],"8":[10036883,230472,"aea249181f16d0fdedd300e822a7093928df47f51abfe15726a3786e80f47a20"],"10":[10267355,181080,"f8e687619d4f77e7cb2c8ef185b6721aaf9804893d3e266745b934402677a19d"]},"1VpMBLCle21WCK-IUwQ1f09S4MlOzZG15":{"1":[10448435,182994,"a30a0d62bcb9925965f537ddc82923f4649970a8d4b0fa4d0da269785c9902c2"],"2":[10631429,164265,"2b52ff4f1a51e9a61df7ced3b9821fc6d0937bb0a0818cc26acd7967683e047c"],"3":[10795694,205797,"68469a921278c3078309f37dbf8d47248dc7b3569d83aefd26af538a3d44af60"]},"1VtYgdIq_wZwvukmaSXIy1wICDI4maOUG":{"1":[11001491,370218,"8e4aeaced0057e739e5c606724f56ef3212a695765921c9ecf82850eca9e1be5"],"2":[11371709,81131,"437f2acde4093fa77d04177dfe650794c07a8dc4adf9722b75778a67051337d0"],"3":[11452840,79154,"7aca009c81f2dcc2e4e0648df8bf61f816f1f433ef18c9965f82d667c58d538f"],"4":[11531994,79575,"15278938509e296811836ad1d48090703b3adc66d53ac6815762b64a0febf9fc"],"5":[11611569,78575,"ec81cfb420fac12fa1a56f25b61da1262182c68681958a4011033ba6ae802787"],"6":[11690144,78483,"e9e176cb9d2a751f15db82e3ce73b912f523d795fc93d05c4515711f9c284f92"]},"1ZTkdJ9_h5PiSCX2HwBUqsXTDlKjqyX3R":{"1":[11768627,162645,"bd11c35d5c25fd5e6590dc8acd93cf81b43d2e6d7b7ec17e58371d6a4a8fdee1"],"2":[11931272,98537,"92eeccaa892d0dd4eeb932a2b1e4c37732cdf686ae609e427b5b37fc7e3b4965"],"3":[12029809,94520,"17880deed4c3ce89a011a4cc70e2576a6052f417b4b02b2fb57bf9527a4b9fc6"],"4":[12124329,142492,"6a1ed486404eb3919dd9ab9d249898a305cd786eabc889737106980d1095afca"]},"1OG5ZqO4tqxm14tuILU9nxK7LQbVjLlZg":{"1":[12266821,141721,"0d1685aca2ca14aebd17b5c2ac351f08e61dd9fe21a82551c53f2bebd91e30b0"]}};
const signature='5769f81665e01e29bb629d768ea8b732aaa2c4653d4897ff10d596661954fe59';
const key='finance-private/receipt-preview/'+signature+'.bin';
const size=12408542;
const hash=b=>createHash('sha256').update(new Uint8Array(b)).digest('hex');
const revisionHash='0c5f4f8a64bf83fa8dc6def79ab5f46075aa3a9175a15fbd9cad2adfaa98c411';
const revisionKey='finance-private/receipt-preview/'+revisionHash+'.pdf';
const penId='1Z9_azSGfRLVoSpyz3RmsWp3ykqVOyrRC';
const penArchive='1FlvkfJFCVoHUcatlpR55-3uVRFcX2p4n';
const mergedHash='314102c72ed58e41b03f81a7edec23796a8427631c5c33a5f74345519a198482';
const pageSixHash='a287bcdfd56efd46dcd5663db89b9f4aa6013a5dfb0e49d2bbc3f6a2f4122edb';
const pageSixKey='finance-private/receipt-preview/'+pageSixHash+'.jpg';
// Page 6 is a single, full-page JPEG in this exact reviewed PDF (object 42).
function extractSix(bytes){
 if(hash(bytes)!==sources.get(penId)[0])return null;
 const image=new Uint8Array(bytes).slice(1279051,1279051+233946);
 return hash(image)===pageSixHash?image:null;
}
function showSix(image){
 return new Response(image,{headers:{...headers,'Content-Type':'image/jpeg','Content-Disposition':'inline; filename="halaman-6.jpg"'}});
}
export async function needsPreview(env,project){
 try{return !!env.MEDIA&&(!(await env.MEDIA.head(key))||(project==='PENABULU'&&(!(await env.MEDIA.head(pageSixKey))||!(await env.MEDIA.head(revisionKey)))))}catch{return false}
}
export async function restorePreview(req,env,user){
 if(!financeOwner(user))return error(403,'Hanya Direktur.');
 if(req.method!=='POST'||!env.APP_ORIGIN||req.headers.get('Origin')!==env.APP_ORIGIN)return error(403,'Permintaan ditolak.');
 if(new URL(req.url).searchParams.get('page')==='revision'){
  if(req.headers.get('Content-Type')!=='application/octet-stream'||Number(req.headers.get('Content-Length'))!==789442)return error(400,'Ukuran PDF revisi tidak sesuai.');
  const buf=await req.arrayBuffer();
  if(buf.byteLength!==789442||hash(buf)!==revisionHash)return error(409,'Gunakan PDF revisi yang sudah diperiksa.');
  if(!(await env.MEDIA.head(revisionKey)))await env.MEDIA.put(revisionKey,buf,{onlyIf:{etagDoesNotMatch:'*'},httpMetadata:{contentType:'application/pdf',cacheControl:'private, no-store'}});
  const saved=await env.MEDIA.get(revisionKey);
  if(!saved||hash(await saved.arrayBuffer())!==revisionHash)return error(503,'Pratinjau revisi belum tersimpan.');
  return Response.json({ok:true},{headers});
 }
 if(new URL(req.url).searchParams.get('page')==='6'){
  if(req.headers.get('Content-Type')!=='application/octet-stream'||Number(req.headers.get('Content-Length'))!==9508522)return error(400,'Ukuran PDF tidak sesuai.');
  const image=extractSix(await req.arrayBuffer());
  if(!image)return error(409,'PDF tidak sesuai.');
  if(!(await env.MEDIA.head(pageSixKey)))await env.MEDIA.put(pageSixKey,image,{onlyIf:{etagDoesNotMatch:'*'},httpMetadata:{contentType:'image/jpeg',cacheControl:'private, no-store'}});
  const saved=await env.MEDIA.get(pageSixKey);
  if(!saved||hash(await saved.arrayBuffer())!==pageSixHash)return error(503,'Pratinjau belum tersimpan.');
  return Response.json({ok:true},{headers});
 }
 if(req.headers.get('Content-Type')!=='application/octet-stream'||Number(req.headers.get('Content-Length'))!==size)return error(400,'Ukuran tidak sesuai.');
 const bytes=await req.arrayBuffer();
 if(bytes.byteLength!==size||hash(bytes)!==signature)return error(409,'Isi paket tidak cocok.');
 const exists=await env.MEDIA.head(key);
 if(!exists)await env.MEDIA.put(key,bytes,{onlyIf:{etagDoesNotMatch:'*'},httpMetadata:{contentType:'application/octet-stream',cacheControl:'private, no-store'}});
 const saved=await env.MEDIA.head(key);
 if(saved?.size!==size)return error(503,'Pratinjau belum tersimpan.');
 return Response.json({ok:true},{headers});
}
async function preview(env,id,page){
 if(id===penId&&page===6){
  const part=await env.MEDIA?.get(pageSixKey);
  if(!part)return null;
  const image=await part.arrayBuffer();
  return hash(image)===pageSixHash?showSix(image):null;
 }
 const [offset,length,digest]=previewIndex[id][page];
 const part=await env.MEDIA?.get(key,{range:{offset,length}});
 if(!part)return null;
 const bytes=await part.arrayBuffer();
 if(bytes.byteLength!==length||hash(bytes)!==digest)return null;
 return new Response(bytes,{headers:{...headers,'Content-Type':'image/jpeg','Content-Disposition':'inline; filename="halaman-'+page+'.jpg"'}});
}
export async function receiptPage(req,env,user){
 if(!financeDashboardAccess(user))return error(403,'Akses keuangan diperlukan.');
 if(req.method!=='GET')return error(405,'Hanya untuk membaca.');
 const q=new URL(req.url).searchParams,id=q.get('file'),page=Number(q.get('page'));
 const src=id===penArchive?[sources.get(penId)[0],[6,7]]:
  id===penId?[mergedHash,[...sources.get(penId)[1],8]]:sources.get(id);
 if(!src||!src[1].includes(page)||q.getAll('file').length!==1||q.getAll('page').length!==1)
  return error(404,'Halaman bukti tidak ditemukan.');
 try{
  // Pages 6–7 in the previous preview pack belong only to the archived edition.
  const revised=id===penId&&[6,7,8].includes(page);
  const cached=revised?null:await preview(env,id===penArchive?penId:id,page).catch(()=>null);
  if(cached)return cached;
  let bytes,index=page-1;
  if(revised){
   const stored=await Promise.resolve().then(()=>env.MEDIA?.get(revisionKey)).catch(()=>null);
   if(stored){
    const data=await stored.arrayBuffer();
    if(hash(data)===revisionHash){bytes=new Uint8Array(data);index=page-6}
   }
  }
  if(!bytes){
   const {access}=await driveAccess(env);
   const getFile=async file=>fetch('https://www.googleapis.com/drive/v3/files/'+file+'?alt=media',{headers:{Authorization:'Bearer '+access},redirect:'error'});
   let r=await getFile(id),digest=src[0];
   if(revised&&!r.ok){
    r=await getFile('1SCS4vSen0ceK4NzyRRLt9BBqVEvn7nn_');
    index=page-6;
    digest=revisionHash;
   }
   if(!r.ok||Number(r.headers.get('content-length'))>12000000)throw Error();
   bytes=new Uint8Array(await r.arrayBuffer());
   if(createHash('sha256').update(bytes).digest('hex')!==digest)
    return error(409,'Berkas sumber berubah. Periksa kembali nomor halaman pada PDF lengkap.');
   if(id===penArchive&&page===6){
    const image=extractSix(bytes);
    if(!image)throw Error();
    return showSix(image);
   }
  }
  const original=await PDFDocument.load(bytes,{updateMetadata:false});
  const out=await PDFDocument.create();
  const [part]=await out.copyPages(original,[index]);
  out.addPage(part);
  out.setTitle('Bukti pengeluaran · halaman '+page);
  return new Response(await out.save(),{headers:{...headers,'Content-Type':'application/pdf','Content-Disposition':'inline; filename="bukti-halaman-'+page+'.pdf"'}});
 }catch{
  if(id===penId&&[6,7,8].includes(page)){
   const url='https://drive.google.com/file/d/1SCS4vSen0ceK4NzyRRLt9BBqVEvn7nn_/view#page='+(page-5);
   return new Response(null,{status:302,headers:{...headers,Location:url}});
  }
  return error(503,'Halaman bukti belum dapat dimuat. Kembali ke rincian dan buka PDF lengkap halaman '+page+'.');
 }
}
