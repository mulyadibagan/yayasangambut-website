import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {zipSync, strToU8} from 'fflate';
import {PDFDocument} from 'pdf-lib';
import {expenseClaimsRoute} from '../src/expense-claims.mjs';

const origin = 'https://staff.yayasangambut.org';
const route = '/finance/advances/claims';
const director = {email: 'mulyadi@yayasangambut.org', name: 'Mulyadi', role: 'admin'};
const finance = {email: 'rienaprasiddha@yayasangambut.org', name: 'Riena'};
const staff = {email: 'zamharier@yayasangambut.org', name: 'Zamharir'};
const sample = {
  title: 'PPh 21 <November>', allocation: 'Operasional', amount: '85000',
  expense_date: '2025-11-10', expense_reference: 'PRIBADI-01',
  evidence_url: 'https://drive.google.com/file/d/bukti/view'
};

const workbook = zipSync(Object.fromEntries(Object.entries({
  'xl/workbook.xml': '<workbook><sheets><sheet name="Formulir Klaim" r:id="rId1"/></sheets></workbook>',
  'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
  'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row><c r="A1"><v>1</v></c></row></sheetData></worksheet>'
}).map(([name, xml]) => [name, strToU8(xml)])));
const pdf = await PDFDocument.create();
pdf.addPage();
const receipt = await pdf.save();

function attachments(fields = {}) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  form.set('workbook', new File([workbook], 'klaim.xlsx'));
  form.set('receipts', new File([receipt], 'kuitansi.pdf'));
  return form;
}

const numberMigration = readFileSync(new URL('../migrations/0095_expense_claim_numbers.sql', import.meta.url), 'utf8');

function setup({numbered = true} = {}) {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../migrations/0092_expense_claims.sql', import.meta.url), 'utf8'));
  db.exec(readFileSync(new URL('../migrations/0094_expense_claim_attachments.sql', import.meta.url), 'utf8'));
  if (numbered) db.exec(numberMigration);
  db.exec(readFileSync(new URL('../migrations/0096_expense_claim_emails.sql', import.meta.url), 'utf8'));
  const files = new Map();
  const env = {APP_ORIGIN: origin, MEDIA: {
    put: (key, body) => files.set(key, {body}),
    get: key => files.get(key),
    delete: key => files.delete(key)
  }, DB: {
    batch(statements) {
      db.exec('BEGIN');
      try {
        const results = statements.map(statement => statement.run());
        db.exec('COMMIT');
        return results;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    prepare(sql) {
      return {bind(...args) {
        const statement = db.prepare(sql);
        return {
          run() {
            const {changes, lastInsertRowid} = statement.run(...args);
            return {meta: {changes, last_row_id: lastInsertRowid}};
          },
          first: () => statement.get(...args),
          all: () => ({results: statement.all(...args)})
        };
      }};
    }
  }};
  function call(user, suffix = '', fields, requestOrigin = origin) {
    const req = new Request(origin + route + suffix, fields ? {
      method: 'POST', headers: {Origin: requestOrigin}, body: fields instanceof FormData ? fields : new URLSearchParams(fields)
    } : {});
    return expenseClaimsRoute(req, env, user, async request => new Uint8Array(await request.arrayBuffer()));
  }
  return {call, db, files};
}
const reject = (fn, status) => assert.rejects(fn, error => error.status === status);

test('personal tax payment can be claimed without UM and can only be paid after review and approval', async t => {
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-12-30T10:00:00Z')});
  const {call, db} = setup();
  const created = await call(director, '', attachments(sample));
  assert.equal(created.status, 303);
  const suffix = created.headers.get('Location').slice(route.length).split('#')[0];
  await reject(() => call(staff, suffix), 404);
  await reject(() => call(director, suffix, {action: 'review'}), 409);
  await reject(() => call(director, suffix, {action: 'approve'}), 409);
  await reject(() => call(director, '', attachments({...sample, expense_reference: 'pribadi-01'})), 409);
  const review = await Promise.allSettled([
    call(finance, suffix, {action: 'review'}), call(finance, suffix, {action: 'review'})
  ]);
  assert.equal(review.filter(result => result.status === 'fulfilled').length, 1);
  const queued = db.prepare('SELECT payload FROM yg_expense_claim_emails ORDER BY id DESC').all();
  assert.equal(queued.length, 2);
  assert.deepEqual(JSON.parse(queued[0].payload), {
    action: 'sendExpenseClaimUpdate', notificationKey: 'kpb:1:submit', requestId: 1, filename: 'KPB_1.xlsx',
    recipient: 'rienaprasiddha@yayasangambut.org', number: 'KPB 1',
    amount: 85000, actor: director.email, decision: 'submit'
  });
  assert.deepEqual(JSON.parse(queued[1].payload), {
    action: 'sendExpenseClaimUpdate', notificationKey: 'kpb:1:review', requestId: 1,
    recipient: director.email, number: 'KPB 1', amount: 85000, actor: finance.email, decision: 'review', note: ''
  });
  const approvals=await Promise.allSettled([call(director,suffix,{action:'approve'}),call(director,suffix,{action:'approve'})]);
  assert.equal(approvals.filter(r=>r.status==='fulfilled').length,1);
  const notices=db.prepare("SELECT payload FROM yg_expense_claim_emails WHERE id LIKE '%:approve'").all();
  assert.equal(notices.length,1);
  assert.deepEqual(JSON.parse(notices[0].payload),{
    action:'sendExpenseClaimUpdate',notificationKey:'kpb:1:approve',requestId:1,recipient:finance.email,
    number:'KPB 1',amount:85000,actor:director.email,decision:'approve',note:''
  });
  await reject(() => call(finance, suffix, {action: 'pay', payment_date: '2025-11-11', payment_reference: 'YG-01'}), 400);
  await call(finance, suffix, {
    action: 'pay', payment_date: '2025-11-11', payment_reference: 'YG-01', payment_url: sample.evidence_url
  });
  const paid = db.prepare('SELECT * FROM yg_expense_claims').get();
  assert.equal(paid.status, 'paid');
  assert.equal(paid.amount, 85000);
  assert.equal(paid.reviewed_by, finance.email);
  assert.equal(paid.approved_by, director.email);
  const html = await (await call(director, suffix)).text();
  assert.match(html, /PPh 21 &lt;November&gt;/);
  assert.match(html, /Bukti transfer Yayasan/);
});

test('invalid proof and foreign origin are rejected, and returned claims can be corrected and resubmitted', async () => {
  const {call, db} = setup();
  await reject(() => call(staff, '', sample, 'https://other.example'), 403);
  await reject(() => call(staff, '', {...sample, evidence_url: 'javascript:alert(1)'}), 400);
  await reject(() => call({...staff, disabled: true}), 403);
  const created = await call(staff, '', attachments(sample));
  const suffix = created.headers.get('Location').slice(route.length).split('#')[0];
  await call(finance, suffix, {action: 'return', reason: 'Cocokkan nominal dengan kuitansi.'});
  const notification = JSON.parse(db.prepare('SELECT payload FROM yg_expense_claim_emails WHERE id LIKE \'%:return\'').get().payload);
  assert.equal(notification.recipient, staff.email);
  assert.equal(notification.decision, 'return');
  assert.equal(notification.note, 'Cocokkan nominal dengan kuitansi.');
  assert.equal((await call(staff, '', attachments({...sample, amount: '68000'}))).status, 303);
});

test('requires both valid files, keeps downloads private and cleans up rejected duplicate uploads', async () => {
  const {call, files} = setup();
  await reject(() => call(director, '', sample), 400);
  const invalid = attachments(sample);
  invalid.set('receipts', new File(['not a PDF'], 'kuitansi.pdf'));
  await reject(() => call(director, '', invalid), 400);
  assert.equal(files.size, 0);
  await call(director, '', attachments(sample));
  await reject(() => call(director, '', attachments(sample)), 409);
  assert.equal(files.size, 2);
  await reject(() => call(staff, '/1/files/receipts'), 404);
  const download = await call(finance, '/1/files/receipts');
  assert.equal(download.headers.get('Content-Type'), 'application/pdf');
  assert.deepEqual(new Uint8Array(await download.arrayBuffer()), receipt);
});

test('the submitter can add files to an existing pending Drive-based claim', async () => {
  const {call, db, files} = setup();
  db.prepare(`INSERT INTO yg_expense_claims
    (applicant_email, applicant_name, title, allocation, expense_date, amount, expense_reference, evidence_url, submitted_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(staff.email, staff.name, sample.title, sample.allocation,
    sample.expense_date, Number(sample.amount), sample.expense_reference, sample.evidence_url, new Date().toISOString());
  await reject(() => call(finance, '/1', attachments({action: 'attach'})), 409);
  assert.match(await (await call(finance, '/1')).text(), /Bukti pembayaran pribadi/);
  await call(staff, '/1', attachments({action: 'attach'}));
  await reject(() => call(staff, '/1', attachments({action: 'attach'})), 409);
  assert.equal(files.size, 2);
  const html = await (await call(finance, '/1')).text();
  assert.doesNotMatch(html, /Bukti pembayaran pribadi|Dokumen pendukung/);
  assert.match(html, /Excel klaim/);
  assert.match(html, /PDF kuitansi/);
});

test('KPB numbering starts at one after the old withdrawn claim and is never reused', async t => {
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-12-30T10:00:00Z')});
  const {call, db} = setup({numbered: false});
  const insert = db.prepare(`INSERT INTO yg_expense_claims
    (applicant_email, applicant_name, title, allocation, expense_date, amount, expense_reference, evidence_url, submitted_at, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  for (const [reference, status] of [['LEGACY-1', 'withdrawn'], ['LEGACY-2', 'submitted']]) {
    insert.run(staff.email, staff.name, sample.title, sample.allocation, sample.expense_date,
      Number(sample.amount), reference, sample.evidence_url, new Date().toISOString(), status);
  }
  db.exec(numberMigration);
  assert.match(await (await call(staff, '/2')).text(), /Klaim KPB 1/);
  assert.match(await (await call(staff, '/1')).text(), /Klaim Arsip 1/);
  await call(staff, '', attachments(sample));
  await call(staff, '/3', {action: 'withdraw'});
  await call(staff, '', attachments(sample));
  assert.deepEqual(db.prepare('SELECT claim_number FROM yg_expense_claims ORDER BY id').all()
    .map(row => row.claim_number), [null, 1, 2, 3]);
});

test('director imports an emailed KPB exactly once even with a changed reference',async()=>{
 const {call,db}=setup();
 const data={...sample,source_sender:staff.email,source_name:staff.name,source_email_id:'abc123456789abcd'};
 await reject(()=>call(staff,'',attachments(data)),403);
 await call(director,'',attachments(data));
 await reject(()=>call(director,'',attachments({...data,expense_reference:'OTHER'})),409);
 const rows=db.prepare('SELECT * FROM yg_expense_claims').all();
 assert.equal(rows.length,1);
 assert.equal(rows[0].status,'submitted');
 assert.equal(rows[0].applicant_email,staff.email);
 const emails=db.prepare('SELECT payload FROM yg_expense_claim_emails').all();
 assert.equal(emails.length,1);
 const p=JSON.parse(emails[0].payload);
 assert.equal(p.sourceEmailId,data.source_email_id);
 assert.equal(p.recipient,finance.email);
 assert.equal(p.action,'notifyEmailReview');
});

test('director records a shared PDF once for two approved claims without replacing receipts', async t => {
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-12-30T10:00:00Z')});
  const {call, db, files} = setup();
  for (const ref of ['AAA','BBB']) {
    await call(director, '', attachments({...sample, expense_reference:ref}));
  }
  const form = new FormData();
  for (const [key,value] of Object.entries({action:'pay',payment_date:'2025-11-12',
    payment_reference:'TEST-01',partner:'2',combined_total:'170000'})) form.set(key,value);
  form.set('payment',new File([receipt],'proof.pdf'));
  for (const id of ['/1','/2']) {
    await call(finance,id,{action:'review'});
    await reject(()=>call(director,'/1',form),409);
    await call(director,id,{action:'approve'});
  }
  assert.match(await (await call(director,'/1')).text(),/KPB 2 · .*Total/);
  await reject(()=>call(staff,'/1',form),404);
  form.set('combined_total','1');
  await reject(()=>call(director,'/1',form),409);
  form.set('combined_total','170000');
  await call(director,'/1',form);
  await reject(()=>call(finance,'/2',form),409);
  assert.equal(files.size,5);
  assert.equal(db.prepare("SELECT sum(amount) AS n FROM yg_expense_claims WHERE status='paid'").get().n,170000);
  for (const id of ['/1','/2']) {
    await reject(()=>call(staff,id+'/files/payment'),404);
    for (const type of ['payment','receipts']) assert.equal((await call(finance,id+'/files/'+type)).status,200);
  }
});


test('withdrawn KPB saves Excel privately and resubmits only once with the same receipt and number', async()=>{
 const {call,db,files}=setup();
 const get=()=>db.prepare('SELECT * FROM yg_expense_claims WHERE id=1').get();
 const count=()=>db.prepare('SELECT count(*) n FROM yg_expense_claim_emails').get().n;
 await call(director,'',attachments(sample));
 await call(director,'/1',{action:'withdraw'});
 const original=get(),before=JSON.parse(original.attachments);
 const edit=attachments({action:'saveRevision',version:original.closed_at});
 edit.delete('receipts');
 await reject(()=>call(finance,'/1',edit),403);
 await reject(()=>call(director,'/1',edit),400);
 const {unzipSync}=await import('fflate');
 const data=unzipSync(workbook);
 data['xl/worksheets/sheet1.xml']=strToU8('<worksheet><sheetData><row r="11"><c r="B11" t="inlineStr"><is><t>No. KPB</t></is></c><c r="C11"/></row><row r="33"><c r="D33" t="inlineStr"><is><t>TOTAL KLAIM (Rp)</t></is></c><c r="I33"><v>85000</v></c></row></sheetData></worksheet>');
 edit.set('workbook',new File([zipSync(data)],'revisi.xlsx'));
 await call(director,'/1',edit);
 const saved=JSON.parse(get().attachments);
 assert.equal(get().status,'withdrawn');
 assert.equal(count(),1);
 assert.deepEqual(saved.receipts,before.receipts);
 assert.equal(files.size,3);
 await reject(()=>call(director,'/1',edit),409);
 edit.set('version',saved.revision.version);
 await reject(()=>call(director,'/1',edit),409);
 const send={action:'resubmit',version:saved.revision.version};
 await reject(()=>call(director,'/1',send),400);
 assert.equal(count(),1);
 send.confirm='yes';
 await call(director,'/1',send);
 await assert.rejects(()=>call(director,'/1',send));
 assert.equal(count(),2);
 assert.equal(get().claim_number,original.claim_number);
 assert.equal(get().status,'submitted');
 assert.equal(db.prepare('SELECT count(*) n FROM yg_expense_claims').get().n,1);
 assert.deepEqual(JSON.parse(get().attachments).receipts,before.receipts);
 assert.equal(JSON.parse(get().attachments).workbook.key,saved.revision.workbook.key);
});

test('annual KPB resets at WIB midnight and counts withdrawn numbers once',async t=>{
 t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-12-31T16:59:59Z')});
 const {call,db}=setup();
 const add=ref=>call(director,'',attachments({...sample,expense_reference:ref}));
 await add('A');
 await add('B');
 t.mock.timers.tick(1000);
 await add('C');
 await call(director,'/3',{action:'withdraw'});
 await add('D');
 t.mock.timers.setTime(Date.parse('2027-12-31T17:00:00Z'));
 await add('E');
 const nums=db.prepare("SELECT payload FROM yg_expense_claim_emails WHERE id LIKE '%:submit' ORDER BY request_id").all().map(x=>JSON.parse(x.payload));
 assert.deepEqual(nums.map(x=>x.number),['KPB 1','KPB 2','KPB 01/2027','KPB 02/2027','KPB 01/2028']);
 assert.equal(nums[2].filename,'KPB_01_2027.xlsx');
 assert.ok((await (await call(director,'/3')).text()).includes('Klaim KPB 01/2027'));
});
