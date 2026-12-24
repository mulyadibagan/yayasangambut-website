import {writeFile,copyFile,readFile,readdir} from 'node:fs/promises';
import {resolve} from 'node:path';
export function aprilCashEntry(source){
 if(source.includes('/* april-cash-entry */'))return source;
 // APRIL has a dedicated tab supplied by AprilProjectShell.
 source=source.replace('audit.projects.map(p=>','audit.projects.filter(p=>p.key!=="APRIL").map(p=>');
 const anchor='<section className="project-dossier">',start=source.indexOf(anchor);if(start<0)throw Error('Project dossier anchor missing');
 const restoration=source.slice(0,start).includes('const showActivityDocuments=')&&source.includes('||isRestoration;');
 const live=restoration?'{isRestoration&&<RestorationBankBalance/>}':'';
 const openEnd=start+anchor.length;let depth=1,end=-1;const tags=/<\/?section\b[^>]*>/g;tags.lastIndex=openEnd;
 for(let m;(m=tags.exec(source));){if(m[0].startsWith('</'))depth--;else if(!m[0].endsWith('/>'))depth++;if(!depth){end=m.index;break;}}
 if(end<0)throw Error('Project dossier closing tag missing');
 source=source.slice(0,start)+'<AprilProjectShell>'+live+source.slice(openEnd,end)+'</AprilProjectShell>'+source.slice(end+'</section>'.length);
 const directive=source.match(/^\s*(['"])use client\1;?/),at=directive?directive[0].length:0;
 if(restoration)source=source.replace(/Saldo kas aktual/gi,'Saldo kas pada laporan proyek').replace(/Sisa hak proyek(?! pada laporan)/gi,'Sisa hak proyek pada laporan').replace(/Sisa piutang(?! pada laporan)/gi,'Sisa piutang pada laporan');
 return source.slice(0,at)+(restoration?"\nimport {RestorationBankBalance} from './live-bank';\n":"")+"\nimport {AprilProjectShell} from './april-cashflow';\n"+source.slice(at)+'\n/* april-cash-entry */\n';
}
export async function prepareAprilCash(root,source){
 for(const file of ['project-order.js','april-cashflow.tsx','april-cash-policy.js','aramco-live.tsx','aramco-policy.js','project-cash.tsx','cash-control.js'])await copyFile(new URL('../finance-ui/'+file,import.meta.url),resolve(root,'app',file));
 if(source.includes('<section className="project-dossier">')||source.includes('/* april-cash-entry */'))return aprilCashEntry(source);
 const candidates=[];for(const file of await readdir(resolve(root,'app'))){if(!file.endsWith('.tsx')||file==='april-cashflow.tsx')continue;const body=await readFile(resolve(root,'app',file),'utf8');if(body.includes('<section className="project-dossier">')||body.includes('/* april-cash-entry */'))candidates.push({file,body});}
 if(candidates.length!==1)throw Error('APRIL dossier anchor missing or ambiguous: '+candidates.map(x=>x.file).join(','));
 await writeFile(resolve(root,'app',candidates[0].file),aprilCashEntry(candidates[0].body));return source;
}

