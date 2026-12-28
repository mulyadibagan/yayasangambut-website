(()=>{
 if(document.documentElement.dataset.ygLists)return;
 document.documentElement.dataset.ygLists='1';
 const all=(el,s)=>Array.from(el.querySelectorAll(s));
 const bars=new Map(), seen=new WeakSet();
 const make=(tag,label)=>{
  const el=document.createElement(tag);
  if(label)el.textContent=label;
  if(tag==='button')el.type='button';
  return el;
 };
 function dateKey(text){
  const matches=Array.from(text.matchAll(/(\d{4})-(\d{2})-(\d{2})|(\d{1,2}) (Jan|Feb|Mar|Apr|Mei|Jun|Jul|Agu|Ags|Sep|Okt|Nov|Des) (\d{4})/gi));
  const m=matches.at(-1);
  if(!m)return 0;
  if(m[1])return Number(m[1]+m[2]+m[3]);
  const month='jan feb mar apr mei jun jul agu sep okt nov des'.split(' ').indexOf(m[5].toLowerCase().replace('ags','agu'))+1;
  return Number(m[6])*10000+month*100+Number(m[4]);
 }
 function paging(host,anchor,rows){
  let record=bars.get(host);
  if(!record&&rows.length<=25)return;
  if(record&&record.rows.length===rows.length&&record.rows.every((r,i)=>r===rows[i])){
   if(record.search.value||host.closest('.bank-list'))record.draw();
   return;
  }
  if(record){record.rows=rows;record.page=0;record.draw();return}
  const bar=make('div'),search=make('input'),size=make('select'),count=make('span');
  bar.className='yg-pages';
  search.type='search';search.placeholder='Cari di daftar ini';
  search.setAttribute('aria-label',search.placeholder);
  size.setAttribute('aria-label','Jumlah baris per halaman');
  for(const n of [25,50,100,0]){
   const opt=make('option',n?n+' baris':'Semua');opt.value=String(n);size.append(opt);
  }
  count.setAttribute('aria-live','polite');
  const prev=make('button','Sebelumnya'),next=make('button','Berikutnya');
  // The bank page owns its search and export filter.
  if(!host.closest('.bank-list'))bar.append(search);
  bar.append(size,count,prev,next);
  anchor.before(bar);
  function draw(){
   const term=search.value.trim().toLowerCase();
   const matched=record.rows.filter(row=>!term||row.textContent.toLowerCase().includes(term));
   const n=Number(size.value)||matched.length||1;
   record.page=Math.max(0,Math.min(record.page,Math.ceil(matched.length/n)-1));
   const start=record.page*n,visible=new Set(matched.slice(start,start+n));
   for(const row of record.rows){
    row.classList.toggle('yg-off-page',!visible.has(row));
    if(row.matches('.mb-row')&&row.nextElementSibling?.matches('tr:not(.mb-row)'))
     row.nextElementSibling.classList.toggle('yg-off-page',!visible.has(row));
   }
   const message=matched.length?(start+1)+'–'+(start+visible.size)+' dari '+matched.length:'Tidak ditemukan';
   if(count.textContent!==message)count.textContent=message;
   prev.disabled=start===0;next.disabled=start+n>=matched.length;
  }
  record={bar,search,rows,page:0,draw};bars.set(host,record);
  search.oninput=size.onchange=()=>{record.page=0;draw()};
  prev.onclick=()=>{record.page--;draw()};next.onclick=()=>{record.page++;draw()};
  draw();
 }
 function refresh(){
  for(const [host,r] of bars)if(!host.isConnected){r.bar.remove();bars.delete(host)}
  for(const table of all(document,'main table,body[data-yg-screen="journal/pekanbaru"] table')){
   if(table.closest('dialog,form,#opening-table')||!table.tHead)continue;
   const labels=Array.from(table.tHead.rows[0]?.cells||[],c=>c.textContent.trim());
   const kind=labels.slice(0,2).join('|');
   const ledger=kind==='Tanggal|Jurnal', journal=kind==='Tanggal transaksi|Nomor jurnal';
   const bank=table.closest('.bank-list');
   if(!bank&&labels.length>=3&&!table.querySelector('input:not([type=hidden]),select,textarea')){
    table.classList.add('yg-mobile-records');
    for(const body of table.tBodies)for(const row of body.rows){
     if(row.cells.length!==labels.length||seen.has(row))continue;
     seen.add(row);
     Array.from(row.cells).forEach((c,i)=>c.dataset.caption=labels[i]);
    }
   }
   if(table.tBodies.length!==1)continue;
   const body=table.tBodies[0];
   if(!seen.has(body)&&(ledger||journal)){
    seen.add(body);
    const lines=Array.from(body.rows).filter(r=>r.cells.length===labels.length);
    // Running balances already belong to each rendered row. Never recompute them.
    if(ledger)lines.reverse();
    else lines.sort((a,b)=>dateKey(b.cells[0].textContent)-dateKey(a.cells[0].textContent));
    for(const line of lines)body.append(line);
    const account=ledger&&table.closest('details');
    if(account&&!location.hash){
     account.classList.add('yg-ledger');
     const group=account.parentElement;
     if(group.querySelector('details:has(> .table-wrap table)')!==account)account.open=false;
    }
   }
   if(!ledger&&!journal&&!bank&&!table.closest('.history-scroll,main.controls,.controls')&&kind!=='Tanggal|Mutasi, proyek, dan bukti')continue;
   const rows=Array.from(body.rows).filter(r=>bank?r.matches('.mb-row'):r.cells.length===labels.length);
   const container=table.parentElement;
   paging(body,container.matches('.table-wrap,.history-scroll,.bank-list')?container:table,rows);
  }
  for(const list of all(document,'.document-archive,.pjum-register-group')){
   const cards=list.matches('.document-archive')?all(list,':scope > div:not(.yg-pages)'):all(list,':scope > .pjum-register-card');
   if(list.matches('.document-archive')){
    const dated=cards.map(card=>({card,date:dateKey(card.textContent)})).sort((a,b)=>b.date-a.date);
    dated.forEach(({card},i)=>{cards[i]=card;card.style.order=String(i)});
    list.classList.add('yg-dated');
   }
   if(cards.length||bars.has(list))paging(list,list.matches('details')?cards[0]:list,cards);
  }
  for(const p of all(document,'main p')){
   if(seen.has(p)||p.children.length||p.closest('form,dialog,details,table,[role],.alert')||p.textContent.length<120)continue;
   if(!/^(Kebutuhan dan simulasi|Daftar ini khusus|UM, PJUM dan KPB mencakup|Realisasi dilaporkan|Arus kas masuk dan keluar|Pemindaian tidak|Unggah bukti transfer|Penyesuaian presisi|Saldo awal yang)/.test(p.textContent.trim()))continue;
   seen.add(p);
   const toggle=make('button','Lihat penjelasan');
   toggle.className='yg-explain';toggle.setAttribute('aria-expanded','false');
   p.before(toggle);p.classList.add('yg-note-folded');
   toggle.onclick=()=>{
    const show=p.classList.toggle('yg-note-folded')===false;
    toggle.textContent=show?'Tutup penjelasan':'Lihat penjelasan';
    toggle.setAttribute('aria-expanded',String(show));
   };
  }
 }
 const closedForPrint=new Set();
 window.addEventListener('beforeprint',()=>{
  for(const a of all(document,'details.yg-ledger:not([open])')){closedForPrint.add(a);a.open=true}
 });
 window.addEventListener('afterprint',()=>{
  for(const a of closedForPrint)a.open=false;
  closedForPrint.clear();
 });
 let scheduled=false;
 new MutationObserver(changes=>{
  if(scheduled||changes.every(c=>c.target.closest?.('.yg-pages,.yg-explain')))return;
  scheduled=true;requestAnimationFrame(()=>{scheduled=false;refresh()});
 }).observe(document.body,{childList:true,subtree:true});
 refresh();
})();
