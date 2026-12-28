import {test} from 'node:test';
import assert from 'node:assert/strict';

import {parseHTML} from 'linkedom';
import {sections} from '../finance-ui/finance-menu.js';
import {connectArchive} from '../finance-ui/finance-routes.js';

const routes=sections.flatMap(([,items])=>items.map(([href])=>'/finance'+href));
const links=routes.map(href=>'<a href="'+href+'">Menu</a>').join('');
const labels=['Ringkasan','Arus Kas Proyek','UM &amp; PJUM','Gaji Tim','Mutasi Rekening','Arsip Transaksi'];
function fixture(extra=''){
 const {window,document}=parseHTML('<nav class="yg-finance-tools">'+links+'</nav><div class="archive-sidebar"><nav>'+labels.map(l=>'<button>'+l+'</button>').join('')+extra+'</nav></div>');
 const win={location:{hash:'#kas-proyek'},MutationObserver:window.MutationObserver,requestAnimationFrame:f=>f(),addEventListener:window.addEventListener.bind(window),removeEventListener:window.removeEventListener.bind(window)};
 const nav=document.querySelector('.archive-sidebar nav');
 const clicks=[];
 Array.from(nav.querySelectorAll('button')).forEach((b,i)=>b.onclick=()=>{
  nav.querySelector('[aria-current]')?.removeAttribute('aria-current');b.setAttribute('aria-current','page');clicks.push(i);
 });
 return {nav,clicks,win,window,document};
}
test('one menu, dashboard destinations, no repeated activation and reversible cleanup',()=>{
 const {nav,clicks,win,window,document}=fixture();
 const cleanup=connectArchive(document,win);
 assert.equal(nav.dataset.unified,'true');
 for(const key of ['kas-proyek','status-um','gaji-tim','arsip-transaksi','ringkasan']){
  win.location.hash='#'+key;
  window.dispatchEvent(new window.Event('hashchange'));
  assert.equal(document.querySelector('a[aria-current]')?.getAttribute('href'),'/finance/#'+key);
 }
 assert.deepEqual(clicks,[1,2,3,5,0]);
 cleanup();assert.equal(nav.hasAttribute('data-unified'),false);
});
test('leave restricted or unfamiliar menus available',()=>{
 for(const extra of ['<button>Baru</button>','<a href="/">Lain</a>','']){
  const {nav,win,document}=fixture(extra);
  if(!extra)nav.querySelector('button').remove();
  assert.equal(connectArchive(document,win),undefined);
  assert.equal(nav.hasAttribute('data-unified'),false);
 }
});


test('APRIL opens the existing cash menu once',()=>{
 const {win,document,clicks,window}=fixture();
 win.location.hash='#kas-proyek-april';
 const cleanup=connectArchive(document,win);
 window.dispatchEvent(new window.Event('hashchange'));
 assert.deepEqual(clicks,[1]);
 assert.equal(document.querySelector('.yg-finance-tools [aria-current]')?.getAttribute('href'),'/finance/#kas-proyek');
 cleanup();
});

test('direct salary link activates once, legacy bank URL opens the single register',()=>{
 const {nav,win,document,window,clicks}=fixture();
 win.location.hash='#gaji-tim';
 const destinations=[];
 win.location.replace=url=>destinations.push(url);
 const cleanup=connectArchive(document,win);
 assert.equal(nav.dataset.unified,'true');
 assert.deepEqual(clicks,[3]);
 win.location.hash='#riwayat-mutasi';
 window.dispatchEvent(new window.Event('hashchange'));
 assert.deepEqual(destinations,['/finance/bank']);
 assert.deepEqual(clicks,[3]);
 cleanup();
});
test('missing equivalent destination keeps the fallback visible',()=>{
 const {nav,win,document}=fixture();
 document.querySelector('a[href="/finance/bank"]').remove();
 assert.equal(connectArchive(document,win),undefined);
 assert.equal(nav.hasAttribute('data-unified'),false);
});
