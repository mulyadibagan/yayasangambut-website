import test from 'node:test';
import assert from 'node:assert/strict';
import {projectDocumentSummary} from '../src/project-document-count.mjs';
test('one linked movement per project, no file details or extra cash',()=>{
 const rows=Array.from({length:13},(_,i)=>({id:'2026:'+i,links:[{url:'https://example.org/'+i}]}));
 rows[0].links.push(rows[0].links[0]);
 const summary=()=>projectDocumentSummary({rows,fundHistory:[1],key:'SPMCLS',balance:0});
 assert.deepEqual(summary(),{key:'SPMCLS',balance:0,movements:13,linked:13});
 rows[12].links=[];
 rows.push(rows[0]);
 assert.equal(summary().linked,12);
 assert.equal(summary().movements,13);
});

import {isDayunNotice} from '../src/project-document-count.mjs';
test('Dayun notification requires exact mail, paid advance and matching submitted report',()=>{
 const copy={id:'MAIL-1A255B0DAEA0414F',amount:162680000,sourceEmailId:'1a2abdd95d957312'};
 const um={workflowPaid:true,project:'APRIL',amount:copy.amount,workflowId:'0438be4b-74b2-4aa8-8a65-1b36a6772840',documentNumber:'03/YG-APRDYN/12/2026'};
 const target={...um,actualAmount:um.amount,submissionVerified:true};
 const check=(c={},u={},r={})=>isDayunNotice({...copy,...c},{...um,...u},{...target,...r},x=>x);
 assert.ok(check());
 assert.ok(!check({sourceEmailId:'different'}));
 assert.ok(!check({amount:0}));
 assert.ok(!check({},{workflowPaid:false}));
 assert.ok(!check({},{},{submissionVerified:false}));
 assert.ok(!check({},{},{workflowId:'other'}));
});
