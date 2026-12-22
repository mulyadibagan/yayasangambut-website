import test from 'node:test';
import assert from 'node:assert/strict';
import {salaryFormLink} from '../src/finance-journal.mjs';
const path='/finance/payroll/pdf/12345678-1234-1234-1234-123456789012';
const original='https://staff.yayasangambut.org'+path;
const pilot='https://finance.yayasangambut.org'+path;
test('One salary PDF keeps the same journal identity across staff and Finance',()=>{
  assert.equal(salaryFormLink(original),original);
  assert.equal(salaryFormLink(pilot),original);
  assert.equal(salaryFormLink(pilot+'?download=1'),original+'?download=1');
  const drive='https://drive.google.com/file/d/sample/view';
  assert.equal(salaryFormLink(drive),drive);
});
test('Payroll attachments remain restricted to approved hosts and paths',()=>{
  for(const u of ['http://finance.yayasangambut.org','https://finance.yayasangambut.org.example.org','https://finance.yayasangambut.org:8080','https://user@finance.yayasangambut.org'])
    assert.equal(salaryFormLink(u+path),'');
  assert.equal(salaryFormLink('https://finance.yayasangambut.org/finance/advances'),'');
});
