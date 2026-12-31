import {unzipSync,strFromU8} from 'fflate';
function fromDrive(bytes,rs){
 const contents=unzipSync(new Uint8Array(bytes),{filter:f=>/^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/sheet\d+\.xml)$/.test(f.name)&&f.originalSize<8000000});
 const xml=name=>strFromU8(contents['xl/'+name]);
 const decode=s=>s.replace(/&#(x[\da-f]+|\d+);/gi,(_,v)=>String.fromCodePoint(v[0]==='x'?parseInt(v.slice(1),16):+v)).replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&apos;/g,"'").replace(/&quot;/g,'"').replace(/&amp;/g,'&');
 const attr=(s,k)=>decode(s.match(new RegExp('\\s'+k+'="([^"]*)"'))?.[1]||'');
 const strings=s=>Array.from(s.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g),m=>decode(m[1])).join('');
 const shared=contents['xl/sharedStrings.xml']?Array.from(xml('sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g),m=>strings(m[1])):[];
 const paths=new Map(Array.from(xml('_rels/workbook.xml.rels').matchAll(/<Relationship\s[^>]+>/g),([s])=>[attr(s,'Id'),attr(s,'Target').replace(/^\/xl\//,'')]));
 const tabs=new Map(Array.from(xml('workbook.xml').matchAll(/<sheet\s[^>]+>/g),([s])=>[attr(s,'name'),paths.get(attr(s,'r:id'))]));
 return rs.map(range=>{
 const [,name,start,last,end]=range.match(/^(.+)!A(\d+):([A-Z])(\d+)$/);
 const rows=Array.from({length:end-start+1},()=>[]);
 for(const [,a,body] of xml(tabs.get(name)).matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)){
 if(!body)continue;
 const ref=attr(' '+a,'r'),col=ref.charCodeAt(0)-65,i=Number(ref.slice(1))-start;
 if(!rows[i]||col>last.charCodeAt(0)-65)continue;
 const t=attr(' '+a,'t'),v=body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
 if(t==='inlineStr')rows[i][col]=strings(body);
 else if(v!==undefined)rows[i][col]=t==='s'?shared[+v]:t==='b'?v==='1':decode(v);
 }
 return rows;
 });
}

import {driveAccess} from './agenda-drive.mjs';
const rootName='TER IMPLI GEF-6 — Folder Kerja';
const ranges=['Checklist Mulyadi!A1:B153','Matriks!A1:N27','Misi!A1:I14','Sumber!A1:E119','Profil desa!A1:M15','Stasiun TMA!A1:J12','Rujukan desa!A1:D12','Dayun!A1:I10','Tanjung!A1:I10','Muara Merang!A1:I10','Panduan misi!A1:C12','Rujukan Kuesioner!A1:F28','Endline desa!A1:Z33','Kesenjangan TER!A1:G15','Catatan lapangan!A1:S250'];
const tasks=[8,14,34,40,47,53,60,66,73,79,86,92,99,105,112,118,125,131,138,144];
const drive='https://www.googleapis.com/drive/v3/files';
export async function ter(req,env,user,reply){
 if(user?.email!=='mulyadi@yayasangambut.org'||user.email!==env.ADMIN_EMAIL||user.scope!=='webgis-staff'||user.role!=='admin')return reply({error:'Akses ditolak'},403);
 let stage='Koneksi Drive';
 try{
 const {access}=await driveAccess(env);
 async function api(url,options={},plain=false){
 const res=await fetch(url,{...options,headers:{Authorization:'Bearer '+access,...options.headers}});
 if(!res.ok){
 const reason=(await res.json().catch(()=>({}))).error?.details?.[0]?.reason;
 if(['SERVICE_DISABLED','ACCESS_TOKEN_SCOPE_INSUFFICIENT'].includes(reason))stage+=' ('+reason+')';
 throw Error();
 }
 return plain?res.text():res.json();
 }
 async function list(q){
 const data=await api(drive+'?'+new URLSearchParams({q:"trashed=false and 'me' in owners and "+q,fields:'nextPageToken,files(id,name,mimeType,shared,webViewLink)',pageSize:1000}));
 if(data.nextPageToken)throw Error();
 return data.files;
 }
 function single(files){if(files.length!==1||files[0].shared!==false)throw Error();return files[0].id}
 stage='Folder kerja pribadi';
 const root=single(await list("mimeType='application/vnd.google-apps.folder' and name='"+rootName+"'"));
 const files=await list("'"+root+"' in parents");
 const sheet=single(files.filter(f=>f.name.startsWith('05 — Matriks Evaluasi')&&f.mimeType.endsWith('.spreadsheet')));
 const doc=single(files.filter(f=>f.name.startsWith('06 — IMPLI TER 2027')&&f.mimeType.endsWith('.document')));
 const base='https://sheets.googleapis.com/v4/spreadsheets/'+sheet+'/values';
 let fallback='';
 async function read(rs){
 stage='Pembacaan Google Sheets';
 const params=new URLSearchParams({valueRenderOption:'UNFORMATTED_VALUE'});
 for(const r of rs)params.append('ranges',"'"+r.replace('!',"'!"));
 try{return (await api(base+':batchGet?'+params)).valueRanges.map(x=>x.values||[])}
 catch{
 fallback=stage;
 stage='Ekspor matriks Drive';
 const res=await fetch(drive+'/'+sheet+'/export?mimeType=application%2Fvnd.openxmlformats-officedocument.spreadsheetml.sheet',{headers:{Authorization:'Bearer '+access}});
 if(!res.ok)throw Error();
 return fromDrive(await res.arrayBuffer(),rs);
 }
 }
 const pendingKey='ter-2027/'+sheet+'/';
 const db=(sql,...args)=>env.DB.prepare(sql).bind(...args);
 await env.DB.prepare('CREATE TABLE IF NOT EXISTS ter_checklist_pending (key TEXT PRIMARY KEY, payload TEXT NOT NULL)').run();
 async function pending(row){
 const obj=await db('SELECT payload FROM ter_checklist_pending WHERE key=?',pendingKey+row).first();
 return obj?{...JSON.parse(obj.payload),etag:obj.payload}:null;
 }
 function overlay(block,draft,kick){
 if(draft.title!==block[0][1])return;
 draft.values.forEach((v,i)=>{if(!kick&&!i)block[0][0]=v;else block[i+(kick?1:0)][1]=v});
 }
 if(req.method==='GET'){
 const data=await read(ranges);
 stage='Catatan tertunda';
 const queued=[];
 const objects=await db('SELECT key FROM ter_checklist_pending WHERE instr(key,?)=1',pendingKey).all();
 for(const obj of objects.results){
 const row=Number(obj.key.slice(pendingKey.length));
 if(!tasks.includes(row)&&![21,23,25,27,29,31].includes(row))continue;
 const draft=await pending(row);
 if(draft){overlay(data[0].slice(row-1),draft,!tasks.includes(row));queued.push(row)}
 }
 stage='Aide Memoire';
 const memo=await api(drive+'/'+doc+'/export?mimeType=text%2Fplain',{},true);
 return reply({fallback,queued,root,sheet,doc,files,memo,tasks,tables:Object.fromEntries(ranges.map((r,i)=>[r.split('!')[0],data[i]])),expires:user.expiresAt});
 }
 if(req.method!=='POST')return reply({},405);
 const row=Number(new URL(req.url).searchParams.get('row'));
 const kickoff=[21,23,25,27,29,31].includes(row);
 if(!kickoff&&!tasks.includes(row))return reply({},400);
 const range='Checklist Mulyadi!A'+row+':B'+(row+(kickoff?1:5));
 const [block]=await read([range]);
 if(!block[0]?.[1]||(!kickoff&&typeof block[0][0]!=='boolean'))throw Error();
 if(req.headers.get('Content-Type')==='image/jpeg'&&!kickoff){
 stage='Unggah foto';
 const bytes=await req.arrayBuffer();
 const head=new Uint8Array(bytes);
 if(bytes.byteLength>5000000||head[0]!==255||head[1]!==216)return reply({},400);
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
 const name='TER-'+hash+'.jpg';
 const existing=await list("'"+root+"' in parents and name='"+name+"'");
 if(existing.length)return reply({id:single(existing)});
 const boundary='ter'+crypto.randomUUID();
 const body=new Blob(['--'+boundary+'\r\nContent-Type: application/json\r\n\r\n',JSON.stringify({name,parents:[root]}),'\r\n--'+boundary+'\r\nContent-Type: image/jpeg\r\n\r\n',bytes,'\r\n--'+boundary+'--\r\n']);
 const {id}=await api('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart',{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body});
 return reply({id});
 }
 const {before,values,title}=await req.json();
 const current=block.slice(1).map(r=>r[1]??'');
 if(!kickoff)current.unshift(block[0][0]);
 if(!Array.isArray(values)||values.length!==(kickoff?1:6)||values.some((v,i)=>!kickoff&&!i?typeof v!=='boolean':typeof v!=='string'||v.length>30000))return reply({},400);
 const prior=await pending(row);
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 if(title!==block[0][1]||(prior&&prior.title!==title)||!same(prior?.values??current,before)||(prior&&!same(current,prior.original)&&!same(current,prior.values)))return reply({error:'Data berubah di Drive. Salin catatan dan muat ulang.'},409);
 const data=[{range:"'Checklist Mulyadi'!B"+(row+1),values:values.slice(kickoff?0:1).map(v=>[v])}];
 if(!kickoff)data.push({range:"'Checklist Mulyadi'!A"+row,values:[[values[0]]]});
 stage='Penyimpanan Google Sheets';
 if(fallback){
 const payload=JSON.stringify({original:prior?.original??current,values,title});
 const saved=await (prior?db('UPDATE ter_checklist_pending SET payload=? WHERE key=? AND payload=?',payload,pendingKey+row,prior.etag):db('INSERT OR IGNORE INTO ter_checklist_pending VALUES(?,?)',pendingKey+row,payload)).run();
 return saved.meta.changes?reply({ok:true,pending:true}):reply({error:'Muat ulang, catatan berubah.'},409);
 }
 await api(base+':batchUpdate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({valueInputOption:'RAW',data})});
 if(prior)await db('DELETE FROM ter_checklist_pending WHERE key=? AND payload=?',pendingKey+row,prior.etag).run();
 return reply({ok:true});
 }catch{return reply({error:stage+' gagal. Periksa izin dan koneksi.'},502)}
}
