import {driveAccess,google,validFolder} from './agenda-drive.mjs';

const prefix='bank_verify_v1:';
const sen=x=>Math.round(x*100);
const suffix=a=>a==='PKU'?'9894':'8440';
const clean=x=>String(x||'').trim().toUpperCase();
const safeId=/^[\w-]{12,150}$/;
// Numeric identifiers in descriptions are search aids only, never proof.
export function clue(description){
 const s=clean(description).replace(/[^A-Z0-9]+/g,' ');
 const cheque=s.match(/\b(?:CK|CEK) +(\d{6,8})\b/);
 if(cheque)return {number:cheque[1],kind:'cek'};
 const receipt=s.match(/\bDONASI +(ANGGOTA|TIM) +(\d{2,6}[A-Z]?)\b/);
 if(receipt)return {number:receipt[2],kind:receipt[1]};
 return null;
}
function mentions(t,s){
 const key=t.clue;
 if(!key)return false;
 const words=s.replace(/[^A-Z0-9]+/g,' ').split(' ');
 if(key.kind==='cek')return words.includes(key.number)||words.includes('00'+key.number);
 return words.some((w,i)=>w==='DONASI'&&words[i+1]===key.kind&&words[i+2]===key.number);
}
export function ticket(account,id,r){
 return {account,id,clue:clue(r.description),date:r.date,time:r.time,reference:clean(r.reference),incoming:sen(r.credit),outgoing:sen(r.debit),balance:sen(r.balance),next:0,attempt:0};
}
// The caller appends this operation to the import transaction. No journal writes.
export function queueEvidence(env,items,register,snapshot){
 return env.DB.prepare(`INSERT OR IGNORE INTO finance_settings(setting_key,setting_value)
 SELECT ?||json_extract(value,'$.account')||':'||json_extract(value,'$.id'),value
 FROM json_each(?) WHERE EXISTS(SELECT 1 FROM finance_settings WHERE setting_key=? AND setting_value=?)`)
 .bind(prefix,JSON.stringify(items),register,snapshot);
}
function same(r,t){
 return ['account','id','date','time','incoming','outgoing','balance'].every(k=>r[k]===t[k])&&clean(r.reference)===t.reference;
}
function markers(t){
 const [y,m,d]=t.date.split('-');
 const mon='Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[Number(m)-1];
 const dates=[t.date,d+'/'+m+'/'+y,d+' '+mon+' '+y,Number(d)+' '+mon+' '+y];
 const fmt=(x,locale)=>(x/100).toLocaleString(locale,{minimumFractionDigits:2,maximumFractionDigits:2});
 const amount=t.incoming||t.outgoing;
 const amounts=[fmt(amount,'en-US'),fmt(amount,'id-ID'),(amount/100).toFixed(2)];
 const ref=/^[A-Z0-9][A-Z0-9/-]{5,99}$/.test(t.reference)&&!/^0+$/.test(t.reference)?t.reference:'';
 return {dates,amounts,ref,mon,y};
}
function token(text,key){
 const start=text.indexOf(key);
 return start>=0&&!/[A-Z0-9]/.test(text[start-1]||'')&&!/[A-Z0-9]/.test(text[start+key.length]||'');
}
function number(s,decimal){
 const x=s.trim();
 if(!(decimal==='.'?/^(?:\d+|\d{1,3}(?:,\d{3})+)\.\d{2}$/:/^(?:\d+|\d{1,3}(?:\.\d{3})+),\d{2}$/).test(x))return NaN;
 return Number(x.replace(/[.,]/g,''));
}
// Require one six-column statement line and one identifiable account in the source.
export function statementMatch(t,body){
 const accounts=[...new Set(Array.from(body.matchAll(/(?:account no\.?|no\.? rekening|rekening|mandiri|account)\s*[:#-]?\s*([0-9*•-]{4,22})(?!\d)/gi),m=>m[1].replace(/-/g,'')))];
 if(accounts.length!==1||!accounts[0].endsWith(suffix(t.account)))return false;
 const {dates,ref}=markers(t);
 const lines=body.split(/\r?\n/).filter(line=>{
  const f=line.trim().replace(/^\||\|$/g,'').split(/[|\t;]/).map(v=>v.trim());
  if(f.length!==6||!dates.some(d=>clean(f[0].replace(/,?\s+/g,' '))===clean(d+' '+t.time)))return false;
  if(ref&&clean(f[2])!==ref)return false;
  return ['.',','].some(sign=>number(f[3],sign)===t.outgoing&&number(f[4],sign)===t.incoming&&number(f[5],sign)===t.balance);
 });
 return lines.length===1;
}
export function decide(t,docs,errors=[]){
 const {dates,amounts,ref}=markers(t);
 const found=new Map();
 for(const doc of docs){
  const s=clean(doc.text);
  const exact=doc.source==='Drive'&&statementMatch(t,doc.text);
  if(!exact&&!doc.indexed&&!mentions(t,s)&&!(ref&&token(s,ref))&&!(dates.some(d=>s.includes(clean(d)))&&amounts.some(a=>token(s,a))))continue;
  if(!found.has(doc.url)||exact)found.set(doc.url,{url:doc.url,exact,source:doc.source});
 }
 const hits=[...found.values()],verified=hits.length===1&&hits[0].exact&&!errors.length;
 return {verified,status:verified?'Baris rekening koran cocok':hits.length>1?'Beberapa bukti · periksa':hits.length?'Periksa dokumen':errors.length?'Pencarian belum lengkap':'Bukti belum ditemukan',hits:hits.slice(0,5),errors};
}
async function mailbox(env,t){
 const {ref,amounts,dates}=markers(t);
 const terms=[ref,t.clue?.number,...amounts,...dates].filter(Boolean);
 const cols="upper(coalesce(title,'')||' '||coalesce(notes,'')||' '||coalesce(attachments_json,''))";
 const rows=await env.DB.prepare('SELECT message_id,title,notes,attachments_json FROM finance_email_candidates WHERE '+terms.map(()=>`instr(${cols},?)>0`).join(' OR ')+' ORDER BY message_id DESC LIMIT 41').bind(...terms.map(clean)).all();
 return rows.results.filter(r=>/^[0-9a-f]{12,32}$/i.test(r.message_id)).map(r=>({
  source:'Email',url:'https://mail.google.com/mail/u/0/#all/'+r.message_id,text:[r.title,r.notes,r.attachments_json].join('\n')
 }));
}
async function drive(env,t){
 const folder=env.FINANCE_DRIVE_FOLDER_ID;
 if(!safeId.test(folder||''))throw Error('folder');
 const {access,root}=await driveAccess(env);
 await validFolder(access,folder,root);
 const {dates,ref,amounts,mon,y}=markers(t);
 const term=s=>"fullText contains '"+s+"'";
 const evidence=[ref&&term(ref),t.clue&&term(t.clue.number),'(('+dates.map(term).join(' or ')+') and ('+amounts.map(term).join(' or ')+'))'].filter(Boolean);
 const q="trashed=false and '"+folder+"' in parents and ("+evidence.join(' or ')+" or name contains '"+t.date.slice(0,7)+"' or name contains '"+mon+' '+y+"' or name contains 'Acc_Statement' or name contains 'Rekening Koran')";
 const list=await google(access,'/drive/v3/files?'+new URLSearchParams({q,fields:'nextPageToken,incompleteSearch,files(id,name,mimeType,size)',orderBy:'modifiedTime desc',supportsAllDrives:'true',includeItemsFromAllDrives:'true',pageSize:'30'}));
 const docs=[];let reads=0,partial=!!(list.nextPageToken||list.incompleteSearch);
 for(const f of list.files||[]){
  if(!safeId.test(f.id)||f.mimeType==='application/vnd.google-apps.folder'||f.mimeType==='application/vnd.google-apps.shortcut')continue;
  const statement=/Acc_Statement|Rekening Koran/i.test(f.name);
  const month=f.name.match(/20\d\d-\d\d-01/);
  if(statement&&month&&month[0].slice(0,7)>t.date.slice(0,7))continue;
  let body='';
  const native=f.mimeType==='application/vnd.google-apps.spreadsheet'||f.mimeType==='application/vnd.google-apps.document';
  if(native||(/^text\/(plain|csv|tab-separated-values)$/.test(f.mimeType)&&Number(f.size)<=1000000)){
   if(++reads>6){partial=true;continue}
   const path=native?'/export?mimeType='+(f.mimeType.endsWith('spreadsheet')?'text%2Ftab-separated-values':'text%2Fplain'):'?alt=media&supportsAllDrives=true';
   const res=await fetch('https://www.googleapis.com/drive/v3/files/'+f.id+path,{headers:{Authorization:'Bearer '+access},redirect:'error'});
   if(!res.ok||Number(res.headers.get('content-length'))>1000000){partial=true;continue}
   body=await res.text();
   if(body.length>1000000){partial=true;continue}
  }
  const period=f.name.match(/(20\d\d-\d\d-\d\d)_(20\d\d-\d\d-\d\d)/);
  if(period&&(t.date<period[1]||t.date>period[2]))continue;
  const indexed=!body&&(!statement||!!period||f.name.includes(t.date.slice(0,7)));
  docs.push({source:'Drive',url:'https://drive.google.com/open?id='+f.id,text:f.name+'\n'+body,indexed});
 }
 return {docs,partial};
}
export async function inspectSources(env,t){
 const [mail,files]=await Promise.allSettled([mailbox(env,t),drive(env,t)]);
 const errors=[];
 if(mail.status==='rejected'||mail.value.length>=41)errors.push('Email');
 if(files.status==='rejected'||files.value.partial)errors.push('Drive');
 return {...decide(t,[...(mail.value||[]),...(files.value?.docs||[])],errors),checked:Date.now()};
}
export async function scanEvidence(env,now=Date.now()){
 const jobs=await env.DB.prepare("SELECT setting_key,setting_value FROM finance_settings WHERE setting_key GLOB 'bank_verify_v1:*' AND json_extract(setting_value,'$.next')<=? ORDER BY json_extract(setting_value,'$.next'),setting_key LIMIT 2").bind(now).all();
 for(const job of jobs.results){
  const t=JSON.parse(job.setting_value);
  const result=await inspectSources(env,t);
  const attempt=t.attempt+1;
  const next=now+(result.verified?7*86400000:Math.min(86400000,300000*2**Math.min(attempt,9)));
  await env.DB.prepare('UPDATE finance_settings SET setting_value=? WHERE setting_key=? AND setting_value=?')
   .bind(JSON.stringify({...t,result,checked:now,next,attempt}),job.setting_key,job.setting_value).run();
 }
}
export async function attachReviews(env,report,owner){
 const saved=await env.DB.prepare("SELECT setting_value FROM finance_settings WHERE setting_key GLOB 'bank_verify_v1:*'").all();
 const byId=new Map(saved.results.map(x=>{const t=JSON.parse(x.setting_value);return [t.account+':'+t.id,t]}));
 for(const r of report.rows){
  const t=byId.get(r.account+':'+r.id);
  if(!t)continue;
  if(!same(r,t)){r.review={status:'Mutasi berubah · periksa ulang'};continue}
  const result=t.result||{status:'Menunggu pemeriksaan otomatis'};
  const ok=r.status==='Cocok dengan jurnal'&&report.checks[r.account]===0;
  r.review={status:result.verified&&!ok?'Bukti cocok · periksa jurnal dan saldo':result.status,checked:t.checked,errors:result.errors,
   confirmed:!!(result.verified&&ok),hits:owner?result.hits:undefined};
 }
 return report;
}

export async function verifiedFiles(env,history,local=[]){
 const saved=await env.DB.prepare("SELECT setting_value FROM finance_settings WHERE setting_key GLOB 'bank_verify_v1:*' AND json_extract(setting_value,'$.result.verified')=1").all();
 const out=new Map();
 for(const x of saved.results){
  const t=JSON.parse(x.setting_value),file=t.result.hits[0]?.url;
  if(!/^https:\/\/drive\.google\.com\/open\?id=[\w-]{12,150}$/.test(file||''))continue;
  let r;
  if(t.account==='BTR'&&history){
   const [year,index]=t.id.split(':');
   if(year!==String(history.coverage.at(-1).year))continue;
   const b=history.closing.entries[Number(index)];
   const part=history.rows.find(a=>a.id===t.id||a.id.startsWith(t.id+':'));
   if(b&&part)r={...b,date:part.date,time:b.date.match(/\d\d:\d\d:\d\d/)?.[0]};
  }else if(t.account==='PKU'){
   r=local.find(v=>'PKU:'+v.key===t.id&&v.source);
  }
  if(r&&same(ticket(t.account,t.id,r),t))out.set(t.id,file);
 }
 return out;
}
