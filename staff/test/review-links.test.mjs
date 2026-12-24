import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {reviewLinks} from '../src/review-links.mjs';
for(const mail of [true,false])test('Bound legacy link, read only: '+(mail?'mail':'sheet'),()=>{
 const id=mail?'0123456789abcdef':'synthetic_document_12345';
 const url=mail?'https://drive.google.com/file/d/'+id+'/view':'https://docs.google.com/spreadsheets/d/'+id+'/edit';
 const text=(mail?'Telaah bukti 24 Des 2026 · ':'SPM-CLS 03/YG_SPMCLS/08/2026. ')+url;
 const note=Object.freeze({bankId:'test',text,signature:'sig',at:'2026-12-24'});
 const set=new Set([createHash('sha256').update('test|'+id).digest('hex')]);
 const read=(n,owner=true)=>reviewLinks(n,'sig',owner,set);
 const result=read(note);
 assert.equal(mail?result.text.split(' ').at(-1):result.sheet,mail?'https://mail.google.com/mail/u/0/#all/'+id:url);
 assert.deepEqual(read({...note,text:result.text}),result);
 assert.deepEqual(read(note,false),{text});
 assert.deepEqual(reviewLinks(note,'sig',true),{text});
 for(const change of [{signature:'old'},{at:''},{bankId:'other'},{text:text+'x'},{text:'other '+text}])
  assert.deepEqual(read({...note,...change}),{text:change.text??text});
});
