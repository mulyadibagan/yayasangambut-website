import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseHTML} from 'linkedom';
import {parse} from '@babel/parser';
import {financeRail,financeScreen} from '../src/finance-screen.mjs';
import {sections,activeRoute} from '../finance-ui/finance-menu.js';

const host='https://finance.yayasangambut.org';
test('One destination per item, unique current page, no reflected parameters',()=>{
 const paths=sections.flatMap(([,items])=>items.map(([path])=>path));
 assert.equal(new Set(paths).size,paths.length);
 for(const path of paths.filter(path=>!path.startsWith('/#'))){
  const url=new URL('/finance'+path,host);
  url.searchParams.set('q','injected-value');
  const markup=financeRail(url);
  assert.ok(!markup.includes('injected-value'));
  const {document}=parseHTML(markup);
  assert.equal(document.querySelectorAll('a[aria-current=page]').length,1,path);
  assert.equal(document.querySelector('a[aria-current=page]').getAttribute('href'),'/finance'+path);
 }
 assert.equal(activeRoute('/finance/journal','?view=rekonsiliasi'),'/journal?view=rekonsiliasi-bank');
});
test('Limited roles keep their own menu. Writes, receipts, API, export and print bypass styling',async t=>{
 const response=new Response('ok',{headers:{'content-type':'text/html'}});
 let nav=0,styles=0;
 const original=globalThis.HTMLRewriter;
 t.after(()=>{if(original)globalThis.HTMLRewriter=original;else delete globalThis.HTMLRewriter});
 globalThis.HTMLRewriter=class{
  on(tag,handler){handler.element({setAttribute(){},prepend(){nav++},append(){styles++}});return this}
  transform(r){return r}
 };
 const admin={role:'admin',email:'mulyadi@yayasangambut.org'};
 for(const path of ['/advances/api','/donations/receipt/1','/journal?print=1','/journal?export=csv','/payroll/review/1','/']){
  await financeScreen(new Request(host+'/finance'+path),admin,response);
 }
 await financeScreen(new Request(host+'/finance/journal',{method:'POST'}),admin,response);
 assert.equal(styles,0);
 const request=new Request(host+'/finance/advances');
 await financeScreen(request,{email:'zamharier@yayasangambut.org'},response);
 assert.equal(styles,1);assert.equal(nav,0);
 await financeScreen(request,admin,response);
 assert.equal(styles,2);assert.equal(nav,1);
});
test('All client screen components compile as TSX',()=>{
 for(const name of ['finance-navigation','donation-balance-summary','disbursement','project-positions']){
  const src=readFileSync(new URL('../finance-ui/'+name+'.tsx',import.meta.url),'utf8');
  parse(src,{sourceType:'module',plugins:['typescript','jsx']});
 }
});

test('Controls and attachment list expose one document shell for the shared navigation',()=>{
 const paths=sections.flatMap(([,items])=>items.map(([path])=>'/finance'+path));
 for(const name of ['finance-controls','finance-archive-download']){
  const src=readFileSync(new URL('../src/'+name+'.mjs',import.meta.url),'utf8');
  const html=src.match(/<!doctype html>[^]*?<\/html>/i)[0];
  assert.match(html,/<head>[^]*<\/head><body><main/);
  assert.match(html,/<\/main><\/body><\/html>/);
  assert.doesNotMatch(html,/yg-rail|<a href="\/finance\/journal">Jurnal<\/a> ·/);
  const {document}=parseHTML(html.replace('<body>','<body>'+financeRail(new URL('/finance/controls',host))));
  assert.equal(document.querySelectorAll('nav.yg-rail').length,1);
  assert.deepEqual(Array.from(document.querySelectorAll('#yg-nav-items a'),a=>a.getAttribute('href')),paths);
  assert.equal(document.querySelector('[aria-current=page]').textContent,'Kontrol pembukuan');
 }
});
