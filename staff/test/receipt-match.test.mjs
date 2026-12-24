import test from 'node:test';
import assert from 'node:assert/strict';
import {matchingReceipt} from '../src/receipt-match.mjs';
import {donationReport} from '../src/donation-ledger.mjs';
import {donationDocumentsQuery} from '../src/donation-bank-documents.mjs';
test('ledger posting reuses the PDF, legacy v2 wins, a changed amount needs a new PDF',async()=>{
 const {DatabaseSync}=await import('node:sqlite');
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE yg_donations(id,seq,created_at,version,payload);
 CREATE TABLE yg_donation_files(id,request_id,purpose,version);
 CREATE TABLE yg_donation_drive(file_id,status,web_url);
 CREATE TABLE yg_donation_events(donation_id,version,payload);
 INSERT INTO yg_donations VALUES('a',5,'2026',2,'{"amount":7200000,"businessAccount":"example","bankId":"example"}');
 INSERT INTO yg_donation_events VALUES('a',1,'{"amount":7200000}'),('a',2,'{"amount":7200000,"businessAccount":"example"}');
 INSERT INTO yg_donation_files VALUES(1,'a','receipt-public-v2',1);
 INSERT INTO yg_donation_drive VALUES(1,'archived','first');`);
 const active=()=>db.prepare('SELECT ('+matchingReceipt+') AS active FROM yg_donations d').get().active;
 assert.equal(active(),1);
 assert.equal(db.prepare(donationDocumentsQuery).get().archiveUrl,'first');
 db.exec("INSERT INTO yg_donation_files VALUES(2,'a','receipt-public-v2',2)");
 assert.equal(active(),2);
 db.exec("UPDATE yg_donations SET version=3,payload='{\"amount\":900}'");
 assert.equal(active(),null);
 db.close();
});
test('same donation ID is applied once across duplicate input and report reloads',()=>{
 const staff=[{name:'Example',position:49965000,allocation:101340000,paid:51375000,sources:[]}];
 const report={staff,issues:[],bookBalance:10000000,generalSaving:10000000};
 const row={id:'a',seq:5,payload:{businessAccount:'example',date:'2026-12-23',amount:7200000,allocations:[{kind:'salary',staff:'Example',amount:7200000}]}};
 for(const rows of [[row],[row,row]]){
 const r=donationReport(report,{asOf:'2026-12-23',entries:[]},rows);
 assert.equal(r.staff[0].sources.length,1);
 assert.equal(r.staff[0].sources[0].receiptNo,'DON/2026/00005');
 assert.equal(r.staff[0].position,57165000);
 assert.equal(r.staff[0].allocation,108540000);
 assert.equal(r.bookBalance,17200000);
 assert.equal(r.generalSaving,10000000);
 }
});
