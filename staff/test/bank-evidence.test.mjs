import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {ticket,queueEvidence,statementMatch,decide,attachReviews,verifiedFiles} from '../src/bank-evidence.mjs';
const row={date:'2026-12-25',time:'15:10:00',reference:'BANK007',credit:123.5,debit:0,balance:5123.5,key:'one',source:'JV-X'};
const b=ticket('BTR','2026:161',row),p=ticket('PKU','PKU:one',row);
const text='Account No. ••••8440\n25 Dec 2026 15:10:00|Donation|BANK007|0.00|123.50|5,123.50';
const doc={source:'Drive',url:'https://drive.google.com/open?id=abcdefghijklmnop',text};
test('strict statement checks account, direction, timestamp, reference and running balance',()=>{
 assert.ok(statementMatch(b,text));
 assert.ok(!statementMatch(p,text));
 assert.ok(statementMatch(p,text.replace('8440','9894')));
 for(const bad of [text.replace('123.50|5','123.00|5'),text.replace('15:10','15:11'),text.replace('5,123','5,124'),text.replace('007','008'),text.replace('0.00|123.50','123.50|0.00'),text+'\n'+text])
  assert.equal(statementMatch(b,bad),false);
});
test('a duplicate link is counted once, distinct candidates and failed searches require review',()=>{
 assert.equal(decide(b,[doc,doc]).verified,true);
 assert.equal(decide(b,[doc,{...doc,url:'other'}]).verified,false);
 assert.equal(decide(b,[doc],['Email']).verified,false);
 assert.equal(decide(b,[{...doc,source:'Email'}]).verified,false);
 assert.equal(decide(b,[{...doc,text:'123.50'}]).hits.length,0);
});
test('queue is atomic, replay safe, isolated across banks and cannot change posting data',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE finance_settings(setting_key TEXT PRIMARY KEY,setting_value TEXT); INSERT INTO finance_settings VALUES('register','current')");
 const env={DB:{prepare(sql){const stm=db.prepare(sql);return {bind(...args){return {run:()=>stm.run(...args)}},all:()=>({results:stm.all()})}}}};
 assert.equal(queueEvidence(env,[b,p],'register','old').run().changes,0);
 assert.equal(queueEvidence(env,[b,p],'register','current').run().changes,2);
 assert.equal(queueEvidence(env,[b,p],'register','current').run().changes,0);
 db.prepare("UPDATE finance_settings SET setting_value=? WHERE setting_key LIKE 'bank_verify_v1:PKU:%'").run(JSON.stringify({...p,result:decide(p,[{...doc,text:text.replace('8440','9894')}])}));
 const report={rows:[{...p,status:'Cocok dengan jurnal'}],checks:{PKU:0}};
 await attachReviews(env,report,true);
 assert.equal(report.rows[0].review.confirmed,true);
 report.checks.PKU=1;await attachReviews(env,report,false);
 assert.equal(report.rows[0].review.confirmed,false);
 assert.equal(report.rows[0].review.hits,undefined);
 assert.equal((await verifiedFiles(env,null,[row])).size,1);
 assert.equal((await verifiedFiles(env,null,[{...row,balance:0}])).size,0);
 assert.equal(db.prepare("SELECT setting_value FROM finance_settings WHERE setting_key='register'").get().setting_value,'current');
 db.close();
});

test('references in attachment names suggest candidates only and reject other receipt numbers',()=>{
 const task=ticket('BTR','2026:2',{...row,reference:'-',description:'Donasi Anggota 122 SPMCLS'});
 const mail={source:'Email',text:'Receipt Donasi Anggota 122 SPM CLS.jpg',url:'mail'};
 assert.equal(decide(task,[mail]).hits.length,1);
 assert.equal(decide(task,[mail]).verified,false);
 assert.equal(decide(task,[{...mail,text:'Receipt Donasi Anggota 1220 SPM CLS.jpg'}]).hits.length,0);
 const check=ticket('PKU','PKU:one',{...row,description:'CK 699039-UM GEC'});
 assert.equal(decide(check,[{...mail,text:'Pencairan 00699039.pdf'}]).hits.length,1);
});

import {descendants,relevantFiles,gmailSearch} from '../src/bank-evidence.mjs';
test('nested folders, pagination, cycles and shortcuts stay inside archive',async()=>{
 const root='root123456789',child='child123456789',folder='application/vnd.google-apps.folder';
 const pages=[{files:[{id:child,name:'folder',mimeType:folder}],nextPageToken:'next'},{files:[{id:'shortcut123456',mimeType:'application/vnd.google-apps.shortcut'}]},{files:[{id:root,mimeType:folder},{id:'file123456789',name:'receipt'}]}];
 const result=await descendants(root,'false',async(q,page)=>{
  if(pages.length===2)assert.equal(page,'next');
  if(pages.length===1)assert.ok(q.includes(child));
  return pages.shift();
 });
 assert.deepEqual(result.files.map(x=>x.id),['file123456789']);
 assert.equal(result.partial,false);
 assert.equal((await descendants(root,'false',async()=>({nextPageToken:'more'}))).partial,true);
});
test('indexed unrelated image is rejected, latest donation version is review only',()=>{
 const task={...p,source:'JV-DON-abcd1234-1234'};
 const files=['proof-abcd1234-photo.webp','receipt-public-v2-abcd1234-doc_v1.pdf','receipt-public-v2-abcd1234-doc_v2.pdf','settlement-other.jpg'].map((name,i)=>({id:String(i),name}));
 const hits=decide(task,relevantFiles(task,files).map(f=>({...f,source:'Drive',text:f.name,url:f.id,indexed:true})));
 assert.deepEqual(hits.hits.map(h=>h.url),['0','2']);
 assert.equal(hits.verified,false);
 assert.ok(decodeURIComponent(gmailSearch(ticket('BTR','2026:1',{...row,description:'Donasi Anggota 122'}))).includes('Donasi ANGGOTA 122'));
});

import {inspectSources} from '../src/bank-evidence.mjs';
test('historical email and bank archive resolve to one hit, no writes or confirmation on missing Drive',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE finance_settings(setting_key TEXT PRIMARY KEY,setting_value TEXT); CREATE TABLE finance_email_candidates(message_id,subject,title,notes,attachments_json); INSERT INTO finance_settings VALUES('other','not json')");
 const url='https://mail.google.com/mail/u/0/#all/abcdef1234567890';
 const put=db.prepare('INSERT INTO finance_settings VALUES(?,?)');
 put.run('journal_bank_note:a',JSON.stringify({bankId:b.id,text:url}));
 put.run('finance_bank_history_v1',JSON.stringify({rows:[{id:b.id+':1',evidence:[{url}]}]}));
 db.prepare('INSERT INTO finance_email_candidates VALUES(?,?,?,?,?)').run('abcdef1234567890','Re: Laporan',null,null,'Receipt Donasi Anggota 122 SPM CLS.jpg');
 const env={DB:{prepare(sql){assert.match(sql,/^SELECT /);return {bind(...args){return {all:()=>({results:db.prepare(sql).all(...args)})}}}}}};
 for(let i=0;i<2;i++){
  const result=await inspectSources(env,ticket('BTR',b.id,{...row,description:'Donasi Anggota 122'}));
  assert.deepEqual(result.errors,['Drive']);
  assert.deepEqual(result.hits.map(x=>x.url),[url]);
  assert.equal(result.verified,false);
 }
 db.close();
});

import {checkTransfer} from '../src/bank-evidence.mjs';
test('incoming receipt needs a matching account, reference, amount, recipient, status and timestamp',()=>{
 const task=ticket('PKU','PKU:a',{...row,reference:'1234567890123456789',credit:125});
 const v={reference:task.reference,status:'Transfer Berhasil',recipient:'Yayasan Gambut',account:'0000000009894',date:task.date,time:task.time,rupiah:125};
 assert.equal(checkTransfer(task,v),'Isi struk cocok');
 assert.match(checkTransfer(task,{...v,time:'15:08:00'}),/120 detik/);
 assert.doesNotMatch(checkTransfer(task,{...v,time:'15:07:59'}),/^Isi struk cocok/);
 for(const mismatch of [{account:'0000000008440'},{reference:'1234567890123456780'},{reference:1234567890123456789},{rupiah:126},{recipient:'Pihak lain'},{date:'2025-12-25'},{status:'Diproses'},{time:'15:07:59'}])
  assert.notEqual(checkTransfer(task,{...v,...mismatch}),'Isi struk cocok');
 assert.notEqual(checkTransfer({...task,incoming:0,outgoing:12500},v),'Isi struk cocok');
 const member=ticket('BTR','2026:1',{...row,credit:125,reference:'MCLS',description:'Donasi Anggota 122 SPMCLS',time:'14:10:02'});
 assert.match(checkTransfer(member,{...v,account:'0000000008440',description:member.clue?'Donasi Anggota 122 SPMCLS':'',time:'14:08:19'}),/selisih 103 detik/);
});

import {directMail} from '../src/bank-evidence.mjs';
test('read-only Gmail lookup retrieves the selected attachment and checks content independently of its name',async()=>{
 const task=ticket('BTR','2026:1',{...row,reference:'MCLS',credit:125,description:'Donasi Anggota 122 SPMCLS',time:'14:10:02'});
 const env={GOOGLE_CLIENT_ID:'test',AI:{run:async()=>({response:JSON.stringify({status:'Transfer Berhasil',recipient:'YAYASAN GAMBUT',account:'0000000008440',date:task.date,time:'14:08:19',rupiah:125,reference:'1234567890123456789',description:'Donasi Anggota 122 SPMCLS'})})}};
 const id='abcdef1234567890',calls=[];
 const request=async(url,opt)=>{
  assert.equal(opt.method||'GET','GET');
  assert.equal(opt.redirect,'manual');
  const u=new URL(url);
  assert.equal(u.hostname,'gmail.googleapis.com');
  calls.push(u);
  if(calls.length===1)return Response.json({messages:[{id}]});
  if(calls.length===2||calls.length===3)return Response.json({payload:{headers:[{name:'Cc',value:'rienaprasiddha@yayasangambut.org'}],parts:[{filename:'Receipt Donasi Anggota 122 SPM CLS.jpg',mimeType:'image/jpeg',body:{size:3,attachmentId:'photo'}}]}});
  return Response.json({data:'YWJj'});
 };
 const r=await directMail(env,task,async()=>'test',request);
 assert.equal(calls.length,4);
 assert.match(calls[0].searchParams.get('q'),/DONASI ANGGOTA 122/i);
 assert.equal(calls[1].searchParams.get('format'),'metadata');
 assert.match(calls[3].pathname,/attachments\/photo$/);
 assert.equal(r.docs.length,1);
 assert.match(r.docs[0].reading,/selisih 103 detik/);
 assert.equal((await directMail(env,task,async()=>null,request)).missing,true);
 assert.equal(calls.length,4);
});

test('Gmail redirects never forward authorization and never produce a match',async()=>{
 const task=ticket('PKU','PKU:a',{...row,reference:'1234567890123456789'});
 let calls=0;
 await assert.rejects(directMail({GOOGLE_CLIENT_ID:'test'},task,async()=>'test',async(url,opts)=>{
  calls++;
  assert.equal(opts.redirect,'manual');
  return Response.redirect('https://example.org/',302);
 }),/Gmail HTTP 302/);
 assert.equal(calls,1);
});

import {companion,readTransfer} from '../src/bank-evidence.mjs';
test('current donation archive must match both original objects, amount, reference and source',async()=>{
 const ref='1234567890123456789';
 const t=ticket('PKU','PKU:a',{...row,reference:ref,credit:125,source:'JV-DON-11111111-1111-1111-1111-111111111111'});
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE yg_donations(id,payload,version);CREATE TABLE yg_donation_files(id,request_id,purpose,storage_key,size,version);CREATE TABLE yg_donation_drive(file_id,request_id,status,drive_id)");
 const id=t.source.slice(7);
 db.prepare('INSERT INTO yg_donations VALUES(?,?,2)').run(id,JSON.stringify({reference:ref,amount:125,date:t.date,businessAccount:'1080000009894'}));
 const docs=[];
 for(const [version,purpose] of [[0,'proof'],[1,'receipt-public-v2'],[2,'receipt-public-v2']]){
  const drive='mockDriveFile'+version;
  db.prepare('INSERT INTO yg_donation_files VALUES(?,?,?,?,?,?)').run(version,id,purpose,drive,3,version);
  db.prepare("INSERT INTO yg_donation_drive VALUES(?,?,'archived',?)").run(version,id,drive);
  docs.push({url:'https://drive.google.com/open?id='+drive,reading:version?null:'Isi struk cocok',bytes:Buffer.from('ab'+version)});
 }
 const env={MEDIA:{get:async key=>({size:3,arrayBuffer:async()=>Buffer.from('ab'+key.slice(-1))})},DB:{prepare(sql){return {bind(...args){return {all:()=>({results:db.prepare(sql).all(...args)})}}}}}};
 const pair=[docs[0],docs[2]];
 assert.equal(await companion(env,t,pair,'test'),true);
 assert.equal(await companion(env,t,docs.slice(0,2),'test'),false);
 assert.equal(await companion(env,{...t,incoming:12600},pair,'test'),false);
 assert.equal(await companion(env,{...t,reference:'9999999999999999999'},pair,'test'),false);
 docs[2].bytes=Buffer.from('bad');
 assert.equal(await companion(env,t,pair,'test'),false);
 db.close();
});
test('retry unreadable transfer once and preserve conflicting references',async()=>{
 let calls=0;
 const task=ticket('PKU','PKU:a',{...row,credit:125,reference:'1234567890123456789'});
 const env={AI:{run:async()=>({response:++calls===1?'':{recipient:'Yayasan Gambut',account:'0000000009894',time:row.time,date:row.date,rupiah:125,reference:'9999999999999999999',status:'Transfer Berhasil!'}})}};
 assert.equal(await readTransfer(env,task,'image/webp',Buffer.from('abc')),'Referensi berbeda');
 assert.equal(calls,2);
});

test('bank project label must agree with the full member receipt and cannot relax amount or time',()=>{
 const bank=ticket('BTR','2026:1',{...row,credit:125000,description:'SPM-CLS · Donasi Anggota 122 SPMCLS',reference:'MCLS',time:'14:10:02'});
 const proof={status:'Transfer Berhasil!',recipient:'YAYASAN GAMBUT',account:'0000000008440',date:row.date,time:'14:08:19 WIB',rupiah:'Rp 125.000',reference:'1234567890123456789',description:'Donasi Anggota 122 SPM CLS'};
 assert.match(checkTransfer(bank,proof),/^Isi struk cocok · selisih 103 detik$/);
 for(const patch of [{description:'Donasi Anggota 122 RESTO'},{description:'Donasi Anggota 123 SPMCLS'},{time:'14:08:01'},{rupiah:125001},{account:'0000000009894'}])
  assert.doesNotMatch(checkTransfer(bank,{...proof,...patch}),/^Isi struk cocok/);
 assert.doesNotMatch(checkTransfer({...bank,description:'RESTO · Donasi Anggota 122 SPMCLS'},proof),/^Isi struk cocok/);
});

import {reviewIdentity,seedReviews,scanEvidence} from '../src/bank-evidence.mjs';
test('two requested checks persist once across scheduled retries without posting to either register',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE finance_settings(setting_key TEXT PRIMARY KEY,setting_value TEXT)");
 const env={DB:{prepare(sql){const stmt=db.prepare(sql);return {all:()=>({results:stmt.all()}),bind(...args){return {first:()=>stmt.get(...args),run:()=>stmt.run(...args),all:()=>({results:stmt.all(...args)})}}}}}};
 const entries=Array.from({length:160},(_,i)=>({...row,source:undefined,date:row.date+' '+row.time,index:i,credit:100+i,balance:1000+i}));
 const bank=JSON.stringify({closing:{entries},coverage:[{year:2026}],rows:entries.map((_,i)=>({id:'2026:'+i,date:row.date}))});
 const local=JSON.stringify({rows:[row]});
 const put=db.prepare('INSERT INTO finance_settings VALUES(?,?)');
 put.run('finance_bank_history_v1',bank);put.run('pku_statement_v1',local);put.run('journal_bank_posting:existing','untouched');
 const main=ticket('BTR','2026:111',{...entries[111],date:row.date,source:undefined});
 const targets={BTR:reviewIdentity(main),PKU:reviewIdentity(p)};
 await seedReviews(env,targets);await seedReviews(env,targets);
 let calls=0;
 const inspect=async(e,current)=>{calls++;return {receiptMatch:true,status:'Cocok',hits:[{url:'archived'}]}};
 await scanEvidence(env,1000,inspect);await seedReviews(env,targets);await scanEvidence(env,2000,inspect);
 assert.equal(calls,2);
 const report={rows:[main,p].map(x=>({...x,status:'Cocok dengan jurnal'})),checks:{BTR:0,PKU:0}};
 await attachReviews(env,report,true);
 assert.ok(report.rows.every(r=>r.review.confirmed&&r.review.checked===1000));
 assert.equal(db.prepare("SELECT count(*) n FROM finance_settings WHERE setting_key GLOB 'bank_verify_v1:*'").get().n,2);
 assert.deepEqual(db.prepare("SELECT setting_value FROM finance_settings WHERE setting_key NOT GLOB 'bank_verify_v1:*' ORDER BY setting_key").all().map(r=>r.setting_value),[bank,'untouched',local]);
 const next={...row,key:'new',credit:200,source:'JV-NEXT'};
 const revised=JSON.stringify({rows:[row,next]});
 db.prepare("UPDATE finance_settings SET setting_value=? WHERE setting_key='pku_statement_v1'").run(revised);
 const job=ticket('PKU','PKU:new',{...next,source:null});
 for(const n of [1,0])assert.equal(queueEvidence(env,[job],'pku_statement_v1',revised).run().changes,n);
 await scanEvidence(env,3000,async(e,current)=>{assert.equal(current.source,'JV-NEXT');return inspect(e,current)});
 assert.equal(calls,3);
 db.close();
});

import {seedBintaro} from '../src/bank-evidence.mjs';
test('only the other 159 are queued, and runs never change either existing check or any transaction',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE finance_settings(setting_key TEXT PRIMARY KEY,setting_value TEXT)");
 const env={DB:{prepare(sql){const stmt=db.prepare(sql);return {all:()=>({results:stmt.all()}),bind(...args){return {first:()=>stmt.get(...args),run:()=>stmt.run(...args),all:()=>({results:stmt.all(...args)})}}}}}};
 const entries=Array.from({length:161},(_,index)=>({...row,index,date:row.date+' '+row.time,credit:index+1,source:undefined}));
 const bank=JSON.stringify({closing:{entries},coverage:[{year:2026}],rows:entries.map((_,i)=>({id:'2026:'+i,date:row.date}))});
 const put=db.prepare('INSERT INTO finance_settings VALUES(?,?)');
 put.run('finance_bank_history_v1',bank);
 const saved=JSON.stringify({next:999999999,checked:1,result:{receiptMatch:true}});
 for(const key of ['BTR:2026:111','PKU:PKU:one'])put.run('bank_verify_v1:'+key,saved);
 const anchor=reviewIdentity(ticket('BTR','2026:111',{...entries[111],date:row.date}));
 assert.equal(await seedBintaro(env,'other'),0);
 assert.equal(await seedBintaro(env,anchor),159);
 assert.equal(await seedBintaro(env,anchor),0);
 const seen=new Set();
 for(let i=0;i<80;i++)await scanEvidence(env,1000+i,async(e,t)=>{
  assert.ok(!seen.has(t.id));seen.add(t.id);
  return {status:'Periksa dokumen',verified:false,hits:[],errors:[]};
 });
 assert.equal(seen.size,159);
 assert.ok(!seen.has('2026:111')&&!seen.has('2026:160'));
 assert.equal(db.prepare("SELECT count(*) n FROM finance_settings WHERE setting_value=?").get(saved).n,2);
 assert.equal(db.prepare("SELECT count(*) n FROM finance_settings WHERE setting_key GLOB 'bank_verify_v1:*'").get().n,161);
 assert.equal(db.prepare("SELECT setting_value FROM finance_settings WHERE setting_key='finance_bank_history_v1'").get().setting_value,bank);
 db.close();
});
test('Gmail fallback uses date and amount, outgoing PDF stays a candidate only',async()=>{
 const task=ticket('BTR','2026:1',{...row,reference:'-',debit:250000,credit:0});
 const result=await directMail({GOOGLE_CLIENT_ID:'test'},task,async()=>'access',async url=>{
  const q=new URL(url).searchParams.get('q');
  if(q){assert.match(q,/after:.*before:.*250.000/);return Response.json({messages:[{id:'abcdef1234567890'}]})}
  return Response.json({snippet:'Rp 250.000',internalDate:String(Date.parse(task.date)),payload:{headers:[{name:'From',value:'rienaprasiddha@yayasangambut.org'}],parts:[{filename:'Bukti transfer.pdf',mimeType:'application/pdf',body:{size:3}}]}});
 });
 assert.equal(result.docs.length,1);
 assert.equal(decide(task,result.docs).verified,false);
});

import {refreshClocks,classifyArchive} from '../src/bank-evidence.mjs';
import {restoreTime,statementTime} from '../src/statement-clock.mjs';
test('statement time cannot overwrite an existing time or cross account boundaries',()=>{
 const item={...b,time:'00:00:00'};
 assert.equal(statementTime(item),null);
 assert.equal(restoreTime(item),item);
 assert.equal(restoreTime({...item,account:'PKU'}).time,'00:00:00');
 assert.equal(restoreTime({...item,time:'12:12:12'}).time,'12:12:12');
 assert.equal(classifyArchive(item,{name:'2026_PJUMARC3_Report.pdf'}),'support');
 assert.equal(classifyArchive(item,{name:'SPK_2026.pdf'}),'support');
 assert.equal(classifyArchive(item,{name:'SPK_DRAFT.pdf'}),'unavailable');
 assert.equal(classifyArchive(item,{name:'Receipt.pdf'}),'unknown');
 assert.equal(classifyArchive(item,{name:'Bukti.jpg',mimeType:'image/jpeg'}),'image');
 assert.equal(classifyArchive(item,{name:'Acc_Statement_2026.pdf'}),'statementCandidate');
});

test('Kelapa Pati cannot be used as an unrestricted ARC3 alias',()=>{
 const item=ticket('BTR','2026:1',{...row,credit:125,description:'ARC3 · Donasi Anggota 04 KP1',reference:'99101'});
 const proof={status:'Transfer Berhasil',recipient:'Yayasan Gambut',account:'0000000008440',date:item.date,time:item.time,rupiah:125,reference:'123456789012345',description:'Donasi Anggota 04 KP1'};
 for(const bank of [item,{...item,id:'2026:0'},{...item,account:'PKU'}])
  assert.doesNotMatch(checkTransfer(bank,proof),/^Isi struk cocok/);
 assert.equal(classifyArchive(item,{name:'Receipt Mangrove Planting Kelapa Pati Termin 1_Comp.pdf'}),'unknown');
});

import {evidenceCandidates} from '../src/bank-evidence.mjs';
test('incidental date hits do not compete with linked evidence; preserve every conflict',()=>{
 const other={source:'Email',text:b.date,url:'other'};
 const kept=[{...other,linked:true},{...other,reading:'Referensi berbeda'},
  {...other,role:'unknown'},...Array.from({length:6},(_,i)=>({...other,url:String(i),linked:true})),
  {...other,text:b.date+' 123,50',url:'possible'}];
 assert.deepEqual(evidenceCandidates(b,[other,...kept]),kept);
});

test('Mandiri CSV supports quoted money, rejects ambiguous, malformed and wrong short references',()=>{
 const raw='Account No. ••••8440\n"25 Dec 2026 15:10:00","Donasi, anggota","C3","0.00","123.50","5,123.50"';
 const short={...b,reference:'C3'};
 assert.ok(statementMatch(short,raw));
 for(const bad of [raw.replace('C3','C4'),raw.slice(0,-1),raw+',0',raw+'\n'+raw])assert.equal(statementMatch(short,bad),false);
 assert.ok(statementMatch(short,raw.replace('123.50','123,50').replace('0.00','0,00').replace('5,123.50','5.123,50')));
});

test('157 older incomplete checks run once alongside five matches with no write to financial records',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE finance_settings(setting_key TEXT PRIMARY KEY,setting_value TEXT)');
 const env={DB:{prepare(sql){const stmt=db.prepare(sql);return {all:()=>({results:stmt.all()}),bind(...a){return {first:()=>stmt.get(...a),run:()=>stmt.run(...a),all:()=>({results:stmt.all(...a)})}}}}}};
 const put=db.prepare('INSERT INTO finance_settings VALUES(?,?)');
 const entries=Array.from({length:160},(_,index)=>({...row,index,date:row.date+' '+row.time,credit:index+1,source:undefined}));
 const bank=JSON.stringify({closing:{entries},coverage:[{year:2026}],rows:entries.map((_,i)=>({id:'2026:'+i,date:row.date}))});
 const local=[row,{...row,key:'two'}];
 put.run('finance_bank_history_v1',bank);
 put.run('pku_statement_v1',JSON.stringify({rows:local}));
 const tickets=[...entries.map((r,i)=>ticket('BTR','2026:'+i,{...r,date:row.date})),...local.map(r=>ticket('PKU','PKU:'+r.key,r))];
 for(const [i,t] of tickets.entries())put.run('bank_verify_v1:'+t.account+':'+t.id,JSON.stringify({...t,historical:true,checked:1,next:Number.MAX_SAFE_INTEGER,result:{receiptMatch:i>=157}}));
 const seen=new Set();
 for(let i=0;i<82;i++)await scanEvidence(env,1000+i,async(_,t)=>{
  assert.equal(seen.has(t.id),false);seen.add(t.id);
  return {status:'Periksa dokumen',errors:[],verified:false,hits:[]};
 });
 assert.equal(seen.size,157);
 assert.deepEqual([...seen].sort(),tickets.slice(0,157).map(t=>t.id).sort());
 assert.equal(db.prepare("SELECT count(*) n FROM finance_settings WHERE setting_key GLOB 'bank_verify_v1:*'").get().n,162);
 assert.equal(db.prepare("SELECT count(*) n FROM finance_settings WHERE json_extract(setting_value,'$.result.receiptMatch')=1").get().n,5);
 assert.equal(db.prepare("SELECT setting_value FROM finance_settings WHERE setting_key='finance_bank_history_v1'").get().setting_value,bank);
 assert.equal(db.prepare("SELECT setting_value FROM finance_settings WHERE setting_key='pku_statement_v1'").get().setting_value,JSON.stringify({rows:local}));
 db.close();
});

import {statementDigest,reconciledMonths} from '../src/bank-evidence.mjs';
test('monthly statement requires every posting with matching time, flows, balance and account',()=>{
 const rows=[b,{...b,date:'2026-12-26',balance:600000}];
 const expected=new Map([['2026-12',statementDigest(rows)]]);
 assert.equal(reconciledMonths([...rows].reverse(),expected).size,1);
 for(const changed of [[b],[...rows,b],...[{account:'PKU'},{balance:0},{time:'00:00:00'},{incoming:0},{outgoing:1},{date:'2026-12-29'}].map(v=>[{...b,...v},rows[1]])])
  assert.equal(reconciledMonths(changed,expected).size,0);
 assert.equal(reconciledMonths(rows).size,0);
});

import {decemberEvidence} from '../src/bank-evidence.mjs';
test('partial statement and manual review fail closed independently',()=>{
 const r={account:'BTR',id:'2026:159',date:'2026-12-18',time:'12:00:00',incoming:0,outgoing:100,balance:200,description:'Cash Withdrawal 699042',status:'Cocok dengan jurnal'};
 const notes=[{bankId:r.id,signature:JSON.stringify([[r.id,r.date,'',1,0]]),text:'sample'}];
 for(const rows of [[r],[r,r],Array(8).fill(r)]){
  const result=decemberEvidence(rows,notes,true);
  assert.equal(result.partial.size,0);
  assert.equal(result.reviewed.size,0);
 }
});

import {matchesReview} from '../src/bank-evidence.mjs';
test('signed bank rows use sen without a second conversion, including split cheques',()=>{
 const r={id:'2026:8',date:'2026-12-20',incoming:12300,outgoing:0};
 const note=(lines)=>({signature:JSON.stringify(lines)});
 const credit=[r.id,r.date,'',0,12300];
 assert.ok(matchesReview(note([credit]),r));
 assert.equal(matchesReview(note([[r.id,r.date,'',0,123]]),r),false);
 const split=[[r.id+':1',r.date,'',2000,0],[r.id+':2',r.date,'',10300,0]];
 const debit={...r,incoming:0,outgoing:12300};
 assert.ok(matchesReview(note(split),debit));
 assert.equal(matchesReview(note(split),r),false);
 assert.equal(matchesReview(note(split),{...debit,outgoing:12301}),false);
 assert.equal(matchesReview(note([split[0],split[0]]),{...debit,outgoing:4000}),false);
});

import {displayEvidence,evidenceState} from '../src/bank-evidence.mjs';
test('Review categories separate statements from administrative follow-up without changing records',()=>{
 const ok={checked:1,ok:true,statement:true,support:'review'};
 assert.equal(evidenceState(ok),'complete');
 assert.equal(evidenceState({...ok,issue:'Kurs'}),'admin');
 assert.equal(evidenceState({...ok,ok:false}),'pending');
 assert.equal(evidenceState({...ok,checked:null}),'queue');
 assert.equal(evidenceState({...ok,statement:false,reading:true}),'waiting');
 assert.equal(evidenceState({...ok,statement:false,receipt:true}),'waiting');
 assert.equal(evidenceState({...ok,statement:false}),'pending');
 assert.equal(evidenceState({...ok,support:null,reading:true}),'pending');
});
test('Unreviewed Gmail-like IDs cannot replace an unavailable archive',()=>{
 const row={account:'BTR',id:'2026:11'};
 const id='0123456789abcdef';
 const source={id:row.id,matched:true,documents:new Map([['https://mail.google.com/mail/u/0/#all/'+id,{}]])};
 const result={errors:['Arsip tidak aktif'],hits:[{source:'Drive',name:'Arsip tidak aktif · periksa',url:'https://drive.google.com/open?id='+id}]};
 assert.equal(displayEvidence(row,source,result),result);
});

test('Complete manual evidence awaits statement without overriding discrepancies or missing support',()=>{
 const manual={checked:1,ok:true,reviewed:'Transfer ditelaah',support:'Rincian alokasi cocok',statement:false};
 assert.equal(evidenceState(manual),'waiting');
 assert.equal(evidenceState({...manual,statement:true}),'complete');
 assert.equal(evidenceState({...manual,support:null}),'pending');
 assert.equal(evidenceState({...manual,reviewed:null}),'pending');
 assert.equal(evidenceState({...manual,ok:false}),'pending');
 assert.equal(evidenceState({...manual,issue:'Selisih'}),'admin');
 assert.equal(evidenceState({...manual,checked:null}),'queue');
});
