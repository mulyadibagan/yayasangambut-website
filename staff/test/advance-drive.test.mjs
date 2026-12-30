import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {createHash} from 'node:crypto';
const hook=registerHooks({resolve(s,c,next){if(s==='sanitize-html')return {url:'data:text/javascript,export default ()=>""',shortCircuit:true};return next(s,c);}});
const {archiveAdvanceFile,verifyAdvanceArchive,savePrintWorkbook}=await import('../src/advance-drive.mjs');
hook.deregister();
test('Drive verifies originals and retries the reserved ID without uploading a duplicate',async()=>{
 const db=new DatabaseSync(':memory:');db.exec("CREATE TABLE yg_advance_requests(id TEXT PRIMARY KEY);CREATE TABLE yg_advance_files(id TEXT PRIMARY KEY);INSERT INTO yg_advance_requests VALUES('report');INSERT INTO yg_advance_files VALUES('proof');");db.exec(readFileSync(new URL('../migrations/0048_advance_drive.sql',import.meta.url),'utf8'));
 const bytes=new TextEncoder().encode('original workbook bytes'),root='finance-folder',file={id:'proof',request_id:'report',filename:'PJUM.xlsx',purpose:'pjum',storage_key:'source',mime:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',size:bytes.length};
 const env={FINANCE_DRIVE_FOLDER_ID:root,DB:{prepare(sql){let a=[];return {bind(...v){a=v;return this;},async first(){return db.prepare(sql).get(...a)||null;},async run(){return {meta:{changes:db.prepare(sql).run(...a).changes}};}};}},MEDIA:{async get(){return {async arrayBuffer(){return bytes.buffer;}};}}};
 let uploads=0,meta=null;
 let archiveError;const deps={onError:error=>{archiveError=error;},driveAccess:async()=>({access:'test',root:'existing-root'}),validFolder:async(a,r,parent)=>{assert.equal(r,root);assert.equal(parent,'existing-root');},google:async(access,path,options)=>{if(path.includes('generateIds'))return {ids:['fixed-drive-id']};uploads++;assert.equal(options.method,'POST');meta={mimeType:file.mime,size:String(file.size),md5Checksum:createHash('md5').update(bytes).digest('hex'),parents:[root],appProperties:{ygAdvanceFile:file.id,ygAdvanceRequest:file.request_id},webViewLink:'https://drive.google.com/file/d/fixed-drive-id/view'};return {id:'fixed-drive-id'};},fetch:async()=>meta?{ok:true,status:200,json:async()=>meta}:{ok:false,status:404}};
 assert.equal((await archiveAdvanceFile(env,file,deps)).status,'archived',archiveError?.stack);assert.equal(uploads,1);
 assert.equal((await archiveAdvanceFile(env,file,deps)).status,'archived');assert.equal(uploads,1);
 assert.equal(db.prepare('SELECT drive_id FROM yg_advance_drive').get().drive_id,'fixed-drive-id');
 assert.throws(()=>verifyAdvanceArchive({...meta,md5Checksum:'wrong'},file,{},meta.md5Checksum,root));
 meta={...meta,size:'0'};assert.equal((await archiveAdvanceFile(env,file,deps)).status,'error');assert.equal(uploads,1);
});
test('unconfigured Drive never triggers network or database operations',async()=>{assert.deepEqual(await archiveAdvanceFile({},{}),{enabled:false});});
test('Google print snapshots are reused by version without changing the UM',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE users(id TEXT PRIMARY KEY)');
 db.exec(readFileSync(new URL('../migrations/0044_advance_requests.sql',import.meta.url),'utf8'));
 db.exec("INSERT INTO users VALUES('u'); INSERT INTO yg_advance_requests(id,creator,creator_email,creator_name,payload,total,last_event,created_at,updated_at) VALUES('report','u','u','U','{}',1,'e','2026-12-08','2026-12-08')");
 const objects=new Map();
 const env={
  DB:{prepare(sql){return {bind(...values){return {async first(){return db.prepare(sql).get(...values);},async run(){return db.prepare(sql).run(...values);}};}};}},
  MEDIA:{async put(key,bytes){if(!objects.has(key))objects.set(key,bytes);},async head(key){return {size:objects.get(key).length};}}
 };
 const row={id:'report',version:1},user={email:'u'},source={bytes:new Uint8Array([1,2]),filename:'UM.xlsx'};
 const [first,retry]=await Promise.all([savePrintWorkbook(env,row,user,source,'xlsx'),savePrintWorkbook(env,row,user,source,'xlsx')]);
 assert.equal(first.id,retry.id);
 assert.notEqual((await savePrintWorkbook(env,{...row,version:2},user,source,'xlsx')).id,first.id);
 assert.equal(db.prepare('SELECT version FROM yg_advance_requests').get().version,1);
 assert.equal(objects.size,2);
});
test('Official UM keeps the exact download name and updates one reserved ID on resubmission',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE yg_advance_requests(id TEXT PRIMARY KEY);CREATE TABLE yg_advance_files(id TEXT PRIMARY KEY,storage_key TEXT,size INTEGER,filename TEXT);INSERT INTO yg_advance_requests VALUES('r');INSERT INTO yg_advance_files VALUES('f','advance-print/r/submitted-2.xlsx',3,'UM_01_YG_12_2026.xlsx');");
 db.exec(readFileSync(new URL('../migrations/0048_advance_drive.sql',import.meta.url),'utf8'));
 const file={...db.prepare('SELECT * FROM yg_advance_files').get(),request_id:'r',purpose:'um',mime:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'};
 const env={FINANCE_DRIVE_FOLDER_ID:'root',DB:{prepare(sql){return {bind(...a){return {first:()=>db.prepare(sql).get(...a),run:()=>db.prepare(sql).run(...a)};}};}},MEDIA:{get:key=>new Response(key.endsWith('2.xlsx')?'one':'two')}};
 let meta,requests=[];
 const deps={driveAccess:async()=>({access:'test'}),validFolder:async()=>{},fetch:async()=>meta?Response.json(meta,{headers:{etag:'rev'}}):new Response(null,{status:404}),google:async(_,path,options)=>{
  if(path.includes('generateIds'))return {ids:['fixed-drive-id']};
  const data=JSON.parse((await options.body.text()).split('\r\n')[3]);
  assert.equal(data.name,file.filename);
  if(meta){assert.match(path,/files\/fixed-drive-id\?/);assert.equal(options.headers['If-Match'],'rev');}
  requests.push(options.method);
  meta={...meta,...data,webViewLink:'https://drive.google.com/file/d/fixed-drive-id/view',size:3,md5Checksum:createHash('md5').update(meta?'two':'one').digest('hex')};
 }};
 assert.equal((await archiveAdvanceFile(env,file,deps)).status,'archived');
 const next={...file,storage_key:'advance-print/r/submitted-5.xlsx'};
 assert.equal((await archiveAdvanceFile(env,next,{...deps,previous:file})).status,'archived');
 assert.equal((await archiveAdvanceFile(env,next,deps)).status,'archived');
 meta.md5Checksum='edited';
 assert.equal((await archiveAdvanceFile(env,next,{...deps,previous:next})).status,'error');
 assert.deepEqual(requests,['POST','PATCH']);
});
