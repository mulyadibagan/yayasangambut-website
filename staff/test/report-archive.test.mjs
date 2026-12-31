import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {zipSync,strToU8} from 'fflate';
import {createHash} from 'node:crypto';
import {claimCopy,reportName,syncClaims} from '../src/report-archive.mjs';
import {readAdvanceWorkbook} from '../src/pjum-excel.mjs';
const raw=zipSync({
 'xl/workbook.xml':strToU8('<workbook><sheets><sheet name="KPB" r:id="r1"/></sheets></workbook>'),
 'xl/_rels/workbook.xml.rels':strToU8('<Relationships><Relationship Id="r1" Target="worksheets/sheet1.xml"/></Relationships>'),
 'xl/worksheets/sheet1.xml':strToU8('<worksheet><sheetData><row r="9"><c r="A9" t="inlineStr"><is><t>No. KPB</t></is></c><c r="B9" s="2"/><c r="C9"><v>56000000</v></c></row></sheetData></worksheet>')
});
test('Report uses its own number and KPB preserves uploaded amounts',()=>{
 assert.equal(reportName('01/YG_JPIK-GCI-2027/12/2026'),'PJUM_01_YG_JPIK-GCI-2027_12_2026.xlsx');
 const out=claimCopy(raw,7),book=readAdvanceWorkbook(out),cells=book.readSheet(book.sheets[0]);
 assert.equal(cells.get('B9'),': KPB 7');
 assert.equal(cells.get('C9'),'56000000');
 assert.deepEqual(out,claimCopy(raw,7));
 assert.equal(claimCopy(out,7),out);
});
test('KPB retry after interrupted upload reserves only two Drive IDs and skips old claims',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE finance_settings(setting_key TEXT PRIMARY KEY, setting_value TEXT);CREATE TABLE yg_expense_claims(id INTEGER PRIMARY KEY,claim_number INTEGER,attachments TEXT);INSERT INTO yg_expense_claims VALUES(1,1,'{}')");
 db.prepare('INSERT INTO yg_expense_claims VALUES(2,2,?)').run(JSON.stringify({workbook:{archiveV1:true,key:'w',mime:'xlsx'},receipts:{key:'r',mime:'pdf'}}));
 db.exec("ALTER TABLE yg_expense_claims ADD COLUMN submitted_at TEXT DEFAULT '2026-12-01'");
 const env={FINANCE_DRIVE_FOLDER_ID:'root',DB:{prepare(sql){return {bind(...a){const s=db.prepare(sql);return {run:()=>s.run(...a),first:()=>s.get(...a),all:()=>({results:s.all(...a)})};}};}},MEDIA:{get:k=>new Response(k==='w'?raw:'PDF')}};
 let reservations=0,uploads=0;
 const map=new Map(),deps={driveAccess:async()=>({access:'test'}),validFolder:async()=>{},fetch:async path=>{
 const meta=map.get(path.split('/').pop().split('?')[0]);return meta?Response.json(meta):new Response(null,{status:404});
 },google:async(_,path,options)=>{
 if(path.includes('generateIds')){reservations++;return {ids:['a','b']};}
 const data=JSON.parse((await options.body.text()).split('\r\n')[3]);
 map.set(data.id,{...data,md5Checksum:createHash('md5').update(data.id==='a'?claimCopy(raw,2):'PDF').digest('hex')});
 if(++uploads===1)throw Error('Interrupted');
 }};
 await syncClaims(env,null,deps);
 db.exec("UPDATE finance_settings SET setting_value=json_remove(setting_value,'$.retry')");
 await syncClaims(env,null,deps);await syncClaims(env,null,deps);
 assert.deepEqual([reservations,uploads,map.get('a').name,map.get('b').name],[1,2,'KPB_2.xlsx','KPB_2_Kuitansi.pdf']);
 assert.ok(JSON.parse(db.prepare('SELECT setting_value FROM finance_settings').get().setting_value).done);
});
