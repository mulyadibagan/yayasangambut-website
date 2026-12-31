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
 if(!res.ok)throw Error();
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
 async function read(rs){
 stage='Pembacaan Google Sheets';
 const params=new URLSearchParams({valueRenderOption:'UNFORMATTED_VALUE'});
 for(const r of rs)params.append('ranges',"'"+r.replace('!',"'!"));
 return (await api(base+':batchGet?'+params)).valueRanges.map(x=>x.values||[]);
 }
 if(req.method==='GET'){
 const data=await read(ranges);
 stage='Aide Memoire';
 const memo=await api(drive+'/'+doc+'/export?mimeType=text%2Fplain',{},true);
 return reply({root,sheet,doc,files,memo,tasks,tables:Object.fromEntries(ranges.map((r,i)=>[r.split('!')[0],data[i]])),expires:user.expiresAt});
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
 if(title!==block[0][1]||JSON.stringify(current)!==JSON.stringify(before))return reply({error:'Data berubah di Drive. Salin catatan dan muat ulang.'},409);
 const data=[{range:"'Checklist Mulyadi'!B"+(row+1),values:values.slice(kickoff?0:1).map(v=>[v])}];
 if(!kickoff)data.push({range:"'Checklist Mulyadi'!A"+row,values:[[values[0]]]});
 stage='Penyimpanan Google Sheets';
 await api(base+':batchUpdate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({valueInputOption:'RAW',data})});
 return reply({ok:true});
 }catch{return reply({error:stage+' gagal. Periksa izin dan koneksi.'},502)}
}
