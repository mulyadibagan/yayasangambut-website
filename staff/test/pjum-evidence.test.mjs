import {pjumChoices,pjumReadiness,pjumEmailDraft} from '../public/pjum-options.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {zipSync,strToU8} from 'fflate';
const hook=registerHooks({resolve(s,c,next){if(s==='sanitize-html')return {url:'data:text/javascript,export default ()=>""',shortCircuit:true};return next(s,c);}});
const {importPjumExcel}=await import('../src/pjum-excel.mjs');
const {receiptChecks,receiptImage,receiptNumberCrop,receiptReviewKey,scanReceipt}=await import('../src/pjum-evidence.mjs');
const {PDFDocument}=await import('pdf-lib');
hook.deregister();
function workbook(extra=''){
 const c=(r,v)=>`<c r="${r}"><v>${v}</v></c>`,s=(r,v)=>`<c r="${r}" t="inlineStr"><is><t>${v}</t></is></c>`;
 return zipSync(Object.fromEntries(Object.entries({'xl/workbook.xml':'<workbook><sheets><sheet name="PJUM" r:id="rId1"/></sheets></workbook>','xl/_rels/workbook.xml.rels':'<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>','xl/worksheets/sheet1.xml':'<worksheet><sheetData>'+c('A14','4.1')+c('A15',46293)+s('B15','Honor tim patroli a.n. Seplia Pikar Desa Sepahat')+c('C15',1500000)+c('D15',1)+s('E15','orang')+c('F15',1)+c('J15',1500000)+s('K15','01')+extra+'</sheetData></worksheet>'}).map(([p,v])=>[p,strToU8(v)])));
}
test('YG importer keeps receipt numbering and recomputes totals without evaluating formulas',()=>{
 const p=importPjumExcel(workbook());assert.equal(p.total,1500000);assert.equal(p.items[0].receipt_no,'01');assert.equal(p.items[0].date,'2026-09-28');assert.equal(p.items[0].recipient,'Seplia Pikar');assert.equal(p.items[0].activity_code,'4.1');
 assert.throws(()=>importPjumExcel(new Uint8Array([1,2,3])));
});
const item={receipt_no:'01',recipient:'Seplia Pikar',date:'2026-09-28',subtotal:1500000,description:'Honor tim patroli Seplia Pikar Desa Sepahat',file_id:'proof',page:1};
const file={id:'proof',purpose:'pjum',mime:'application/pdf'};
const scan={file_id:'proof',page:1,result:{receipt_no:'01',recipient:'Seplia Pikar',date:'2026-09-28',amount:1500000,description:'Honor tim patroli Seplia Pikar Desa Sepahat'}};
test('missing, duplicate, future or wrong-ownership evidence never passes completeness',()=>{
 assert.equal(receiptChecks({items:[item]},[file],[scan]).matched,1);
 assert.equal(receiptChecks({items:[item,item]},[file],[scan]).complete,false);
 assert.equal(receiptChecks({items:[{...item,file_id:'another-request'}]},[file],[scan]).complete,false);
 assert.equal(receiptChecks({items:[{...item,date:'2099-01-01'}]},[file],[scan]).complete,false);
 assert.equal(receiptChecks({items:[item]},[file],[{...scan,result:{...scan.result,amount:1}}]).matched,0);
 assert.equal(receiptChecks({items:[item]},[file],[scan],'2026-10-05').rows[0].notes.length,0);
 assert.equal(receiptChecks({items:[item]},[file],[]).rows[0].read,false);
});
test('unsupported PDFs remain explicitly manual and invalid pages are rejected',async()=>{
 const pdf=await PDFDocument.create();pdf.addPage();const bytes=await pdf.save();assert.ok((await receiptImage(bytes,'application/pdf',1)).error);await assert.rejects(()=>receiptImage(bytes,'application/pdf',2));
});
test('OCR never uses expected receipt values and malformed model output stays unverified',async()=>{
 const jpeg=new Uint8Array([255,216,255]);const env={AI:{async run(model,input){assert.ok(input.messages[0].content[0].text.includes('Never infer'));return {choices:[{message:{content:'{"receipt_no":"01","recipient":"Seplia Pikar","date":"2026-09-28","amount":1500000,"description":"Honor"}'}}]};}}};
 assert.equal((await scanReceipt(env,jpeg,'image/jpeg',1)).amount,1500000);
 env.AI.run=async()=>({response:'not JSON'});assert.ok((await scanReceipt(env,jpeg,'image/jpeg',1)).error);
});

test('Excel file selection reaches the import API while genuinely edited report fields block it',async()=>{
 const {readFile}=await import('node:fs/promises'),{parseHTML}=await import('linkedom'),{createContext,runInContext}=await import('node:vm'),{advancesPage}=await import('../src/advances-page.mjs');
 const {document,Event}=parseHTML(advancesPage());let imports=0;
 const {pjumRegister}=await import('../public/pjum-register.js');
 const context=createContext({document,pjumRegister,pjumChoices,pjumReadiness,pjumEmailDraft,window:{addEventListener(){}},location:{search:''},URLSearchParams,confirm:()=>true,fetch:async url=>{if(url.includes('import_excel')){imports++;throw Error('Import request reached');}return {ok:true,json:async()=>url.endsWith('/me')?{id:'mul',name:'Mulyadi',director:true}:[]};}});
 runInContext((await readFile(new URL('../public/advances.js',import.meta.url),'utf8')).replace("import {pjumChoices,pjumReadiness,pjumEmailDraft} from '/pjum-options.js';",'').replace("import {pjumRegister} from '/pjum-register.js';",''),context);await new Promise(setImmediate);
 runInContext("current={id:'request',creator:'mul',version:1,status:'disbursed',total:1,payload:{},files:[]};",context);
 runInContext("addItem('#pjum-items',{date:'2026-11-15',description:'Honor',receipt_no:'1',recipient:'Penerima',page:1,quantity:1,times:1,days:1,rate:1500000,unit:'orang'},true);",context);for(const input of document.querySelectorAll('#pjum-items input[type=number]')){const value=Number(input.value),min=Number(input.min),step=Number(input.step);assert.ok(value>=min,input.dataset.key+' minimum');assert.ok(Math.abs((value-min)/step-Math.round((value-min)/step))<0.00001,input.dataset.key+' accepts whole-number input');}runInContext('dirty=false',context);
 const picker=document.querySelector('#import-pjum');Object.defineProperty(picker,'files',{value:[{name:'test.xlsx',size:100}]});picker.dispatchEvent(new Event('input',{bubbles:true}));picker.onchange();await new Promise(setImmediate);assert.equal(imports,1);
 document.querySelector('#pjum-form textarea').dispatchEvent(new Event('input',{bubbles:true}));picker.onchange();await new Promise(setImmediate);assert.equal(imports,1);assert.match(document.querySelector('#notice').textContent,/Simpan perubahan/);
 runInContext("dirty=false;current={id:'sent',creator:'mul',creator_name:'Mulyadi',number:'10/ARC3',status:'pjum_submitted',total:100,actual:100,payload:{activity:'Monitoring'},report:{items:[{receipt_no:'1',date:'2026-11-01',recipient:'Tim',description:'Honor',subtotal:100,file_id:'pdf',page:1}],report_date:'2026-11-16',total:100,notes:''},checks:{complete:true,rows:[{index:0,receipt_no:'1',issues:[],warnings:[],read:true,result:{}}]},files:[{id:'pdf',purpose:'pjum',mime:'application/pdf',filename:'kuitansi.pdf'}]};rows=[current,{...current,id:'sent2',number:'11/ARC3',status:'pjum_draft'},{...current,id:'closed',number:'12/ARC3',status:'closed'}];renderSubmittedPjum();renderPairSummary();",context);
 assert.equal(document.querySelectorAll('#submitted-pjum-list button').length,3);assert.match(document.querySelector('#submitted-pjum-list').textContent,/12\/ARC3/);assert.equal(document.querySelector('#send-pjum'),null);assert.ok(document.querySelector('.pjum-report-preview').open);assert.match(document.querySelector('.pjum-saved-files a').href,/preview=1/);
 runInContext("me={id:'riena',name:'Riena',finance:true,director:false};current.files.push({id:'xls',purpose:'pjum',mime:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',filename:'laporan.xlsx'});current.drive={files:[{file_id:'pdf',status:'archived',web_url:'https://drive.google.com/file/d/proof/view'},{file_id:'xls',status:'archived',web_url:'https://docs.google.com/spreadsheets/d/report/edit'}]};renderReviewSummary();",context);
 assert.equal(document.querySelector('#simple-pjum-review').hidden,false);
 assert.ok(document.body.classList.contains('pjum-review'));
 assert.equal(document.querySelectorAll('#simple-pjum-review .review-documents article').length,2);
 assert.ok(document.querySelector('#simple-pjum-review').textContent.includes('Tidak ada sisa UM'));assert.ok(!document.querySelector('#simple-pjum-review').textContent.includes('Catatan pelapor'));
 assert.equal(document.querySelectorAll('#simple-pjum-review .pjum-comparison').length,0);
 assert.ok(document.querySelectorAll('#simple-pjum-review a')[0].href.startsWith('https://drive.google.com/'));
 runInContext("me={id:'mul',name:'Mulyadi',finance:false,director:true};location.search='?view=review';renderReviewSummary();",context);
 assert.ok(document.querySelector('#simple-pjum-review').textContent.includes('Menunggu pemeriksaan Bu Riena'));
 runInContext("location.search='';renderReviewSummary();",context);
 assert.equal(document.body.classList.contains('pjum-review'),false);

});

test('number retry reads a cropped top-right margin and preserves previously read receipt fields',async()=>{
 const {default:jpeg}=await import('jpeg-js');const data=new Uint8Array(100*100*4).fill(255);const bytes=jpeg.encode({data,width:100,height:100},90).data;let calls=0;const previous={receipt_no:null,recipient:'Seplia Pikar',date:'2026-09-28',amount:1500000,description:'Honor'};
 const env={AI:{async run(model,input){calls++;const content=input.messages[0].content;assert.match(content[0].text,/Never infer/);const image=jpeg.decode(Buffer.from(content[1].image_url.url.split(',')[1],'base64'));assert.equal(image.width,166);assert.equal(image.height,112);return {response:'{\"receipt_no\":\"1\"}'};}}};
 const result=await scanReceipt(env,bytes,'image/jpeg',1,previous);assert.equal(calls,1);assert.equal(result.receipt_no,'1');assert.equal(result.amount,previous.amount);assert.equal(result.recipient,previous.recipient);
 env.AI.run=async()=>({response:'{\"receipt_no\":null}'});const unread=await scanReceipt(env,bytes,'image/jpeg',1,previous);assert.equal(unread.receipt_no,null);assert.equal(unread.amount,previous.amount);
});

test('header JPEG encoding works when the worker has no global Buffer',async()=>{const {default:jpeg}=await import('jpeg-js');const bytes=jpeg.encode({data:new Uint8Array(40000).fill(255),width:100,height:100},90).data;const saved=globalThis.Buffer;try{delete globalThis.Buffer;const cropped=receiptNumberCrop(bytes);assert.ok(cropped.length>0);}finally{globalThis.Buffer=saved;}});

test('manual review is bound to the exact report row and preserves automatic comparisons',()=>{const review={index:0,key:receiptReviewKey(item),status:'matched',actor_email:'owner@example.com',created_at:'2026-11-16T00:00:00Z'};const report={items:[item],receipt_reviews:[review]};const checked=receiptChecks(report,[file],[{...scan,result:{error:'Not read'}}]);assert.equal(checked.unresolved,0);assert.equal(checked.rows[0].comparisons[0].status,'Belum terbaca');assert.equal(receiptChecks({...report,items:[{...item,subtotal:1}]},[file],[scan]).unresolved,1);assert.equal(receiptChecks({...report,receipt_reviews:[{...review,status:'needs_fix'}]},[file],[scan]).unresolved,1);});

test('matching receipt fields allow submission despite wording and timing notes',()=>{const result=receiptChecks({items:[item]},[file],[{...scan,result:{...scan.result,description:'Pembayaran honor patroli'}}],'2026-10-05');assert.equal(result.unresolved,0);assert.equal(result.matched,1);assert.equal(result.rows[0].warnings.length,0);assert.equal(result.rows[0].notes.length,1);assert.ok(result.rows[0].comparisons.every(c=>c.status==='Cocok'));for(const field of ['receipt_no','recipient','date','amount']){const bad={...scan.result,[field]:field==='amount'?1:field==='date'?'2026-09-27':'Tidak cocok'};assert.equal(receiptChecks({items:[item]},[file],[{...scan,result:bad}]).unresolved,1,field);}});

test('a vendor receipt can be complete when the Excel description omits the recipient',()=>{
 const checked=receiptChecks({items:[{...item,recipient:''}]},[file],[scan]);
 assert.equal(checked.complete,true);
 assert.equal(checked.unresolved,1);
 assert.equal(checked.rows[0].comparisons.find(c=>c.field==='recipient').status,'Tidak tercantum di Excel');
 assert.equal(checked.rows[0].comparisons.find(c=>c.field==='recipient').actual,'Seplia Pikar');
});

test('OCR retains an explicit printed invoice reference from the full image',async()=>{
 const env={AI:{async run(){return {response:JSON.stringify({receipt_no:'INV-123',recipient:'Hotel',amount:350000})};}}};
 assert.equal((await scanReceipt(env,new Uint8Array([255,216,255]),'image/jpeg',1)).receipt_no,'INV-123');
});

test('rental rates require two consistent printed totals and explicit duration',async()=>{
 const {parseReading}=await import('../src/pjum-evidence.mjs');
 const rental={document_type:'rental',currency:'IDR',units:'3 hari',unit_price:'125.000',amount:'125.000',jumlah:'375.000',paid_total:'375.000',departure_date:'02 Desember 2026'};
 assert.equal(parseReading(rental).amount,375000);
 assert.equal(parseReading(rental).date,'2026-12-02');
 for(const patch of [{amount:'315.000'},{units:'2 hari'},{jumlah:'315.000'},{paid_total:null},{currency:'MYR'}])
  assert.equal(parseReading({...rental,...patch}).amount,null);
});
test('archive zoom retains original pixels in the source and skips blank margins',async()=>{
 const {prepareReceipt}=await import('../src/pjum-evidence.mjs');
 const {default:jpeg}=await import('jpeg-js');
 const width=760,height=1100,data=new Uint8Array(width*height*4).fill(255);
 const encode=()=>({mime:'image/jpeg',bytes:jpeg.encode({data,width,height},95).data});
 const blank=encode();assert.equal(prepareReceipt(blank),blank);
 for(let y=14;y<34;y++)data.fill(0,(y*width+690)*4,(y*width+697)*4);
 for(let y=400;y<415;y++)data.fill(0,(y*width+55)*4,(y*width+640)*4);
 const scan=encode(),copy=scan.bytes.slice(0);
 const output=jpeg.decode(prepareReceipt(scan).bytes);
 assert.equal(output.width,width);assert.ok(output.height<height&&output.height>415);
 assert.deepEqual(scan.bytes,copy);
});
test('first pass preserves original JPEG, reads labelled fields, and keeps conflicting dates unresolved',async()=>{
 const {parseReading}=await import('../src/pjum-evidence.mjs');
 const {default:jpeg}=await import('jpeg-js');
 const data=new Uint8Array(760*1100*4).fill(255);
 for(let y=14;y<34;y++)data.fill(0,(y*760+690)*4,(y*760+697)*4);
 const bytes=jpeg.encode({data,width:760,height:1100},95).data;
 let calls=0;
 const env={AI:{run:async(model,x)=>{
  calls++;
  assert.equal(x.messages[0].content[1].image_url.url,'data:image/jpeg;base64,'+Buffer.from(bytes).toString('base64'));
  return {response:{document_type:'receipt',receipt_no:'No. 08',date_text:'Tgl. 07 Desember 2026',currency:'IDR',amount:'175.000',recipient:'Dibayar Kepada: Contoh'}};
 }}};
 const r=await scanReceipt(env,bytes,'image/jpeg',1);
 assert.equal(calls,1);assert.equal(r.receipt_no,'08');assert.equal(r.date,'2026-12-07');assert.equal(r.recipient,'Contoh');
 assert.equal(parseReading({date_text:'Tanggal: 07 Desember 2026',date:'2026-12-08'}).date,null);
 assert.equal(parseReading({receipt_no:'No. 08',vendor_reference:'08'}).receipt_no,null);
});

test('merchant, named payee and stay dates are independent from customer and check-in',async()=>{
 const {receiptPayee,parseReading}=await import('../src/pjum-evidence.mjs');
 const lodging={document_type:'lodging',merchant_name:'Wisma Contoh',recipient:'Tamu',checkin_date:'02/04/2026',checkout_date:'Check-out: 05 / 04 / 2026'};
 assert.equal(receiptPayee(lodging),'Wisma Contoh');
 assert.equal(parseReading(lodging).date,'2026-04-05');
 assert.equal(parseReading({...lodging,payment_date:'03 April 2026'}).date,'2026-04-03');
 assert.equal(parseReading({...lodging,payment_date:'03 April 2026',date_text:'02 April 2026'}).date,null);
 assert.equal(receiptPayee({document_type:'receipt',paid_to:'Nama Lengkap (Ketua Kelompok)',recipient:'Penandatangan'}),'Nama Lengkap');
 assert.equal(parseReading({document_type:'rental',departure_date:'Tanggal Berangkat: 9 Des 2026'}).date,'2026-12-09');
});
test('body retry may not replace an archive number with a vendor serial',async()=>{
 const env={AI:{run:async()=>({response:{receipt_no:'124',document_type:'rental',merchant_name:'Usaha',amount:350000,departure_date:'10/10/2026'}})}};
 const r=await scanReceipt(env,new Uint8Array([255,216,255]),'image/jpeg',1,{error:'unreadable'},null,true);
 assert.equal(r.receipt_no,null);assert.equal(r.recipient,'Usaha');assert.equal(r.date,'2026-10-10');
});
test('parallel margin read never substitutes a serial or writes a report',async()=>{
 const {scanBatch}=await import('../src/pjum-evidence.mjs');
 const {default:jpeg}=await import('jpeg-js');
 const data=new Uint8Array(160*180*4).fill(255);
 const bytes=jpeg.encode({data,width:160,height:180},90).data;
 for(const number of ['8','1234',null]){
  let reads=0;
  const env={MEDIA:{get:async()=>({arrayBuffer:async()=>bytes})},AI:{run:async(_,input)=>{
   reads++;
   const margin=input.messages[0].content[0].text.includes('TOP RIGHT');
   return {response:margin?{receipt_no:number}:{document_type:'lodging',recipient:'Hotel Contoh',receipt_no:'1234',vendor_reference:'1234',amount:700000,date_text:'25 Desember 2026'}};
  }}};
  const [{result}]=await scanBatch(env,[{file_id:'one',file:{mime:'image/jpeg'},page:1}]);
  assert.equal(reads,number===null?3:2);assert.equal(result.receipt_no,number==='8'?'8':null);
  assert.equal(result.vendor_reference,'1234');assert.equal(result.date,'2026-12-25');
 }
});

test('explicit beneficiary outranks institutional header and blank labelled names remain unresolved',async()=>{
 const {receiptPayee}=await import('../src/pjum-evidence.mjs');
 const header={document_type:'lodging',merchant_name:'Organisation',recipient:'Organisation',has_paid_to:true};
 assert.equal(receiptPayee({...header,paid_to:'Nama Penerima (Bendahara Unit)'}),'Nama Penerima');
 assert.equal(receiptPayee({...header,paid_to:'  '}),null);
 assert.equal(receiptPayee({...header,has_paid_to:false}),'Organisation');
});
test('isolated narrow receipt gets its own OCR view while a full form stays original',async()=>{
 const {receiptViews}=await import('../src/pjum-evidence.mjs');
 const {default:jpeg}=await import('jpeg-js');
 const width=720,height=1050,data=new Uint8Array(width*height*4).fill(255);
 function views(left,right){
  for(let y=160;y<820;y+=18)for(let i=y;i<y+5;i++)data.fill(0,(i*width+left)*4,(i*width+right)*4);
  return receiptViews({mime:'image/jpeg',bytes:jpeg.encode({data,width,height},94).data});
 }
 const narrow=views(200,520),full=views(80,640);
 assert.ok(narrow.focused?.bytes.length);
 assert.equal(full.focused,undefined);
 assert.ok(full.numberCrop.length);
});
test('merchant and date parsing preserves explicit fields across vendor type labels',async()=>{
 const {parseReading,receiptPayee}=await import('../src/pjum-evidence.mjs');
 const lodging={document_type:'Hotel Receipt',merchant_name:'Hotel Contoh',recipient:'Guest',checkout_date:'07/08/2026'};
 assert.equal(receiptPayee(lodging),'Hotel Contoh');
 assert.equal(parseReading(lodging).date,'2026-08-07');
 assert.equal(receiptPayee({document_type:'receipt',merchant_name:'Usaha Contoh'}),'Usaha Contoh');
 assert.equal(receiptPayee({...lodging,has_paid_to:'true'}),null);
 assert.equal(parseReading({document_type:'Car_Rental',departure_date:'09/08/2026'}).date,'2026-08-09');
 assert.equal(parseReading({...lodging,date:'2026-08-01'}).date,null);
});

test('wide slip repeats detail panels without replacing the source or its margin',async()=>{
 const {receiptViews}=await import('../src/pjum-evidence.mjs');
 const {default:jpeg}=await import('jpeg-js');
 const width=720,height=1050,data=new Uint8Array(width*height*4).fill(255);
 for(let y=120;y<360;y+=11)for(let i=y;i<y+4;i++)data.fill(0,(i*width+20)*4,(i*width+700)*4);
 const bytes=jpeg.encode({data,width,height},93).data,copy=Uint8Array.from(bytes);
 const v=receiptViews({mime:'image/jpeg',bytes});
 assert.equal(v.columns,true);assert.ok(jpeg.decode(v.focused.bytes).height>height);
 assert.deepEqual(Uint8Array.from(bytes),copy);assert.ok(v.numberCrop.length);
});
test('parallel layout trial keeps page order and visits each offset once',async()=>{
 const {readFile}=await import('node:fs/promises');
 const js=await readFile(new URL('../public/advances.js',import.meta.url),'utf8');
 const block=js.slice(js.indexOf('   const kinds=new Array(proof.pages)'),js.indexOf('   const mapping=mapReceipts(kinds,items)'));
 const run=new Function('request','proof','panel','row','current','status','return (async()=>{'+block+'return kinds})()');
 const offsets=[],row={id:'test',version:2};
 const results=await run(async(path,method,b)=>{
  assert.equal(b.trial,true);assert.equal(path,'/test/receipt_layout');
  offsets.push(b.offset);
  await new Promise(resolve=>setTimeout(resolve,b.offset===0?10:1));
  return {kinds:Array.from({length:Math.min(3,32-b.offset)},(_,i)=>i+b.offset)};
 },{pages:32,id:'pdf'},{isConnected:true},row,row,{});
 assert.deepEqual(results,Array.from({length:32},(_,i)=>i));
 assert.equal(offsets.length,11);assert.equal(new Set(offsets).size,11);
});

test('number crop ignores detached scanner dust but keeps substantial lower ink',async()=>{
 const width=800,height=1600,data=new Uint8Array(width*height*4).fill(255);
 function ink(x,y,w,h){
  for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)data.fill(0,(j*width+i)*4,(j*width+i)*4+3);
 }
 const crop=()=>receiptNumberCrop(null,{width,height,data});
 ink(710,8,6,22);ink(732,8,5,22);
 const clean=crop();
 ink(758,58,2,3);
 assert.deepEqual(crop(),clean);
 ink(737,54,8,8);
 assert.notDeepEqual(crop(),clean);
});

test('wide rental requires independent totals and rejects an unconfirmed tariff',async()=>{
 const {parseReading}=await import('../src/pjum-evidence.mjs');
 const v={document_type:'rental',currency:'IDR',unit_price:'125000',units:'3',jumlah:'375000',paid_total:'375000'};
 assert.equal(parseReading(v,true).amount,375000);
 assert.equal(parseReading({...v,paid_total:null,amount:'125000'},true).amount,null);
 assert.equal(parseReading({...v,jumlah:'125000'},true).amount,null);
 assert.equal(parseReading({...v,units:null,jumlah:'125000',paid_total:'125000'},true).amount,null);
 assert.equal(parseReading({...v,units:'1',jumlah:'125000',paid_total:'125000'},true).amount,125000);
});

test('archive pair preserves both ink groups and rejects ambiguous segmentation',async()=>{
 const {archivePair}=await import('../src/pjum-evidence.mjs');
 const width=960,height=1600,data=new Uint8Array(width*height*4).fill(255);
 const view=()=>archivePair({width,height,data});
 function ink(x,y,w,h){
  for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)data.fill(0,(j*width+i)*4,(j*width+i)*4+3);
 }
 ink(850,10,9,20);assert.equal(view(),null);
 ink(865,12,12,18);const pair=view();assert.ok(pair);
 assert.equal(pair.data[(32*pair.width+32)*4],0);
 assert.equal(pair.data[(60*pair.width+pair.width-33)*4],0);
 ink(890,56,2,2);assert.deepEqual(view(),pair);
 ink(884,9,10,20);assert.equal(view(),null);
});

test('paired OCR preserves original and separated views without modifying input',async()=>{
 const {archivePair,pairedView}=await import('../src/pjum-evidence.mjs');
 const width=800,height=1400,data=new Uint8Array(width*height*4).fill(255);
 for(let y=8;y<26;y++)for(const x of [680,695])data.fill(0,(y*width+x)*4,(y*width+x+9)*4);
 const src={width,height,data},copy=data.slice(),pair=archivePair(src),view=pairedView(src,pair);
 assert.ok(view.height>pair.height);
 const offset=(view.height-pair.height)*view.width*4;
 assert.ok(view.data.subarray(0,offset).includes(0));
 assert.ok(view.data.subarray(offset).includes(0));
 assert.deepEqual(data,copy);
});
test('conflicting printed signature cannot replace the labelled beneficiary',async()=>{
 const env={AI:{run:async()=>({response:{document_type:'receipt',paid_to:'Contoh A',signed_name:'Contoh B',amount:10000,currency:'IDR'}})}};
 const r=await scanReceipt(env,new Uint8Array([255,216,255]),'image/jpeg',1);
 assert.equal(r.recipient,'Contoh A');assert.equal(r.recipient_conflict,true);
});

test('Indonesian receipt dates keep explicit years and reject invalid dates',async()=>{
 const {parseReading}=await import('../src/pjum-evidence.mjs');
 for(const [date_text,expected] of [['Senin, 5 Januari, 2026','2026-01-05'],['31 Februari, 2026',null],['5 Januari',null]]){
  assert.equal(parseReading({date_text}).date,expected);
 }
});
test('date-only retry cannot change recipient or paid total',async()=>{
 const env={AI:{run:async()=>({response:{date_text:'12/11/2026',recipient:'Other',amount:1}})}};
 const previous={recipient:'Example',amount:123000,date:null};
 const r=await scanReceipt(env,new Uint8Array([255,216,255]),'image/jpeg',1,previous,null,true,true,{focused:true});
 assert.equal(r.date,'2026-11-12');assert.equal(r.amount,previous.amount);assert.equal(r.recipient,previous.recipient);assert.equal(r.amount_conflict,true);
});

test('date detail repeats the correct region, retains the full slip and caps memory',async()=>{
 const {datePanel}=await import('../src/pjum-evidence.mjs');
 const width=120,height=200,data=new Uint8Array(width*height*4).fill(255);
 data[0]=12;data[4*(96*width+69)]=34;
 const src={width,height,data},copy=data.slice();
 const header=datePanel(src),rental=datePanel(src,true);
 assert.equal(header.data[4*30],12);
 assert.equal(header.data[4*224*180],12);
 assert.equal(rental.data[4*224*180],34);
 assert.deepEqual(data,copy);
 assert.equal(datePanel({width:1800,height:2600,data}),null);
});

test('Jasa: match internal order only with distinct service months and complete PDF',()=>{
 const items=['September','Oktober'].map((month,i)=>({description:'Jasa '+month+' – Ani',file_id:'pdf',page:i+1,receipt_no:String(i+1),recipient:'Ani',date:'2025-12-09',subtotal:100}));
 const files=[{id:'pdf',pages:2,purpose:'pjum',mime:'application/pdf'}];
 const scans=items.map(i=>({file_id:'pdf',page:i.page,result:{date:i.date,recipient:i.recipient,amount:i.subtotal,description:i.description}}));
 const check=()=>receiptChecks({items},files,scans);
 assert.equal(check().unresolved,0);
 assert.equal(check().rows[0].comparisons[0].source,'page_order');
 assert.equal(scans[0].result.receipt_no,undefined);
 for(const conflict of [{amount:101},{recipient:'Ana'},{receipt_no:'87'},{date_conflict:true},{description:'Jasa September'},{description:'Jasa'}]){
  const before=scans[1].result;
  scans[1].result={...before,...conflict};assert.ok(check().unresolved);scans[1].result=before;
 }
 files[0].pages=3;assert.ok(check().unresolved);
});
