import {unzipSync,zipSync,strFromU8,strToU8} from 'fflate';
import {fail} from './core.mjs';
const decode=s=>String(s||'').replace(/&(?:amp|lt|gt|quot|apos|#\d+|#x[a-f\d]+);/gi,e=>({ '&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'" }[e]||String.fromCodePoint(Math.min(0x10ffff,e.startsWith('&#x')?parseInt(e.slice(3,-1),16):Number(e.slice(2,-1))))));
const attr=(s,key)=>decode(s.match(new RegExp('(?:^|\\s)'+key+'="([^"]*)"'))?.[1]||'');
const texts=s=>[...s.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m=>decode(m[1])).join('');

export function readAdvanceWorkbook(bytes,normalizePrefix=false){
 let files,expanded=0;try{files=unzipSync(bytes,{filter:f=>{const keep=/^(?:xl\/(?:workbook.xml|_rels\/workbook.xml.rels|sharedStrings.xml|worksheets\/sheet\d+.xml))$/.test(f.name);if(keep){expanded+=f.originalSize;if(f.originalSize>8*1024*1024||expanded>16*1024*1024)throw Error('size');}return keep;}});}catch{fail(400,'Excel tidak valid atau terlalu besar.');}
 const doc=p=>{if(!files[p])fail(400,'Struktur Excel tidak lengkap.');const text=strFromU8(files[p]);if(/<!DOCTYPE|<!ENTITY/i.test(text))fail(400,'Deklarasi XML tidak didukung.');return normalizePrefix?text.replace(/<(\/?)x:/g,"<$1"):text;};
 const ss=files['xl/sharedStrings.xml']?[...doc('xl/sharedStrings.xml').matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)].map(x=>texts(x[1])):[];
 const workbook=doc('xl/workbook.xml');
 const sheets=[...workbook.matchAll(/<sheet\s([^>]+)\/?\s*>/g)].map(m=>m[1]),relationships=[...doc('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\s([^>]+)\/?\s*>/g)].map(m=>m[1]);
 const pathFor=sheet=>{const rel=relationships.find(r=>attr(r,'Id')===attr(sheet,'r:id'));
 const target=attr(rel||'','Target');if(!/^\/?(?:xl\/)?worksheets\/sheet\d+\.xml$/.test(target))fail(400,'Lokasi sheet tidak didukung.');
 return target.startsWith('/')?target.slice(1):target.startsWith('xl/')?target:'xl/'+target;};
 const sheetXml=sheet=>doc(pathFor(sheet));
 const readSheet=sheet=>new Map([...sheetXml(sheet).matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map(c=>{const content=c[2]||'',v=content.match(/<v>([^<]*)<\/v>/)?.[1];return [attr(c[1],'r'),attr(c[1],'t')==='s'?ss[Number(v)]:attr(c[1],'t')==='inlineStr'?texts(content):v===undefined?undefined:decode(v)];}));
 return {sheets,readSheet,sheetXml,pathFor,date1904:/date1904="(?:1|true)"/.test(workbook)};
}

export function explicitRecipient(description,column){
 const parts=String(description).split(/(?:^|[\s(,;])(?:a\s*[./]\s*n\.?(?=\s)|atas nama(?=\s)|(?:nama )?penerima\s*:)\s*/i);
 if(parts.length>2)return '';
 const named=(parts[1]||'').split(/\s+desa\b/i)[0].trim().replace(/\)$/,'').trim();
 const cell=String(column??'').trim();
 if(cell&&named&&cell.toLowerCase()!==named.toLowerCase())return '';
 const name=cell||named;
 return name.length<=240&&/^\p{L}[\p{L} .'\x2d]*$/u.test(name)&&!(/^(?:nihil|null|kosong|n\/a)$/i.test(name))?name:'';
}
// Only the YG PJUM table is read. Cached values are used without evaluating formulas.
export function importPjumExcel(bytes,includeLayout=false){
 if(bytes.length>5*1024*1024)fail(413,'Excel maksimal 5 MB.');
 const {sheets,readSheet,pathFor,date1904}=readAdvanceWorkbook(bytes,true);
 if(date1904)fail(400,'Gunakan kalender Excel 1900.');
 const sheet=sheets.find(s=>attr(s,'name').toUpperCase()==='PJUM');if(!sheet)fail(400,'Sheet PJUM tidak ditemukan.');const cells=readSheet(sheet),pumSheet=sheets.find(s=>['PUM','UM'].includes(attr(s,'name').toUpperCase())),pum=pumSheet?readSheet(pumSheet):null;
 // Original signed-off layout: ordinal in A, date in B, total in I.
 const team=cells.get('A15')==='No'&&cells.get('B15')==='Tanggal'&&cells.get('C15')==='Deskripsi'&&cells.get('I15')==='Jumlah'&&/^APRIL-JASA-UM\s/.test(cells.get('A16')||'');
 if(team){
  const id=String(cells.get('C11')||'').replace(/^:\s*/,'').trim();
  if(!id)fail(400,'Nomor PJUM kosong.');
  cells.set('B9',id);
  cells.set('K15','No Receipt');cells.set('L15','Penerima');
  let count=0,sum=0;
  for(let r=17;r<=2000;r++){
   if(cells.get('D'+r)==='TOTAL DIBAYAR (RP)'){
    if(!count||Number(cells.get('I'+r))!==sum)fail(400,'Total PJUM berbeda dari rincian.');
    break;
   }
   if(r===2000)fail(400,'Total PJUM tidak ditemukan.');
   const [no,date,desc,rate,qty,unit,times,,total]=[...'ABCDEFGHI'].map(c=>cells.get(c+r));
   if(!no&&!date&&!desc&&!total)continue;
   const payee=/^Jasa [a-z]+\s+[–-]\s+(.+)$/i.exec(desc||'')?.[1]?.trim();
   if(String(++count)!==no||!payee||!/^\d{5}$/.test(date)||date<36526||date>73050||!(total>0)||!(qty>0)||!(times>0))fail(400,'Periksa baris jasa '+r+'.');
   sum+=Number(total);
   [date,desc,rate,qty,unit,times,'Bulan','1',null,total,no,payee].forEach((v,i)=>cells.set('ABCDEFGHIJKL'[i]+r,v));
  }
 }
 // Dayun field reports: receipt, date, description, rate, volume and total in A:I.
 const fieldLayout=!team&&cells.get('A15')==='No'&&cells.get('B15')==='Tanggal'&&cells.get('C15')==='Deskripsi'&&cells.get('I15')==='Jumlah'&&cells.get('B11')==='No PJUM';
 let sourceUm='';
 if(fieldLayout){
  const header=String(cells.get('A16')||'');
  sourceUm=header.match(/UM asal\s+([^\s|]+)/i)?.[1]||'';
  cells.set('A16',header.split('|').at(-1).trim());
  cells.set('B9',cells.get('C11'));
  let sum=0,found=false;
  for(let r=17;r<=2000;r++){
   if(cells.get('D'+r)==='TOTAL DIBAYAR (RP)'){
    if(!sum||Number(cells.get('I'+r))!==sum)fail(400,'Total PJUM berbeda dari rincian.');
    found=true;break;
   }
   const [no,date,desc,rate,qty,unit,times,period,total]=[...'ABCDEFGHI'].map(c=>cells.get(c+r));
   if(!no&&!date&&!desc&&!total)continue;
   if(!no||!desc||!(Number(date)>=36526&&Number(date)<=73050)||!(total>0))fail(400,'Periksa rincian PJUM baris '+r+'.');
   sum+=Number(total);
   [date,desc,rate,qty,unit,times,period,'1',null,total,String(no).replace(/\.0+$/,'')].forEach((v,i)=>cells.set('ABCDEFGHIJK'[i]+r,v));
  }
  if(!found)fail(400,'Total PJUM tidak ditemukan.');
 }
 const get=(col,r)=>cells.get(col+r),items=[],warnings=[],rowNumbers=[];let activity='',payees=[];
 for(let r=1;r<=2000;r++){
  if(/^(?:no(?:mor)?\.?\s*(?:receipt|k[wu]itansi|bukti))$/i.test(String(get('K',r)||'').trim())){
   payees=['L','M','N'].filter(col=>/^(?:nama )?penerima$/i.test(String(get(col,r)||'').trim()));
  }
  const group=String(get('A',r)||'').trim().match(/^GCI[-_ ]([ABC])\b/i);
  if(group)activity='GCI-'+group[1].toUpperCase();
  const code=String(get('A',r)||'').trim().match(/^(\d+(?:\.\d+)+)\.?(?:\s|$)/);if(code&&(!fieldLayout||r===16))activity=code[1];
  if(!/^\d+(?:\.\d+)?$/.test(get('A',r)||'')||!get('B',r))continue;
  const serial=Number(get('A',r));if(serial<36526||serial>73050)continue;
  if(!get('K',r))fail(400,'Nomor kuitansi belum diisi pada baris '+r+'.');
  const description=String(get('B',r)),rate=Number(get('C',r)),quantity=Number(get('D',r)||1),times=Number(get('F',r)||1),days=Number(get('H',r)||1),subtotal=Math.round(rate*quantity*times*days);
  if(!Number.isSafeInteger(subtotal)||subtotal<0)fail(400,'Nominal Excel tidak valid pada baris '+r+'.');
  if(Number(get('J',r))!==subtotal)fail(400,'Jumlah Excel berbeda dari faktor biaya pada baris '+r+'. Periksa rumusnya.');
  const recipient=payees.length>1?'':explicitRecipient(description,payees.length?get(payees[0],r):'');

  rowNumbers.push(r);
  items.push({date:new Date(Date.UTC(1899,11,30)+Math.floor(serial)*86400000).toISOString().slice(0,10),description,rate,quantity,times,days,unit:String(get('E',r)||'unit'),activity_code:activity,subtotal,receipt_no:String(get('K',r)).trim(),recipient,file_id:'',page:items.length+1});
 }
 if(!items.length||items.length>100)fail(400,'Tidak ditemukan 1–100 rincian bertanggal dengan kolom No Receipt pada sheet PJUM.');
 const numbers=items.map(i=>i.receipt_no.toLowerCase());if(new Set(numbers).size!==numbers.length)fail(400,'Nomor kuitansi pada Excel berulang.');
 warnings.push('Nomor halaman awal mengikuti urutan rincian. Periksa terhadap PDF sebelum mengirim.');
 const clean=v=>String(v||'').replace(/^:\s*/,'').trim(),rawDate=clean(cells.get('B77')).replace(/^Tgl\s*:?\s*/i,''),months=['januari','februari','maret','april','mei','juni','juli','agustus','september','oktober','november','desember'],match=rawDate.toLowerCase().match(/^(\d{1,2})\s+([a-z]+)\s+(20\d{2})$/),month=match?months.indexOf(match[2])+1:0;
 const report_date=match&&month?`${match[3]}-${String(month).padStart(2,'0')}-${match[1].padStart(2,'0')}`:'';
 return {...(includeLayout?{sheetPath:pathFor(sheet),rowNumbers,fieldLayout}:{}),items,total:items.reduce((n,i)=>n+i.subtotal,0),um_number:sourceUm||clean(pum?.get('B6')),report_number:clean(cells.get('B9')),report_date,warnings};
}

export function pjumExcelWithRecipients(bytes, items){
 const {items:original,sheetPath,rowNumbers,fieldLayout}=importPjumExcel(bytes,true);
 const byReceipt=new Map(items.map(item=>[item.receipt_no,item]));
 let expanded=0;
 const files=unzipSync(bytes,{filter:file=>{
  expanded+=file.originalSize;
  if(expanded>24*1024*1024)fail(400,'Isi workbook terlalu besar.');
  return true;
 }});
 const replacements=new Map();
 const escape=value=>value.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
 for(const [index,line] of original.entries()){
  const item=byReceipt.get(line.receipt_no);
  if(!item||!item.recipient||line.recipient||item.description!==line.description||item.date!==line.date||item.subtotal!==line.subtotal)continue;
  replacements.set((fieldLayout?'C':'B')+rowNumbers[index],escape(line.description+' a.n. '+item.recipient));
 }
 const sheet=strFromU8(files[sheetPath]).replace(/<c\s([^>]*?)>([\s\S]*?)<\/c>/g,(cell,attrs,body)=>{
  const replacement=replacements.get(attr(attrs,'r'));
  if(!replacement||/<f(?:\s|>)/.test(body))return cell;
  return '<c '+attrs.replace(/\s+t="[^"]*"/,'')+' t="inlineStr"><is><t xml:space="preserve">'+replacement+'</t></is></c>';
 });
 files[sheetPath]=strToU8(sheet);
 return zipSync(files);
}
