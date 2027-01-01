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

const paired=readFileSync(new URL('../finance-ui/paired-finance.js',import.meta.url),'utf8');
const sync=source.slice(source.indexOf('function normalizeUmSnapshot('),source.indexOf('async function saveUm('));
const sample={id:'core',paid:true,amount:100,reports:[]};
const snapshot=(...requests)=>({projects:[{id:'A',requests}]});
test('dashboard and queue use identical snapshot validation and archive buckets',()=>{
 assert.ok(paired.includes(sync.split('let syncVersion')[0].trim()));
 for(const name of ['reportingBucket','awaitingApproval']){
  const fn=paired.split('export function '+name)[1].split('export function')[0].trim();
  assert.ok(source.includes('function '+name+fn));
 }
});
test('archive repeats, conflicts, and same number in another project',()=>{
 const normalize=runInNewContext(sync.split('let syncVersion')[0]+'normalizeUmSnapshot');
 const data=snapshot(sample,sample);
 data.projects.push({id:'B',requests:[sample]});
 assert.equal(normalize(data).projects.flatMap(p=>p.requests).length,2);
 assert.throws(()=>normalize(snapshot(sample,{...sample,amount:200})));
 assert.throws(()=>normalize({projects:[]}));
});
test('refresh preserves dirty form and last good snapshot, recovers and ignores old response',async()=>{
 let data=snapshot(sample),renders=0,choices=0,listener;
 const context={me:{dashboard:true},busy:false,dirty:true,document:{hidden:false,addEventListener(){}},
 window:{addEventListener(){}},setInterval(){},BroadcastChannel:class{set onmessage(f){listener=f}},
 AbortSignal,request:async()=>[{id:'u'},{id:'u'}],fetch:async()=>({ok:true,json:async()=>data}),
 refreshPjumChoices(){choices++},renderSubmittedPjum(){renders++},list(){},queueMicrotask};
 const api=runInNewContext('let rows,integratedPjum,integratedAdvances=[],pjumArchive;'+sync+
  ';syncWarning=()=>{};({refresh:()=>reload(true),count:()=>[rows.length,integratedAdvances.length],value:()=>integratedAdvances[0].request.amount})',context);
 await listener();
 assert.equal(api.count().join(','),'1,1');
 data=snapshot();await listener();assert.equal(api.value(),100);
 data=snapshot({...sample,amount:200});await listener();await listener();
 assert.equal(renders,2);assert.equal(choices,0);
 let release;const original=context.fetch;
 context.fetch=()=>new Promise(resolve=>{release=resolve});
 const slow=api.refresh();context.fetch=original;data=snapshot({...sample,amount:300});
 await api.refresh();release({ok:true,json:async()=>snapshot(sample)});await slow;
 assert.equal(api.value(),300);
});

test('2025 reconciled UM match Indonesian dates once and leave source rows intact',()=>{
 const normalize=runInNewContext(sync.split('let syncVersion')[0]+'normalizeUmSnapshot');
 const make=(id,number,title,date,amount)=>({id,number,title,date,amount,unaccounted:amount,paid:true,submitter:'Riandra Hamdani',reports:[]});
 const a=make('a','Corefund','Core Funding & Servis Laptop','8 Apr 2025',8810800000);
 const b=make('b','BPDP','Workshop Agroforestri Kopi Siak & Bengkalis','12 Des 2025',19600000000);
 const result=normalize(snapshot(a,b,a)).projects[0].requests;
 assert.equal(result.length,2);
 assert.equal(result.reduce((sum,r)=>sum+r.reported,0),28410800000);
 assert.ok(result.every(r=>r.archiveMatch&&r.unaccounted===0));
 assert.equal(a.unaccounted,8810800000);
 for(const change of [{date:'8 Apr 2026'},{date:'9 Apr 2025'},{draft:1},{reports:[{id:'existing'}]},{title:'Other'}])
  assert.ok(!normalize(snapshot({...a,...change})).projects[0].requests[0].archiveMatch);
});
