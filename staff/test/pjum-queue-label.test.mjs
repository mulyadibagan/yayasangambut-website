import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../public/advances.js',import.meta.url),'utf8');
const start=source.indexOf('function pjumQueueLabel(');
const end=source.indexOf(';',source.indexOf('const pjumProcessStatuses=',start));
const label=runInNewContext(source.slice(start,end+1)+'\npjumQueueLabel');
const pending={id:'a',status:'disbursed'};
for(const [name,records,expected,links=[]] of [
 ['empty',['closed','cancelled'],'Antrean PJUM (0)'],
 ['unreported',[pending,{...pending,id:'b'}],'Menunggu laporan PJUM (2)'],
 ['review',['pjum_submitted','pjum_checked','settlement'],'PJUM dalam proses (3)'],
 ['mixed',[pending,'pjum_returned','pjum_draft','closed'],'Menunggu laporan PJUM (2, termasuk 1 draf) · Dalam proses (1)'],
 ['archive and draft',[pending,{id:'b',status:'disbursed'},'pjum_draft',{legacy_id:'core',status:'disbursed'}],'Menunggu laporan PJUM (4, termasuk 1 draf)'],
 ['mail',[pending],'PJUM dalam proses (1)',['UM-WORKFLOW-a']],
 ['legacy',[{...pending,legacy_id:'old'}],'PJUM dalam proses (1)',['old']]
])test('PJUM queue '+name,()=>assert.equal(label(records.map(x=>typeof x==='string'?{status:x}:x),new Set(links)),expected));
