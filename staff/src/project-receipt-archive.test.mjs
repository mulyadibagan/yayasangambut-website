import {test} from 'node:test';
import assert from 'node:assert/strict';
import {matchArchive} from './project-receipt-archive.mjs';

const doc={url:'https://docs.google.com/example',name:'Test',links:[],items:[[3,'','A',10,'1'],[4,'','B',20,'1'],[5,'','C',5,'']]};
const record=['X','A','PJUM',35,[doc]];
const proof={label:'PJUM',url:'',amount:3500};
const make=()=>[{code:'A',proofs:[{...proof}]}];

test('archive groups same receipt within one report and keeps missing numbers explicit',()=>{
 const rows=make(),p=rows[0].proofs[0];
 assert(matchArchive(rows,'X',[record]));
 assert(matchArchive(rows,'X',[record]));
 assert.deepEqual(p.archive[0].groups.map(g=>[g.no,g.lines.length]),[['1',2],['',1]]);
 delete p.archive;
 assert.deepEqual(rows,make());
});
test('archive never guesses on duplicate, mismatched, or out of scope evidence',()=>{
 for(const data of [[record,record],[['X','A','PJUM',35,[{...doc,items:doc.items.slice(1)}]]],[['Y',...record.slice(1)]]]){
  const rows=make();
  matchArchive(rows,'X',data);
  assert.deepEqual(rows,make());
 }
 const rows=make().concat(make());
 matchArchive(rows,'X',[record]);
 assert.deepEqual(rows,make().concat(make()));
});
