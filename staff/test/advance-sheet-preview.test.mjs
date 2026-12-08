import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {strToU8,zipSync} from 'fflate';
import {advanceExcel} from '../src/advance-excel.mjs';
import {advanceSheetPreview} from '../src/advance-sheet-preview.mjs';

test('renders the generated UM worksheet as inline HTML with a print control',async()=>{
 const template=readFileSync(new URL('../public/um-template-yg.xlsx',import.meta.url));
 const bytes=advanceExcel(template,{
  number:'UM-001',creator_name:'Pengaju',creator_email:'staff@example.org',status:'draft',
  created_at:'2026-12-08',version:1,total:1000,
  payload:{project:'APRIL',activity:'Dana jasa',items:[
   {description:'<script>Biaya</script>',rate:1000,quantity:1,times:1,days:1,unit:'bulan',subtotal:1000}
  ]}
 });
 const response=advanceSheetPreview(bytes,'um','UM-001.xlsx');
 assert.match(response.headers.get('content-type'),/^text\/html/);
 assert.equal(response.headers.get('content-disposition'),null);
 const page=await response.text();
 assert.match(page,/Pratinjau Excel UM/);
 assert.match(page,/Cetak UM/);
 assert.match(page,/data:image\/png;base64,/);
 assert.match(page,/&lt;script&gt;Biaya&lt;\/script&gt;/);
 assert.match(page,/TOTAL PENGAJUAN UANG MUKA/);
});

test('PJUM preview uses the PJUM sheet when a workbook also contains PUM',async()=>{
 const workbook=zipSync(Object.fromEntries(Object.entries({
  'xl/workbook.xml':'<workbook><sheet name="PUM" r:id="rId1"/><sheet name="PJUM" r:id="rId2"/></workbook>',
  'xl/_rels/workbook.xml.rels':'<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>',
  'xl/worksheets/sheet1.xml':'<worksheet><c r="A1" t="inlineStr"><is><t>Data uang muka</t></is></c></worksheet>',
  'xl/worksheets/sheet2.xml':'<worksheet><c r="A1" t="inlineStr"><is><t>Data realisasi</t></is></c></worksheet>'
 }).map(([key,value])=>[key,strToU8(value)])));
 const page=await advanceSheetPreview(workbook,'pjum','laporan.xlsx').text();
 assert.match(page,/Cetak PJUM/);
 assert.match(page,/Data realisasi/);
 assert.doesNotMatch(page,/Data uang muka/);
});
