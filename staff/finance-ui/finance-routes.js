import {aprilRoute} from './project-order.js';
// Preserve the archive's own selection handlers and state.
const routes=new Map([
 ['#ringkasan','Ringkasan'],['#kas-proyek','Arus Kas Proyek'],
 ['#status-um','UM & PJUM'],['#gaji-tim','Gaji Tim'],
 ['#riwayat-mutasi','Mutasi Rekening'],['#arsip-transaksi','Arsip Transaksi']
]);
export function connectArchive(doc,win){
 const bar=doc.querySelector('.yg-finance-tools');
 const nav=doc.querySelector('.archive-sidebar > nav');
 if(!nav||!bar)return;
 const buttons=Array.from(nav.querySelectorAll('button'));
 const byLabel=new Map(buttons.map(b=>[b.textContent.trim().replace(/\s+/g,' '),b]));
 const targets=new Map(Array.from(routes,([hash,label])=>[hash,byLabel.get(label)]));
 const links=Array.from(bar.querySelectorAll('a[href^="/finance/#"]'));
 const bank=bar.querySelector('a[href="/finance/bank"]');
 const hashOf=a=>a.getAttribute('href').slice('/finance/'.length);
 if(buttons.length!==routes.size||nav.querySelector('a,input,select,[role=link]')||
    [...targets].some(([hash,b])=>!b||b.disabled||(!links.some(a=>hashOf(a)===hash)&&!(hash==='#riwayat-mutasi'&&bank))))return;
 function sync(){
  for(const a of links){
   if(targets.get(hashOf(a))?.getAttribute('aria-current')==='page')a.setAttribute('aria-current','page');
   else a.removeAttribute('aria-current');
  }
 }
 function show(hash){
  if(hash==='#riwayat-mutasi'&&bank){
   win.location.replace(bank.getAttribute('href'));
   return;
  }
  const b=targets.get(hash===aprilRoute?'#kas-proyek':hash);
  if(!b)return;
  if(b.getAttribute('aria-current')!=='page')b.click();
  win.requestAnimationFrame(()=>{
   sync();
   if(hash==='#ringkasan')win.scrollTo?.(0,0);else doc.querySelector('.archive-workspace')?.scrollIntoView?.({block:'start'});
  });
 }
 const open=()=>show(win.location.hash||'#ringkasan');
 function repeat(event){
  const a=event.target.closest('a');
  if(!links.includes(a)||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey)return;
  if(hashOf(a)===win.location.hash){event.preventDefault();show(win.location.hash);}
 }
 const observer=new win.MutationObserver(sync);
 observer.observe(nav,{subtree:true,attributes:true,attributeFilter:['aria-current']});
 win.addEventListener('hashchange',open);
 bar.addEventListener('click',repeat);
 sync();
 if(win.location.hash)show(win.location.hash);
 nav.setAttribute('data-unified','true');
 return ()=>{
  observer.disconnect();
  nav.removeAttribute('data-unified');
  win.removeEventListener('hashchange',open);
  bar.removeEventListener('click',repeat);
  for(const a of links)a.removeAttribute('aria-current');
 };
}
