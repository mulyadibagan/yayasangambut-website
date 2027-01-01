import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,writeFileSync,rmSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {aprilProjectCashRoute} from '../src/april-project-cash.mjs';

test('APRIL cards and transaction references fit phone and desktop widths',()=>{
 const tx=(id,amount)=>({id,project:'APRIL',funding:'activities',date:'2026-11-25',credit:Math.max(amount*100,0),debit:Math.max(-amount*100,0),description:amount>0?'RIAU ANDALAN PULP':'UM 01/YG-APRDYN/11/2026'});
 const history={rows:[tx('1',75000000),tx('2',-27200000)]};
 const budget={activities:[],periodStart:'2026-10-01',periodEnd:'2026-12-31',periodTotal:178525000};
 const um={seq:1,created_at:'2026-11-22',paid_date:'2026-11-25',total:27200000,status:'disbursed',payload:JSON.stringify({project_id:'APRIL',activity:'Penguatan kelembagaan dan pengembangan local champions <contoh>'})};
 const claim={claim_number:2,status:'submitted',amount:27334000,allocation:'APRIL Dayun',title:'Kegiatan'};
 const db={prepare:sql=>({all:()=>{assert.match(sql,/journal_bank_posting/);return {results:[]}},bind:key=>({first:()=>key==='pku_statement_v1'?{setting_value:JSON.stringify({rows:[]})}:sql.includes("yg_project_budgets")?{payload:JSON.stringify(budget)}:sql.includes("yg_april_activity_claims")?{payload:JSON.stringify({items:[{code:"1",amount:27334000}]})}:{setting_value:JSON.stringify(history)}})}),batch:()=>[{results:[um]},{results:[claim]},{results:[]}]};
 return check(db);
});
async function check(db){
 const response=await aprilProjectCashRoute(new Request('https://staff.yayasangambut.org/finance/projects/april/cash'),{DB:db},{email:'rafimerbamas@yayasangambut.org'});
 const html=await response.text();
 assert.match(html,/47\.800\.000/);assert.match(html,/20\.466\.000/);
 assert.match(html,/&lt;contoh&gt;/);assert.match(html,/KPB 2/);
 const chrome=['/usr/bin/google-chrome','/usr/bin/chromium-browser','/usr/lib/chromium/chromium'].find(existsSync);
 if(!chrome&&!process.env.GITHUB_ACTIONS)return;
 assert.ok(chrome,'Chrome required for layout checks in CI');
 const css=['advances','april-project-cash'].map(name=>readFileSync(new URL('../public/'+name+'.css',import.meta.url),'utf8')).join('\n');
 const page=html.replace(/<link[^>]+>/g,'').replace('</head>','<style>'+css+'</style></head>');
 const dir=mkdtempSync(join(tmpdir(),'april-layout-'));
 try{
 const file=join(dir,'test.html');
 writeFileSync(file,`<!doctype html><body><script>
 const widths=[320,360,375,390,430,640,768,851,1024,1366];
 for(const width of widths){
   const frame=document.createElement('iframe');
   frame.width=width;frame.height=850;frame.srcdoc=${JSON.stringify(page)};
   document.body.append(frame);
 }
 window.onload=()=>{
   const errors=[];
   for(const f of document.querySelectorAll('iframe')){
     const d=f.contentDocument;
     if(!d.querySelector('tbody td')||d.documentElement.scrollWidth>d.documentElement.clientWidth)errors.push(f.width+' page');
     for(const el of d.querySelectorAll('header,main,article,section,table,tbody,tr,td,strong,dd,small')){
       if(!el.closest('thead')&&el.clientWidth&&el.scrollWidth>el.clientWidth+1)errors.push(f.width+' '+el.tagName);
     }
     if(f.width<641&&f.contentWindow.getComputedStyle(d.querySelector('td')).display!=='grid')errors.push(f.width+' cards');
   }
   document.body.textContent=errors.length?errors.join(','):'layout-ok';
 };
 </script>`);
 const output=execFileSync(chrome,['--headless','--disable-gpu','--no-sandbox','--disable-dev-shm-usage','--user-data-dir='+dir+'/profile','--dump-dom','file://'+file],{encoding:'utf8',timeout:30000,stdio:['ignore','pipe','pipe']});
 assert.ok(output.includes('<body>layout-ok</body>'),output.slice(-350));
 }finally{rmSync(dir,{recursive:true,force:true});}
}
