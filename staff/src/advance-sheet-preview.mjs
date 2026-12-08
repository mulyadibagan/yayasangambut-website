import {unzipSync,strFromU8} from 'fflate';
import {readAdvanceWorkbook} from './pjum-excel.mjs';
import {Buffer} from "node:buffer";
import {fail} from './core.mjs';

const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const coordinate=ref=>{
 const match=/^([A-Z]{1,3})([1-9]\d{0,6})$/.exec(ref);
 if(!match)return null;
 const column=[...match[1]].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0);
 return {column,row:Number(match[2])};
};
const columnName=n=>n>26?columnName(Math.floor((n-1)/26))+columnName((n-1)%26+1):String.fromCharCode(64+n);

function sheetImages(bytes,path,xml){
 const images=new Map(),drawingId=xml.match(/<drawing\b[^>]*r:id="([^"]+)"/)?.[1];
 if(!drawingId)return images;
 let size=0;
 const files=unzipSync(bytes,{filter:file=>{
  const allowed=/^xl\/(?:worksheets\/_rels\/sheet\d+\.xml\.rels|drawings\/(?:_rels\/)?drawing\d+\.xml(?:\.rels)?|media\/[\w.-]+\.(?:png|jpeg|jpg))$/i.test(file.name);
  if(!allowed)return false;
  size+=file.originalSize;
  return size<=8*1024*1024&&file.originalSize<=2*1024*1024;
 }});
 const read=path=>files[path]?strFromU8(files[path]):'';
 const relationship=(xml,id)=>[...xml.matchAll(/<Relationship\s([^>]+)>/g)]
  .find(([,attrs])=>attrs.match(/\bId="([^"]+)"/)?.[1]===id)?.[1].match(/\bTarget="([^"]+)"/)?.[1]||'';
 const drawingName=relationship(read('xl/worksheets/_rels/'+path.split('/').at(-1)+'.rels'),drawingId).match(/^(?:\.\.\/|\/xl\/)drawings\/(drawing\d+\.xml)$/)?.[1];
 if(!drawingName)return images;
 const rels=read('xl/drawings/_rels/'+drawingName+'.rels');
 for(const [,anchor] of read('xl/drawings/'+drawingName).matchAll(/<xdr:(?:one|two)CellAnchor\b[^>]*>([\s\S]*?)<\/xdr:(?:one|two)CellAnchor>/g)){
  const origin=anchor.match(/<xdr:from>([\s\S]*?)<\/xdr:from>/)?.[1]||'';
  const row=Number(origin.match(/<xdr:row>(\d+)<\/xdr:row>/)?.[1]),col=Number(origin.match(/<xdr:col>(\d+)<\/xdr:col>/)?.[1]);
  const id=anchor.match(/\br:embed="([^"]+)"/)?.[1];
  const name=id&&relationship(rels,id).match(/^(?:\.\.\/|\/xl\/)media\/([\w.-]+\.(png|jpe?g))$/i);
  if(!name||!Number.isInteger(row)||!Number.isInteger(col))continue;
  const content=files['xl/media/'+name[1]];
  if(!content)continue;
  const mime=name[2].toLowerCase()==='png'?'png':'jpeg';
  const image='<img src="data:image/'+mime+';base64,'+Buffer.from(content).toString("base64")+'" alt=""'+(row===0&&col===0?' class="letterhead"':'')+'>';
  images.set((row+1)+':'+(col+1),image);
 }
 return images;
}

export function advanceSheetPreview(bytes,kind,filename){
 const {sheets,readSheet,sheetXml,pathFor,date1904}=readAdvanceWorkbook(bytes);
 const label=kind.toUpperCase(),names=kind==='um'?['PUM','UM']:['PJUM'];
 const sheet=sheets.find(entry=>names.includes(entry.match(/\bname="([^"]+)"/)?.[1].toUpperCase()));
 if(!sheet)fail(400,'Lembar '+label+' tidak ditemukan.');
 const cells=readSheet(sheet),data=[...cells].filter(([,value])=>value!==''&&value!=null).map(([ref])=>coordinate(ref)).filter(Boolean);
 const lastRow=data.reduce((n,c)=>Math.max(n,c.row),0),lastCol=data.reduce((n,c)=>Math.max(n,c.column),0);
 if(!lastRow||lastRow>2000||lastCol>80||lastRow*lastCol>40000)fail(400,'Ukuran lembar Excel tidak didukung untuk pratinjau.');
 const xml=sheetXml(sheet),images=sheetImages(bytes,pathFor(sheet),xml);
 const merges=new Map(),covered=new Set();
 for(const [,ref] of xml.matchAll(/<mergeCell\s+ref="([^"]+)"/g)){
  const [start,end]=ref.split(':').map(coordinate);
  if(!start||!end||start.row>lastRow||start.column>lastCol||end.row<start.row||end.column<start.column||covered.has(start.row+':'+start.column))continue;
  const bottom=Math.min(end.row,lastRow),right=Math.min(end.column,lastCol);
  merges.set(start.row+':'+start.column,[bottom-start.row+1,right-start.column+1]);
  for(let r=start.row;r<=bottom;r++)for(let c=start.column;c<=right;c++){
   if(r!==start.row||c!==start.column)covered.add(r+':'+c);
  }
 }
 if(images.get('1:1')?.includes('letterhead')&&!merges.has('1:1')){
  merges.set('1:1',[1,lastCol]);
  for(let c=2;c<=lastCol;c++)covered.add('1:'+c);
 }
 const date=new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeZone:'UTC'}),number=new Intl.NumberFormat('id-ID',{maximumFractionDigits:8});
 const columns=Array.from({length:lastCol},(_,i)=>columnName(i+1));
 const rows=Array.from({length:lastRow},(_,i)=>{
  const row=i+1;
  return '<tr><th scope="row">'+row+'</th>'+columns.map((col,i)=>{
   const key=row+':'+(i+1);
   if(covered.has(key))return '';
   const [height,width]=merges.get(key)||[1,1],value=cells.get(col+row)??'',numeric=/^-?\d+(?:\.\d+)?$/.test(value);
   let display=value;
   if(kind==='pjum'&&col==='A'&&numeric&&Number(value)>=36526&&Number(value)<=73050){
    display=date.format(Date.UTC(1899,11,30)+(Math.floor(Number(value))+(date1904?1462:0))*86400000);
   }else if(numeric&&['C','J'].includes(col))display=number.format(Number(value));
   return '<td'+(height>1?' rowspan="'+height+'"':'')+(width>1?' colspan="'+width+'"':'')+(numeric?' class="number"':'')+'>'+escape(display)+(images.get(key)||'')+'</td>';
  }).join('')+'</tr>';
 }).join('');
 return new Response(`<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Pratinjau ${label} – ${escape(filename)}</title><style>
 body{margin:24px;font:14px system-ui,sans-serif;color:#20352b;background:#f3f6f4}h1{font-size:20px;margin:0 0 4px}p{overflow-wrap:anywhere}button{font:inherit;padding:9px 16px;cursor:pointer;margin-bottom:16px}.sheet{overflow:auto;background:white}table{border-collapse:collapse;width:100%;table-layout:fixed}th,td{border:1px solid #d5ded8;padding:5px;white-space:pre-wrap;overflow-wrap:anywhere}th{background:#e6efe9}th:first-child{width:30px}td:nth-child(3){width:31%}.number{text-align:right}td img{display:block;max-width:100%;max-height:65px}td img.letterhead{max-width:min(85vw,850px);max-height:110px}thead th:nth-child(3){width:31%}
 @page{size:A4 landscape;margin:9mm}@media print{body{margin:0;background:white;font-size:9pt}button,thead,tbody th{display:none}.sheet{overflow:visible}tr{break-inside:avoid}th,td{padding:3px}}
 </style><h1>Pratinjau Excel ${label}</h1><p>${escape(filename)}</p><button id="print" type="button">Cetak ${label}</button><div class="sheet"><table><thead><tr><th></th>${columns.map(c=>'<th scope="col">'+c+'</th>').join('')}</tr></thead><tbody>${rows}</tbody></table></div><script src="/invoice-print.js" defer></script></html>`,
 {headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
}
