import {readFile,writeFile,readdir,copyFile} from 'node:fs/promises';
import {resolve} from 'node:path';

export function wrapStatus(source){
 const starts=/<section\b[^<>]*?className\s*=\s*["'](restoration-cashflow|linked-project-status)["']/g;
 const ranges=[];
 for(const m of source.matchAll(starts)){
  const tags=/<\/?section\b/g;
  tags.lastIndex=m.index;
  let depth=0;
  for(let tag;(tag=tags.exec(source));){
   depth+=tag[0]==='<section'?1:-1;
   if(!depth){
    ranges.push([m.index,source.indexOf('>',tag.index)+1,m[1]]);
    break;
   }
  }
 }
 if(!ranges.length)return source;
 for(const [from,to,name] of ranges.reverse()){
  source=source.slice(0,from)+'<RestorationSlot ledger={'+(name==='restoration-cashflow')+'}>'+source.slice(from,to)+'</RestorationSlot>'+source.slice(to);
 }
 return source+"\nimport {RestorationSlot} from './restoration-ledger';\n";
}
export async function installRestoration(root){
 const dir=resolve(root,'app');
 let ledger=false,scope=false;
 for(const file of await readdir(dir)){
  if(!file.endsWith('.tsx'))continue;
  const path=resolve(dir,file),source=await readFile(path,'utf8');
  let next=wrapStatus(source);
  if(next.includes('<RestorationSlot ledger={true}>'))ledger=true;
  if(source.includes('{isRestoration&&<RestorationBankBalance/>}')){
   scope=true;
   next=next.replace('<AprilProjectShell>','<RestorationScope.Provider value={isRestoration}><AprilProjectShell>').replace('</AprilProjectShell>','</AprilProjectShell></RestorationScope.Provider>')+"\nimport {RestorationScope} from './restoration-ledger';\n";
  }
  if(next!==source)await writeFile(path,next);
 }
 if(!ledger||!scope)throw Error('Restoration project panel markup changed.');
 await copyFile(new URL('../finance-ui/restoration-ledger.tsx',import.meta.url),resolve(dir,'restoration-ledger.tsx'));
}
