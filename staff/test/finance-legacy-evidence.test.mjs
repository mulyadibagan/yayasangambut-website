import {test} from 'node:test';
import assert from 'node:assert/strict';
import {addBankDocument} from '../src/finance-journal.mjs';

test('legacy salary links match on the Finance host only once and keep evidence scope',()=>{
 const page=new URL('https://finance.yayasangambut.org/finance/journal');
 const docs=new Map();
 const path='/finance/payroll/pdf/00000000-1111-2222-3333-444444444444';
 for(const origin of ['https://staff.yayasangambut.org',page.origin])
  addBankDocument(docs,{url:origin+path,label:'Form gaji'},page,true);
 assert.deepEqual([...docs.keys()],[page.origin+path]);
 for(const url of ['https://staff.yayasangambut.org/portal','https://other.invalid'+path,'http://staff.yayasangambut.org'+path])
  addBankDocument(docs,{url},page,true);
 assert.equal(docs.size,1);
});