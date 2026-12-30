import test from 'node:test';
import assert from 'node:assert/strict';
import {archiveCase,stamp} from '../src/um-archive-sign.mjs';
import {zipSync,unzipSync,strToU8,strFromU8} from 'fflate';
test('limit archive confirmation to known paid historical UM and exact amounts',()=>{
 const record={legacy_id:'old',status:'disbursed',number:'07/YG_PPR/12/26',total:45300000};
 assert.equal(archiveCase(record).files.length,2);
 for(const changes of [{total:1},{number:'unknown'},{legacy_id:null},{status:'submitted'}])assert.ok(!archiveCase({...record,...changes}));
});
test('archive mark preserves PJUM and financial cells and rejects repeat',()=>{
 const src=zipSync({'xl/worksheets/sheet1.xml':strToU8('<sheetData><f>SUM(J1:J3)</f>'+[29,30,31,32].map(i=>'<c r="E'+i+'" s="6"/>').join('')+'</sheetData>'),'xl/worksheets/sheet2.xml':strToU8('<sheetData></sheetData>'),'xl/media/logo.png':new Uint8Array([1,2])});
 const args=[{header:28},{role:'approve',email:'test@example.org',at:'2026-12-31T01:00:00Z'}];
 const out=stamp(src,...args),files=unzipSync(out);
 assert.ok(strFromU8(files['xl/worksheets/sheet1.xml']).includes('<f>SUM(J1:J3)</f>'));
 assert.match(strFromU8(files['xl/worksheets/sheet2.xml']),/08:00:00 WIB/);
 assert.deepEqual(files['xl/media/logo.png'],new Uint8Array([1,2]));
 assert.throws(()=>stamp(out,...args));
});
test('Drive metadata provides the update precondition when media has no ETag',async()=>{
 const {readDrive}=await import('../src/um-archive-sign.mjs');
 const read=(tag,content,canEdit=true)=>readDrive('test',{},async url=>url.includes('alt=media')?
  new Response(content):Response.json({id:'test',size:'3',trashed:false,capabilities:{canEdit},
   sha256Checksum:'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'},{headers:tag?{etag:tag}:{}}));
 assert.equal((await read('"v1"','abc')).tag,'"v1"');
 await assert.rejects(read('"v1"','xyz'));
 await assert.rejects(read(null,'abc'));
 await assert.rejects(read('"v1"','abc',false));
});

test('missing HTTP ETag uses matching Drive resource revision only',async()=>{
 const {readDrive}=await import('../src/um-archive-sign.mjs');
 const info={id:'test',headRevisionId:'abc1',md5Checksum:'900150983cd24fb0d6963f7d28e17f72',size:'3',fileSize:'3'};
 const read=changes=>readDrive('test',{},async url=>url.includes('alt=media')?new Response('abc'):
  Response.json(url.includes('/v2/')?{...info,etag:'"file1"',...changes}:info));
 const file=await read({});
 assert.equal(file.tag,'"file1"');
 assert.equal(file.api,'v2');
 for(const changes of [{id:'other'},{headRevisionId:'new'},{fileSize:'4'},{etag:null},{md5Checksum:'different'},{labels:{trashed:true}}])await assert.rejects(read(changes));
});
