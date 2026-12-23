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
