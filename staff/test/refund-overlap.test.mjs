import test from 'node:test';
import assert from 'node:assert/strict';
import {pendingRefunds,journalMailLink,addMatchedDocuments,addBankDocument} from '../src/finance-journal.mjs';

test('one bank posting covers one matching legacy PJUM refund only',()=>{
 const draft={project:'ARC3',date:'2026-01-06',amount:50000,stage:'Setoran kembali terverifikasi',reports:[{number:'PJUM-2025-020'}]};
 const entry={...draft,stage:'Pengembalian saldo awal · PJUM-2025-020',posted:true,bankId:'2026:0',debit:'1102 · Bank',credit:'117 · Uang muka kegiatan'};
 const other={...draft,stage:'Realisasi PJUM'};
 assert.deepEqual(pendingRefunds([draft,other],[entry]),[other]);
 for(const diff of [{stage:'PJUM-2025-0201'},{amount:1},{project:'YG'},{date:'2026-01-07'},{bankId:null},{credit:'4111'},{posted:false}])
  assert.deepEqual(pendingRefunds([draft],[{...entry,...diff}]),[draft]);
 assert.equal(pendingRefunds([draft,{...draft}],[entry]).length,2);
 assert.equal(pendingRefunds([draft],[entry,{...entry,bankId:'2026:1'}]).length,1);
});
test('journal evidence allows only direct Gmail message links',()=>{
 for(const prefix of ['0/','?authuser=test%40example.org'])
  assert.ok(journalMailLink(new URL('https://mail.google.com/mail/u/'+prefix+'#all/0123456789abcdef')));
 for(const url of ['https://mail.google.com.example.org/mail/u/0/#all/0123456789abcdef','https://mail.google.com/mail/u/0/#inbox','https://mail.google.com/mail/u/0/?redirect=x#all/0123456789abcdef'])
  assert.ok(!journalMailLink(new URL(url)));
});

test('manual journal evidence stored in reports reaches matched bank rows exactly once',()=>{
 const url=new URL('https://example.org/finance/journal');
 const links=['https://mail.google.com/mail/u/0/#all/0123456789abcdef','https://mail.google.com/mail/u/?authuser=test%40example.org#all/1234567890abcdef'];
 const documents=new Map();
 addBankDocument(documents,{url:links[0]},url);
 assert.equal(documents.size,0);
 const entries=links.map(href=>({reports:[{number:'Bukti pembayaran',url:href}]}));
 addMatchedDocuments(documents,[...entries,...entries,{url:links[0]}],url);
 assert.deepEqual([...documents.keys()],links);
 assert.equal(documents.get(links[0]).origin,'Email');
});
