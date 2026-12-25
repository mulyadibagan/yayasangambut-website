import {readFile,writeFile,readdir,copyFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {parse} from '@babel/parser';

function addImport(source,line){
 const at=source.match(/^\s*['"]use client['"];?/)?.[0].length||0;
 return source.slice(0,at)+'\n'+line+'\n'+source.slice(at);
}
export function positionsPanel(source){
 if(source.includes('<ProjectPositions>')||!/Posisi dana dan kelengkapan|RINGKASAN PROYEK|REVIEW PER PROYEK/i.test(source))return source;
 const tree=parse(source,{sourceType:'module',plugins:['jsx','typescript']});
 const matches=[];
 function visit(n){
  if(!n||typeof n!=='object')return;
  if(n.type==='JSXElement'&&['section','div','article','aside'].includes(n.openingElement.name.name)){
   const body=source.slice(n.start,n.end);
   if(/Posisi dana dan kelengkapan|RINGKASAN PROYEK|REVIEW PER PROYEK/i.test(body)&&
      /Dokumen/i.test(body)&&/Saldo proyek|Dana diterima|Penggunaan bersih/i.test(body)&&
      !/<summary\b|<main\b|<details\b/.test(body))matches.push(n);
  }
  for(const child of Object.values(n))if(Array.isArray(child))child.forEach(visit);else if(child&&typeof child==='object')visit(child);
 }
 visit(tree.program);
 if(!matches.length)return source;
 const panel=matches.sort((a,b)=>(a.end-a.start)-(b.end-b.start))[0];
 const result=source.slice(0,panel.start)+'<ProjectPositions>'+source.slice(panel.start,panel.end)+'</ProjectPositions>'+source.slice(panel.end);
 return addImport(result,"import ProjectPositions from './project-positions';");
}

export function sharedReads(source){
 const changed=source.replace(/\bfetch\((['"])\/finance\/(payroll\/api\/report|bank\/api\?view=project-cash&summary=1)\1\s*,\s*\{[^{}]*\}/g,
  match=>/\bmethod\s*:/.test(match)||!match.includes('no-store')?match:'ygFinanceRead'+match.slice(5));
 return changed===source?source:addImport(changed,"import {financeRead as ygFinanceRead} from './finance-reads.js';");
}
export async function installPositions(root){
 const app=resolve(root,'app');
 for(const name of ['finance-reads.js','project-positions.tsx']){
  await copyFile(new URL('../finance-ui/'+name,import.meta.url),resolve(app,name));
 }
 let count=0;
 for(const name of await readdir(app)){
  if(!name.endsWith('.tsx')||name==='project-positions.tsx')continue;
  const path=resolve(app,name),before=await readFile(path,'utf8');
  const after=sharedReads(positionsPanel(before));
  if(after.includes('<ProjectPositions>'))count++;
  if(after!==before)await writeFile(path,after);
 }
 if(count!==1)throw Error('Expected exactly one dashboard project summary, found '+count);
}
