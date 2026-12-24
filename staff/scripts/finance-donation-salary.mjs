import {readFile,writeFile,copyFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {parse} from '@babel/parser';

// Keep the existing salary table, detail rows and simulations. Reconcile only
// their input rows with the same live report used by payroll and donations.
export function liveDonationSalary(source){
 if(source.includes('/* live-donation-salary-v3 */'))return source;
 const replace=(from,to)=>{if(source.split(from).length!==2)throw Error('Live salary input anchor changed.');source=source.replace(from,()=>to);};
 const directive=source.match(/^\s*(['"])use client\1;?/),at=directive?directive[0].length:0;
 source=source.slice(0,at)+"\nimport {liveSalaryRows,liveSalaryPosition} from './donation-salary-data.js';\n"+source.slice(at);
 replace('  const [effectiveSalaryStaff','  const [liveDonationReport,setLiveDonationReport]=useState<any>(null);\n  const [effectiveSalaryStaff');
 replace('setEffectiveSalaryStaff(data.staff);','setEffectiveSalaryStaff(data.staff);setLiveDonationReport(data);');
 replace('[savingData, year, effectiveSalaryStaff]','[savingData, year, effectiveSalaryStaff, liveDonationReport]');
 const ast=parse(source,{sourceType:'module',plugins:['typescript','jsx']}),edits=[];let component,rows=0;
 const walk=(node,fn=null)=>{
  if(!node||typeof node!=='object')return;
  if(['FunctionDeclaration','FunctionExpression','ArrowFunctionExpression'].includes(node.type))fn=node;
  if(node.type==='VariableDeclarator'&&node.id?.type==='ArrayPattern'&&node.id.elements.some(e=>e?.name==='effectiveSalaryStaff'))component=fn;
  if(node.type==='VariableDeclarator'&&node.id?.name==='rows'&&node.init){rows++;edits.push({start:node.init.start,end:node.init.end,value:`liveSalaryRows(${source.slice(node.init.start,node.init.end)},liveDonationReport,year,canonicalSalaryName)`});}
  if(node.type==='CallExpression'&&node.callee?.name==='linkedSystemPosition')edits.push({start:node.start,end:node.end,value:`liveSalaryPosition(${source.slice(node.start,node.end)},liveDonationReport,year)`});
  for(const value of Object.values(node)){
   if(Array.isArray(value)){for(const child of value)walk(child,fn);}
   else if(value&&typeof value==='object')walk(value,fn);
  }
 };
 walk(ast);if(!component||rows!==1)throw Error('Live salary input component missing or ambiguous.');
 const refresh=`\n  useEffect(()=>{const update=(event:Event)=>{const data=(event as CustomEvent).detail;if(Array.isArray(data?.staff)){setEffectiveSalaryStaff(data.staff);setLiveDonationReport(data);}};window.addEventListener('yg-finance-report',update);return()=>window.removeEventListener('yg-finance-report',update);},[]);\n`;
 edits.push({start:component.body.start+1,end:component.body.start+1,value:refresh});
 for(const e of edits.sort((a,b)=>b.start-a.start))source=source.slice(0,e.start)+e.value+source.slice(e.end);
 return source+'\n/* live-donation-salary-v3 */\n';
}
export function livePendingStaffAllocation(source){
 const anchor=" const rows=ledger.entries.filter(e=>e.allocations.some(a=>a.bucket==='STAFF_PENDING'));";
 if(!source.includes(anchor))throw Error('Pending staff allocation anchor changed.');
 return "'use client';\nimport {useEffect,useState} from 'react';\n"+source.replace(anchor,` const [resolved,setResolved]=useState<number[]|null>(null);
 useEffect(()=>{
  const controller=new AbortController();
  fetch('/finance/payroll/api/report',{cache:'no-store',signal:controller.signal})
   .then(response=>response.ok?response.json():null)
   .then(report=>{
    if(report?.sourceAsOf===ledger.asOf&&Array.isArray(report.donationResolvedPendingIndexes)){
     setResolved(report.donationResolvedPendingIndexes);
    }
   }).catch(()=>{});
  return ()=>controller.abort();
 },[]);
 if(!resolved)return null;
 const rows=ledger.entries.filter(e=>!resolved.includes(e.index)&&e.allocations.some(a=>a.bucket==='STAFF_PENDING'));
 const pendingCents=rows.reduce((total,row)=>total+row.allocations.filter(a=>a.bucket==='STAFF_PENDING').reduce((sum,a)=>sum+Math.round(a.amount*100),0),0);`).replace('money(ledger.pendingStaffCash)','money(pendingCents/100)');
}
export async function applyDonationSalary(root){
 await copyFile(new URL('../finance-ui/donation-salary-data.js',import.meta.url),resolve(root,'app/donation-salary-data.js'));
 const pending=resolve(root,'app/pending-staff-allocation.tsx');
 await writeFile(pending,livePendingStaffAllocation(await readFile(pending,'utf8')));
 const file=resolve(root,'app/salary-balance-enhancer.tsx');const salary=protectSalary(withLiveProjects(liveDonationSalary(await readFile(file,'utf8'))));
 const blocked=(b)=>'!'+b+' || !'+b+'.allocationReady || !'+b+'.pekanbaruDate || !Array.isArray('+b+'.projects) || !Number.isFinite('+b+'.combinedBank) || Math.round('+b+'.combinedBank!*100)!==Math.round('+b+'.bankClosing*100)+Math.round('+b+'.pekanbaruBalance!*100)';
 const gate='year===Number(policyMonth.slice(0,4)) && ('+blocked('salaryBankSnapshot')+' || !liveDonationReport || liveDonationReport.issues?.length || salaryBankSnapshot.pekanbaruPending || salaryBankSnapshot.asOf!==liveDonationReport.sourceAsOf || salaryBankSnapshot.bankClosing!==liveDonationReport.bankBalance || salaryBankSnapshot.salaryReserve!==liveDonationReport.salaryReserve || salaryBankSnapshot.generalSaving!==liveDonationReport.generalSaving)';
 await writeFile(file,staffBreakdown(guardBalances(salary,'salaryBankSnapshot',gate)));
 for(const [name,key] of [['closing-august-panel','liveBank'],['reconciliation-workspace','bankSnapshot']]){
  const path=resolve(root,'app',name+'.tsx');
  await writeFile(path,guardBalances(await readFile(path,'utf8'),key,blocked(key)));
 }
}

export function withLiveProjects(source){
 if(source.includes('const salaryBankSnapshot='))return source;
 const updates=[
  ['import {liveSalaryRows', "import {useLiveBank as useSalaryBank} from './live-bank';\nimport {liveSalaryRows",1],
  ['const [liveDonationReport,setLiveDonationReport]', 'const salaryBankSnapshot=useSalaryBank();\n  const [liveDonationReport,setLiveDonationReport]',1],
  ['effectiveSalaryStaff, liveDonationReport]', 'effectiveSalaryStaff, liveDonationReport, salaryBankSnapshot]',1],
  [',liveDonationReport,year)', ',liveDonationReport,year,salaryBankSnapshot)',1],
  ['salaryReserve:0},reconciliation.projects).generalAvailable','salaryReserve:0},linked?.salaryProjects??reconciliation.projects).generalAvailable',2]
 ];
 for(const [from,to,count] of updates){
  if(source.split(from).length!==count+1)throw Error('Salary project balance anchor changed: '+from);
  source=source.replaceAll(from,to);
 }
 return source;
}

// Insert only before the component's final return so every hook still runs.
export function guardBalances(source,variable,condition){
 const ast=parse(source,{sourceType:'module',plugins:['typescript','jsx']});
 const targets=[];
 function visit(node){
  if(!node||typeof node!=='object')return;
  if(node.type==='BlockStatement'&&node.body.some(s=>s.type==='VariableDeclaration'&&s.declarations.some(d=>d.id.name===variable))){
   const last=node.body.filter(s=>s.type==='ReturnStatement').at(-1);
   if(last)targets.push(last.start);
  }
  for(const child of Object.values(node))if(Array.isArray(child))child.forEach(visit);else if(child&&typeof child==='object')visit(child);
 }
 visit(ast.program);
 if(targets.length!==1)throw Error('Ambiguous finance panel '+variable);
 const at=targets[0];
 return source.slice(0,at)+'if('+condition+')return <div className="yg-balance-wait" role="status">Menunggu kecocokan saldo terbaru. <a href="/finance/bank">Periksa lembar kas</a></div>;\n'+source.slice(at);
}
export function protectSalary(source){
 const before='generalSavingAfterPlan: availableCash(';
 if(!source.includes(before)||!source.includes('.generalAvailable - targetGap,'))throw Error('Salary planning amount missing');
 return source.replace(before,'generalSavingAfterPlan: Math.max(0,availableCash(')
 .replace('.generalAvailable - targetGap,','.generalAvailable - 300000000) - targetGap,')
 .replace('Sisa / kekurangan jika seluruh saving umum digunakan','Sisa / kekurangan setelah menjaga kas umum Rp300 juta')
 .replace('Penggunaan seluruh saving umum hanya skenario; simulasi ini tidak mengubah saldo aktual.','Simulasi menjaga Rp300 juta di kas umum dan tidak mengubah saldo aktual.');
}

// Keep the reconciliation guard and existing panel. Read the original payroll
// sources directly, never add their values to the computed balance again.
export function staffBreakdown(source){
 const ast=parse(source,{sourceType:'module',plugins:['typescript','jsx']});
 const returns=[];
 function visit(node){
  if(!node||typeof node!=='object')return;
  if(node.type==='BlockStatement'&&node.body.some(s=>s.type==='VariableDeclaration'&&s.declarations.some(d=>d.id.name==='salaryBankSnapshot'))){
   returns.push(node.body.filter(s=>s.type==='ReturnStatement').at(-1)?.argument);
  }
  for(const v of Object.values(node))if(Array.isArray(v))v.forEach(visit);else if(v&&typeof v==='object')visit(v);
 }
 visit(ast.program);
 if(returns.length!==1||!returns[0])throw Error('Missing staff savings panel');
 const {start,end}=returns[0];
 const details=`{liveDonationReport?.sourceAsOf?.slice(0,4)===String(year)&&!liveDonationReport.issues?.length&&
 <details className="yg-staff-ledger" open={liveDonationReport.staff.some((r:any)=>Math.abs(Number(r.opening)+Number(r.allocation)-(r.sources??[]).reduce((n:number,s:any)=>n+Number(s.amount),0))>=0.005)||undefined}>
 <summary>Rincian saving per staf <span>{liveDonationReport.staff.length} staf · Saldo dan bukti</span></summary>
 <div className="yg-staff-rows">
 {liveDonationReport.staff.map((person:any)=>{
 const money=(n:number)=>n==null?'—':'Rp '+Number(n).toLocaleString('id-ID');
 const sources=person.sources??[];
 const gap=Number(person.opening)+Number(person.allocation)-sources.reduce((n:number,s:any)=>n+Number(s.amount),0);
 return <details key={person.id} className="yg-staff-item">
 <summary><span>{person.name}</span><b data-deficit={person.position<0}>{money(person.position)}</b>{Math.abs(gap)>=0.005&&<small>Periksa selisih</small>}</summary>
 <dl>{[['Saldo awal',person.opening],['Alokasi',person.allocation],['Gaji dibayar',person.paid],['Penggunaan lain',person.usage]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{money(value)}</dd></div>)}</dl>
 <strong>Sumber saldo awal dan alokasi</strong>
 <ul>{sources.map((s:any,i:number)=><li key={s.id+':'+i} style={{marginBlock:6}}>
 {[s.date,s.program,s.receiptNo||s.id].filter(Boolean).join(' · ')} · {money(s.amount)}{' '}
 {s.id?.startsWith('donation:')&&s.url?.startsWith('/finance/donations/')&&<a href={s.url}>Kuitansi aktif</a>}
 </li>)}</ul>
 {Math.abs(gap)>=0.005&&<p>Selisih sumber yang perlu ditelusuri {money(gap)}</p>}
 </details>})}</div></details>}`;
 return source.slice(0,start)+'<>'+details+'{'+source.slice(start,end)+'}</>'+source.slice(end);
}
