import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {cheque699042Plan} from '../src/finance-journal.mjs';
import {financeJournalRoute, journalPreview, postBankNote} from '../src/finance-journal.mjs';

function preview(amount, approved, refund, reimbursement, paid = true) {
  return journalPreview({requests: [{
    id: 'um-1', number: '01/UM', amount, approved, refund, reimbursement, paid,
    reports: [
      {number: '01/PJUM', approved: true},
      {number: '02/PJUM', approved: false},
    ],
  }]});
}

test('a PJUM clears the advance and only a verified return debits bank', () => {
  const open = preview(10000, 7500, 0, 0);
  assert.deepEqual(open.entries.map(entry => [entry.stage, entry.amount]), [
    ['Pencairan UM', 10000], ['Realisasi PJUM', 7500],
  ]);
  const cleared = preview(10000, 7500, 2500, 0);
  assert.deepEqual(cleared.entries.at(-1), {
    stage: 'Setoran kembali terverifikasi', debit: 'Bank', credit: 'Uang muka kegiatan',
    amount: 2500, source: '01/PJUM', advance: '01/UM', requestId: 'um-1',
    reports: [{number: '01/PJUM', approved: true}],
  });
});

test('excess expenses are payable until verified reimbursement', () => {
  const {entries} = preview(10000, 12500, 0, 2500);
  assert.deepEqual(entries.slice(-2).map(entry => [entry.amount, entry.debit, entry.credit]), [
    [2500, 'Realisasi kegiatan (akun perlu dipetakan)', 'Utang penggantian biaya'],
    [2500, 'Utang penggantian biaya', 'Bank'],
  ]);
});

test('unpaid requests and inconsistent settlements are excluded', () => {
  assert.deepEqual(preview(10000, 0, 0, 0, false), {entries: [], issues: []});
  assert.deepEqual(preview(10000, 7500, 3000, 0), {entries: [], issues: ['01/UM']});
});

test('preview rejects modification and does not consult the database', async () => {
  const response = await financeJournalRoute(new Request('https://example.test/finance/journal', {method: 'POST'}), {});
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('Allow'), 'GET');
});

test('Mandiri reconciliation compares the same cutoff and counts split allocations once', async () => {
  const history = {
    coverage: [{year: '2026', from: '2026-11-01', to: '2026-11-30', opening: 100000, ending: 125000, incoming:30000, outgoing:5000, difference:0}],
    rows: [
      {year: '2026', id: '2026:1:0', date: '2026-11-01', credit: 10000, debit: 0, description: 'Pembayaran termin', project: 'APRIL', evidence: [{label:'Invoice <termin>', url:'https://drive.google.com/file/d/invoice/view', origin:'email'}]},
      {year: '2026', id: '2026:1:1', date: '2026-11-01', credit: 20000, debit: 0, description: 'Pembayaran termin', project: 'YG', evidence: [{label:'Invoice <termin>', url:'https://drive.google.com/file/d/invoice/view'}, {label:'Bukti palsu', url:'https://drive.google.com.example.test/file'}]},
      {year: '2026', id: '2026:2:0', date: '2026-11-25', credit: 0, debit: 3000, description: '<Biaya bank>', project:'SPM-CLS', reference:'00123456'},
      {year: '2026', id: '2026:2:1', date: '2026-11-25', credit: 0, debit: 2000, description: '<Biaya bank>', project:'PENABULU', reference:'00123456'},
    ],
  };
  const opening = {rows: [{code: '1102', d: 1000, c: 0}]};
  const postings = [
    {bankId: '2026:1:0', date: '2026-11-01', debit: '1102 · Bank', credit: 'Piutang', amount: 30000, source: 'JV-1', advance:'UM-001', url:'/finance/advances?id=um-1'},
    {bankId: '2026:3', date: '2026-12-01', debit: '1102 · Bank', credit: 'Piutang', amount: 50000, source: 'JV-2'},
  ];
  const env = {DB: {prepare(sql) {
    if (sql.includes('WHERE setting_key=?')) return {bind(key) {
      const value = {'finance_bank_history_v1': history, 'journal_opening_active:2026': opening}[key];
      return {first: async () => value ? {setting_value: JSON.stringify(value)} : null};
    }};
    if (!sql.includes('json_group_array') && sql.includes("GLOB 'journal_bank_posting:*'")) return {
      all: async () => ({results: postings.map(value => ({setting_value: JSON.stringify(value)}))}),
    };
    if (sql.includes('journal_manual:') || sql.includes('journal_pjum_posting:') || sql.includes('yg_advance_requests')) return {all: async () => ({results: []})};
    if (sql.includes('FROM finance_requests')) return {all: async () => ({results: [
      {id:'um-spm', type:'UM', documentNumber:'UM-SPM', project:'SPMCLS', amount:30, status:'Dicairkan',
        documentUrl:'/finance/advances?id=um-spm', paymentDate:'2026-11-25', paymentReference:'123456'},
      {id:'pjum-spm', type:'PJUM', parentUmId:'um-spm', documentNumber:'PJUM-SPM', project:'SPMCLS', amount:30,
        documentUrl:'https://drive.google.com/file/d/pjum/view'},
      {id:'um-pen', type:'UM', documentNumber:'UM-PEN', project:'PENABULU', amount:20, status:'Dicairkan',
        paymentDate:'2026-11-25', paymentReference:'654321'},
    ]})};
    if (sql.includes('FROM finance_settings')) return {first: async () => sql.includes('finance_bank_history_v1')
      ? {setting_value: JSON.stringify(history)} : null};
    if (sql.includes('FROM yg_donations d')) return {all:async()=>({results:[]})};
    throw Error('Unexpected query: ' + sql);
  }}};
  const page = async query => {
    const response = await financeJournalRoute(new Request('https://example.test/finance/journal?view=rekonsiliasi-bank' + query), env);
    assert.equal(response.status, 200);
    return response.text();
  };
  const pending = await page('');
  assert.match(pending, /1 dari 2 mutasi perlu ditelusuri/);
  assert.match(pending, /Saldo Buku Besar · 1102<\/dt><dd>Rp\s*1\.300,00/);
  assert.match(pending, /Buku Besar<\/dt><dd>-Rp\s*50,00/);
  assert.match(pending, /&lt;Biaya bank&gt;/);
  assert.match(pending, /SPM-CLS ·\s+Kas keluar Rp\s*30,00 · UM cocok/);
  assert.match(pending, /id=um-spm">UM-SPM<\/a>/);
  assert.match(pending, /PJUM-SPM<\/a>/);
  assert.match(pending, /PENABULU ·\s+Kas keluar Rp\s*20,00 · UM belum terkonfirmasi/);
  assert.doesNotMatch(pending, /UM-PEN/);
  assert.doesNotMatch(pending, /Pembayaran termin/);
  const all = await page('&mutasi=semua');
  assert.match(all, /Cocok dengan jurnal/);
  assert.match(all, /APRIL, YG/);
  assert.match(all, /#JV-1/);
  assert.match(all, /Bukti tertaut \(2\)/);
  assert.match(all, /Invoice &lt;termin&gt;<\/a> · Email/);
  assert.match(all, /UM-001<\/a> · Finance WEBYG/);
  assert.doesNotMatch(all, /Bukti palsu/);
  assert.match(pending, /Bukti belum tertaut ke mutasi/);

  const earlier = await page('&sampai=2026-11-10');
  assert.match(earlier, /0 dari 1 mutasi perlu ditelusuri/);
  assert.match(earlier, /Saldo register Mandiri<\/dt><dd>Rp\s*1\.300,00/);
  assert.match(earlier, /Selisih · register dikurangi Buku Besar<\/dt><dd>Rp\s*0,00/);

  const filtered = await page('&mutasi=semua&cari=123456%20SPM-CLS&bulan=2026-11&bukti=belum');
  assert.match(filtered, /Menampilkan 1 mutasi/);
  assert.match(filtered, /Rp\s*1\.250,00/);
  assert.match(filtered, /&lt;Biaya bank&gt;/);
  assert.doesNotMatch(filtered, /Pembayaran termin/);
  assert.match(filtered, /Hapus filter/);
  const noResult = await page('&mutasi=semua&cari=123456&bukti=ada');
  assert.match(noResult, /Menampilkan 0 mutasi/);

  opening.rows = [];
  assert.match(await page(''), /Belum dapat dihitung/);
});

test('Mandiri notes record both Finance roles, reject stale mutations, and deduplicate retries', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE finance_settings(setting_key TEXT PRIMARY KEY, setting_value TEXT)');
  const insert = db.prepare('INSERT OR REPLACE INTO finance_settings VALUES (?,?)');
  const env = {DB:{prepare(sql) {
    const bind = (...args) => ({
      first: () => db.prepare(sql).get(...args),
      all: () => ({results:db.prepare(sql).all(...args)}),
      run: () => ({meta:db.prepare(sql).run(...args)}),
    });
    return {...bind(), bind};
  }}};
  const origin = 'https://staff.example';
  const row = {id:'2026:12', year:'2026', date:'2026-11-20', reference:'123456', debit:5000, credit:0,
    project:'YG', description:'Mutasi pemeriksaan'};
  const history = {rows:[row], coverage:[{year:'2026', from:row.date, to:row.date, opening:5000, ending:0}]};
  const saveRegister = () => insert.run('finance_bank_history_v1', JSON.stringify(history));
  saveRegister();
  const owner = {email:'mulyadi@yayasangambut.org', role:'admin'};
  const finance = {email:'rienaprasiddha@yayasangambut.org', role:'staff'};
  const signature = JSON.stringify([[row.id,row.date,row.reference,row.debit,row.credit,row.project,row.description]]);
  const token = crypto.randomUUID();
  const post = (user, values = {}, requestOrigin = origin) => postBankNote(
    new Request(origin + '/finance/journal/bank-note', {method:'POST', headers:{Origin:requestOrigin},
      body:new URLSearchParams({bankId:row.id, signature, token, note:'Periksa <bukti>', cari:'123456', ...values})}), env, user);
  assert.equal((await post(null)).status, 403);
  assert.equal((await post(finance, {}, 'https://other.example')).status, 403);
  assert.equal((await post(finance, {note:' '})).status, 400);
  const result = await post(owner);
  assert.equal(result.status, 303);
  assert.match(result.headers.get('Location'), /cari=123456#mutasi-2026%3A12$/);
  assert.equal((await post(owner)).status, 303);
  assert.equal((await post(finance, {token:crypto.randomUUID(), note:'Sedang ditelusuri'})).status, 303);
  row.project = 'APRIL';
  saveRegister();
  assert.equal((await post(finance, {token:crypto.randomUUID()})).status, 409);

  const page = await financeJournalRoute(new Request(origin + result.headers.get('Location')), env, {user:finance});
  assert.equal(page.status, 200);
  const rendered = await page.text();
  assert.match(rendered, /Catatan pemeriksaan \(2\)/);
  assert.match(rendered, /Periksa &lt;bukti&gt;/);
  assert.match(rendered, /Sedang ditelusuri/);
  assert.match(rendered, /Versi mutasi sebelumnya/);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM finance_settings WHERE setting_key GLOB 'journal_bank_posting:*'").get().n, 0);
  db.close();
});

import {splitAdvancePlan,writeArchiveJournal} from '../src/finance-journal.mjs';
test('one cheque across two projects records both advances once without recognizing PJUM',async()=>{
 const id='2026:70',date='2026-06-11';
 const rows=['PENABULU','RESTO'].map((project,i)=>({id:id+':'+i,date,project,credit:0,debit:i?500000000:5000000000,description:'CK 496150 - UM gabungan'}));
 const projects=rows.map((p,i)=>({id:p.project,requests:[{id:'um-'+i,paid:true,number:'02',amount:p.debit,paymentDate:date,url:'https://docs.google.com/spreadsheets/d/example'+i}]}));
 const make=(r=rows,existing=[],notes=new Map())=>splitAdvancePlan(projects,r,existing,id,notes);
 const plan=make();
 assert.equal(plan.length,2);
 assert.equal(plan.reduce((s,e)=>s+e.amount,0),5500000000);
 assert.ok(plan.every(e=>e.credit==='1102 · Bank'&&e.debit==='117 · Uang muka kegiatan'&&e.splitCount===2));
 for(const change of [{project:'RESTO'},{dateIssue:true},{debit:111},{credit:200},{date:'2026-06-12'}])
   assert.deepEqual(make([{...rows[0],...change},rows[1]]),[]);
 assert.deepEqual(make(rows,plan),[]);
 assert.deepEqual(make(rows,[],new Map([[id,[{parts:[{}]}]]])),[]);
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE finance_settings(setting_key TEXT PRIMARY KEY,setting_value TEXT)');
 const raw=JSON.stringify({rows});
 db.prepare('INSERT INTO finance_settings VALUES(?,?)').run('finance_bank_history_v1',raw);
 const env={DB:{prepare:sql=>({bind:(...args)=>({run:()=>({meta:db.prepare(sql).run(...args)})})})}};
 assert.equal(await writeArchiveJournal(env,plan,raw,0,'test@example.org'),true);
 assert.equal(await writeArchiveJournal(env,plan,raw,0,'test@example.org'),false);
 assert.equal(db.prepare("SELECT COUNT(*) n FROM finance_settings WHERE setting_key GLOB 'journal_bank_posting:*'").get().n,2);
 db.close();
});

test('split archive matches bank references and WIB timestamps without admitting conflicting payments',()=>{
 const date='2026-06-11',id='2026:70',reference='00496150';
 const rows=['PENABULU','RESTO'].map((project,i)=>({project,date,id:id+':'+i,reference,description:i?'Restorasi':'CK 496150 - UM gabungan',credit:0,debit:i?500000000:5000000000}));
 const projects=rows.map((a,i)=>({id:a.project,requests:[{id:'u'+i,number:'02',amount:a.debit,paid:true,paymentReference:'496150',paymentDate:i?null:'2026-06-10T18:00:00Z',url:'/finance/advances?id='+i}]}));
 const plan=()=>splitAdvancePlan(projects,rows,[],id,new Map());
 assert.equal(plan().length,2);
 const r=projects[1].requests[0];
 r.paymentReference='496151';assert.deepEqual(plan(),[]);
 r.paymentReference=null;assert.deepEqual(plan(),[]);
 r.url='https://docs.google.com/spreadsheets/d/example-id/edit';
 rows[1].evidence=[{label:'PUM_PJUM.xlsx',url:r.url}];
 assert.equal(plan().length,2);
 r.paymentDate='2026-06-12';assert.deepEqual(plan(),[]);
 r.paymentDate=date;r.paid=false;assert.deepEqual(plan(),[]);
});

test('partner archive for forest monitoring needs matching paid UM, date and linked PUM, excluding Core Funding',()=>{
 const date='2026-06-11',id='2026:70';
 const rows=['PENABULU','RESTO'].map((project,i)=>({project,date,id:id+':'+i,reference:'00496150',description:'CK 496150 - UM Evolve dan Restorasi',credit:0,debit:i?500000000:5000000000}));
 const projects=rows.map((p,i)=>({id:i?'Aliansi Kolibri':p.project,requests:[{id:'um'+i,paid:true,number:'02',title:i?'Monitoring Restorasi Hutan Fase 1 dan Fase 2':'Evolve',amount:p.debit,paymentDate:date,url:i?'https://mail.google.com/mail/u/0/#all/example':'/finance/advances?id=p'}]}));
 const plan=()=>splitAdvancePlan(projects,rows,[],id,new Map());
 assert.deepEqual(plan(),[]);
 rows[1].evidence=[{label:'PUM_PJUM_Restorasi Fase 1 dan Fase 2 AK.xlsx',url:'https://docs.google.com/spreadsheets/d/sample/edit'}];
 assert.equal(plan()[1].project,'RESTO');assert.equal(plan()[1].archiveProject,'Aliansi Kolibri');
 const r=projects[1].requests[0];
 for(const changes of [{paid:false},{paymentDate:null},{paymentDate:'2026-06-12'},{title:'Core Funding'},{amount:1},{url:'https://docs.google.com/spreadsheets/d/unrelated/edit'}]){
   projects[1].requests=[{...r,...changes}];assert.deepEqual(plan(),[]);
 }
 projects[1].requests=[r,{...r,id:'second'}];assert.deepEqual(plan(),[]);
 projects[1].requests=[r];projects[1].id='CORE26';assert.deepEqual(plan(),[]);
});

test('check 699042 posts the verified allocation once and settles the tax payable',()=>{
 const rows=[['Penabulu Small Grants',4530000000],['Operasional Yayasan',1091320000],['APRIL Group',2733400000]]
  .map(([project,debit],i)=>({id:'2026:159:'+i,project,debit,credit:0,date:'2026-12-21',
   description:'UM Penabulu Q3 dan KPB1 dan 2 CA Cash Withdrawal 699042'}));
 const entries=cheque699042Plan(rows,[],'2026:159');
 assert.equal(entries.reduce((n,e)=>n+e.amount,0),8354720000);
 assert.deepEqual(entries.map(e=>e.debit),['117 · Uang muka kegiatan','Utang penggantian biaya','5201 · Beban kegiatan program']);
 assert.ok(entries.every(e=>e.bankId==='2026:159'&&e.credit==='1102 · Bank'));
 assert.deepEqual(cheque699042Plan(rows,entries,'2026:159'),[]);
 assert.deepEqual(cheque699042Plan(rows,[{project:'APRIL',amount:2733400000,debit:'5201 · Beban kegiatan program'}],'2026:159'),[]);
});
