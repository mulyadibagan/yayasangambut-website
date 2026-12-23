import {readFile,writeFile,copyFile} from 'node:fs/promises';
import {resolve} from 'node:path';

export async function installLiveSaving(root){
 const app=f=>resolve(root,'app',f+'.tsx');
 const read=f=>readFile(app(f),'utf8');
 const patch=(s,a,b)=>{
  if(s.split(a).length!==2)throw Error('Saving view anchor changed: '+a.slice(0,36));
  return s.replace(a,()=>b);
 };
 let w=await read('reconciliation-workspace'),d=await read('fund-balance-details');
 if(w.includes('useSavingSnapshot'))return;
 w=patch(w,'import PendingStaffAllocation',"import {useSavingSnapshot,SavingContext,SavingChecks,RegisterEvidence} from './live-saving';\nimport PendingStaffAllocation");
 w=patch(w,' const linked=linkedSystemPosition(salaryRows);',` const bankSnapshot=useSavingSnapshot();
 const archivedPosition=linkedSystemPosition(salaryRows);
 const linked=bankSnapshot?{...archivedPosition,...bankSnapshot,bank:bankSnapshot.bankClosing,ygAdvance:bankSnapshot.staffAdvance}:archivedPosition;`);
 w=patch(w,' const cash=availableCash(linked,audit.projects);',' const cash=availableCash(linked,bankSnapshot?.projects??audit.projects);');
 const main='<main className="recon-workspace" data-tab={tab}>';
 w=patch(w,main,'<SavingContext.Provider value={bankSnapshot}>'+main);
 w=patch(w,'</main>','</main></SavingContext.Provider>');
 const a=w.indexOf(main),b=w.indexOf('</main>',a);
 w=w.slice(0,a)+w.slice(a,b).replace(/\baudit\.(asOf|bankClosing|transactionCount|entries)\b/g,'(bankSnapshot?.$1 as typeof audit.$1 | undefined ?? audit.$1)')+w.slice(b);
 // Only the headline represents both accounts. Keep Bintaro transaction details scoped to 1102.
 w=w.replace(/(<span[^>]*>)Saldo bank(<\/span>\s*<b[^>]*>)[^<]+<\/b>/i,
  (_,start,end)=>start+'{bankSnapshot?.pekanbaruDate ? "Saldo dua rekening" : "Saldo Bintaro"}'+end+
   '{money(bankSnapshot?.combinedBank ?? linked.bank)}</b>'+
   '{bankSnapshot?.pekanbaruDate && <small>Bintaro {bankSnapshot.asOf} · Pekanbaru {bankSnapshot.pekanbaruDate}</small>}');
 w=w.replace(/(>\s*MANDIRI · )/i,'>Mandiri Bintaro · ');
 // Historical document labels cannot certify the present journal or original receipts.
 w=w.replaceAll('Belum final · ada bukti dan alokasi terbuka','Status bukti per mutasi di Hasil pemeriksaan')
    .replaceAll('Verifikasi belum menyeluruh','Lihat status dan catatan per mutasi')
    .replaceAll('Catatan pemeriksaan lengkap','Catatan historis · status saat pencatatan')
    .replaceAll('Dokumen belum tertaut','Arsip awal · lihat bukti jurnal')
    .replace(/(<h2[^>]*>Transaksi (?:&amp;|&) bukti<\/h2>)/i,'$1<RegisterEvidence />')
    .replaceAll('transaksi cocok dengan register mutasi','transaksi Bintaro cocok dengan register mutasi');
 // Replace the archived diagnostics together, preserving opening notes and evidence.
 if(w.includes('Hasil pemeriksaan')){
  const {parse}=await import('@babel/parser');
  const ast=parse(w,{sourceType:'module',plugins:['typescript','jsx']});
  const edits=[];
  function visit(node){
   if(!node||typeof node!=='object')return;
   if(node.type==='JSXElement'){
    const children=node.children;
    const markup=n=>w.slice(n.start,n.end);
    const index=children.findIndex(n=>n.type==='JSXElement'&&/className=["']recon-checks["']/.test(markup(n.openingElement)));
    if(index>=0){
     const warning=children.find((n,i)=>i>index&&markup(n).includes('recon-live-warning'));
     if(!warning)throw Error('Missing salary reconciliation warning');
     edits.push([children[index].start,warning.end]);
    }
   }
   for(const v of Object.values(node))if(v&&typeof v==='object')visit(v);
  }
  visit(ast.program);
  if(edits.length!==1)throw Error('Unexpected salary reconciliation panel');
  const [[start,end]]=edits;
  w=w.slice(0,start)+'<SavingChecks />'+w.slice(end);
 }
 d=patch(d,"import PendingStaffAllocation","import {LiveSaving,LiveStaffSaving} from './live-saving';\nimport PendingStaffAllocation");
 function wrapPanel(h,staff){
 if(h<0)throw Error('Missing Saving heading');

 const panels=[...d.slice(0,h).matchAll(/<(section|article|div)\b[^>]*>/g)].reverse();
 let found=false;
 for(const tag of panels){
  const body=tag.index+tag[0].length;
  const tags=new RegExp('</?'+tag[1]+'\\b[^>]*>','g');
  tags.lastIndex=body;
  let depth=1,m;
  while((m=tags.exec(d))){
   if(m[0].startsWith('</'))depth--;
   else if(!m[0].endsWith('/>'))depth++;
   if(!depth)break;
  }
  if(!m||m.index<h)continue;
  const legacy=d.slice(body,m.index);
  if(staff){
   if(!/Saldo positif tercatat|Total saldo positif staf|Saldo awal/.test(legacy)||legacy.includes('<LiveSaving>'))continue;
   d=d.slice(0,body)+'<LiveStaffSaving />'+d.slice(m.index);
   found=true;
   break;
  }
  if(!legacy.includes('Saldo jurnal sebelum talangan proyek')||legacy.includes('Dana proyek tersedia</h2>'))continue;
  d=d.slice(0,body)+'<LiveSaving>'+legacy+'</LiveSaving>'+d.slice(m.index);
  found=true;
  break;
 }
 if(!found)throw Error('Missing Saving panel');
 }
 wrapPanel(d.indexOf('<h2>Saving umum YG tersedia</h2>'),false);
 const salaryTitle=d.search(/<h2[^>]*>\s*Saving gaji/i);
 wrapPanel(salaryTitle>=0?salaryTitle:d.indexOf('Saldo positif staf'),true);
 await copyFile(new URL('../finance-ui/live-saving.tsx',import.meta.url),app('live-saving'));
 await writeFile(app('reconciliation-workspace'),w);
 await writeFile(app('fund-balance-details'),d);
}
