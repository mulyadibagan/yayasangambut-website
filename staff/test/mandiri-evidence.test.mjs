import test from 'node:test';
import assert from 'node:assert/strict';
import {bankDocumentIndex,attachEmailAdvanceEvidence} from '../src/finance-journal.mjs';
const date='2026-11-01',url=new URL('https://example.org/finance');
const bank='1102 · Bank';
const row={id:'2026:80:0',project:'ARC3',debit:500,credit:0,date,evidence:[{url:'https://drive.google.com/file/d/example/view'}]};
const entry={bankId:'2026:80',date,project:'ARC3',credit:bank,debit:'117',posted:true,amount:500};
const mail='https://mail.google.com/mail/u/0/#all/0123456789abcdef';
test('bank evidence joins a posted journal and late reports without duplicate links or writes',()=>{
 const e={...entry,reports:[{url:mail},{url:mail.replace('/0/','/1/')},...row.evidence]};
 const before=JSON.stringify([row,e]);
 for(let n=0;n<2;n++){
  const idx=bankDocumentIndex([row],[e],url);
  assert.equal(idx.byEntry.get(e).size,2);
  assert.equal(idx.links('2026:80','ARC3',date,-500).length,2);
  assert.deepEqual(idx.links('2026:80','APRIL',date,-500),[]);
 }
 assert.equal(JSON.stringify([row,e]),before);
 for(const delta of [{posted:false},{amount:499},{date:'2026-11-02'},{bankId:'2026:81'},{debit:bank,credit:'117'}]){
  assert.equal(bankDocumentIndex([row],[{...e,...delta}],url).byEntry.size,0);
 }
 assert.equal(bankDocumentIndex([row],[e,e],url).byEntry.size,0);
 assert.equal(bankDocumentIndex([row,row],[e],url).byEntry.size,0);
});
test('combined debit evidence stays with the allocated project',()=>{
 const second={...row,id:'2026:80:1',project:'APRIL',debit:300,evidence:[]};
 const a={...entry,archiveBatch:true,splitCount:2,requestId:'a',stage:'Pencairan UM'};
 const b={...a,requestId:'b',project:'APRIL',amount:300,reports:[{url:mail}]};
 const idx=bankDocumentIndex([row,second],[a,b],url);
 assert.deepEqual([...idx.byEntry.get(a).keys()],[row.evidence[0].url]);
 assert.deepEqual([...idx.byEntry.get(b).keys()],[mail]);
 assert.deepEqual(idx.links('2026:80','APRIL',date,-300).map(x=>x.url),[mail]);
 assert.deepEqual(idx.links('2026:80','ARC3',date,-800),[]);
 assert.equal(bankDocumentIndex([row,second],[a],url).byEntry.size,0);
});
test('a paid email advance contributes one document to its own split only',()=>{
 const a={paid:'2026-12-21',project:'PENABULU',number:'07/YG_PPR/12/26',total:45300000,document:'https://docs.google.com/spreadsheets/d/example/edit'};
 const r={id:'2026:159:0',project:a.project,date:a.paid,credit:0,debit:a.total*100,description:'CA Cash Withdrawal 699042'};
 const parts=[r,{...r,id:'2026:159:1',project:'APRIL'}];
 const linked=attachEmailAdvanceEvidence(parts,[a]);
 assert.equal(linked[0].evidence[0].url,a.document);
 assert.equal(linked[1].evidence,undefined);
 assert.deepEqual(attachEmailAdvanceEvidence(linked,[a]),linked);
 assert.deepEqual(attachEmailAdvanceEvidence(parts,[a,a]),parts);
 assert.deepEqual(attachEmailAdvanceEvidence(parts,[{...a,number:'UM 08'}]),parts);
 const next={...r,id:'2026:162:0',description:'CK 123456'};
 assert.equal(attachEmailAdvanceEvidence([next],[{...a,ref:'123456'}])[0].evidence.length,1);
 assert.equal(attachEmailAdvanceEvidence([next],[{...a,ref:'345678'}])[0].evidence,undefined);
});
