import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

export function integrateAdditionalSalaryRows(source){
 if(source.includes('const [effectiveSalaryStaff'))return source;
 source=source.replace(/import AdditionalSalaryRows from ['"]\.\/additional-salary-rows['"];?\s*/g,'').replace(/<AdditionalSalaryRows existingNames=\{Object\.keys\(STAFF_POLICY\)\.map\(staffLabel\)\} \/>/g,'');
 const once=(from,to)=>{if(source.split(from).length!==2)throw Error('Effective salary integration anchor changed.');source=source.replace(from,()=>to);};
 once('import { useMemo } from "react";','import { useEffect, useMemo, useState } from "react";');
 const hook=[
 '  const [effectiveSalaryStaff,setEffectiveSalaryStaff]=useState<any[]>([]);',
 '  const [effectiveSalaryError,setEffectiveSalaryError]=useState("");',
 '  const policyMonth=new Date().toLocaleDateString("sv-SE",{timeZone:"Asia/Jakarta"}).slice(0,7);',
 '  useEffect(()=>{const controller=new AbortController();fetch("/finance/payroll/api/report",{cache:"no-store",signal:controller.signal}).then(async response=>{if(!response.ok)throw Error("Ketentuan gaji aktif belum dapat dimuat.");return response.json();}).then(data=>{if(!Array.isArray(data.staff))throw Error("Ketentuan gaji aktif tidak lengkap.");setEffectiveSalaryStaff(data.staff);}).catch(error=>{if(error.name!=="AbortError")setEffectiveSalaryError(error.message);});return()=>controller.abort();},[]);',
 '  const canonicalSalaryName=(name:string)=>Object.keys(STAFF_POLICY).find(key=>key.toLowerCase()===name.toLowerCase()||staffLabel(key).toLowerCase()===name.toLowerCase())||name;',
 '  const effectivePolicy=(staff:string)=>{const base=policyFor(staff,year===Number(policyMonth.slice(0,4))?policyMonth+"-01":year+"-12-31"),live=(year===Number(policyMonth.slice(0,4))?effectiveSalaryStaff:[]).find(row=>canonicalSalaryName(row.name)===staff);if(!live)return base;const start=live.effectiveMonth?new Date(live.effectiveMonth+"-01T12:00:00+07:00").toLocaleDateString("id-ID",{month:"long",year:"numeric",timeZone:"Asia/Jakarta"}):"";return {...base,active:!!live.active,monthlySalary:live.monthlySalary,label:start?(live.active?"Staf aktif · ":"Mulai ")+start:base.label};};',
 ].join('\n');
 once('  const view = useMemo(() => {',hook+'\n  const view = useMemo(() => {');
 once('const names = [...new Set(rows.map((row) => row.staff))]', 'const names = [...new Set([...rows.map((row) => row.staff), ...(year===Number(policyMonth.slice(0,4))?effectiveSalaryStaff:[]).map((row) => canonicalSalaryName(row.name))])]');
 const policyCall=/const policy = policyFor\(staff(?:, cutoff)?\);/g;
 if([...source.matchAll(policyCall)].length!==1)throw Error('Effective salary policy call anchor changed.');
 source=source.replace(policyCall,'const policy = effectivePolicy(staff);');
 once('const projectedMonthlyPayroll = totals.reduce((sum, row) => sum + (row.monthlySalary ?? 0), 0);','const projectedMonthlyPayroll = currentMonthlyPayroll;');
 once('}, [savingData, year]);','}, [savingData, year, effectiveSalaryStaff]);');
 source=source.replace(/(?:Proyeksi|Kebutuhan) 5 orang \/ bulan/g,'Kebutuhan {view.activeStaff} orang / bulan');
 source=source.replace(/<small>(?:Termasuk asumsi Ainul Rp3\.500\.000|Seluruh staf sudah aktif)<\/small>/g,'<small>Ketentuan berlaku {policyMonth}</small>');
 source=source.replace('{view.activeStaff} aktif + 1 calon','{view.activeStaff} aktif').replace('{idr(view.projectedMonthlyPayroll)}*','{idr(view.projectedMonthlyPayroll)}');
 once('    <PendingStaffAllocation />','    <PendingStaffAllocation />\n    <p className="salary-footnote">Kebutuhan dan simulasi memakai ketentuan gaji aktif bulan {policyMonth}; saldo tetap mengikuti tanggal rekonsiliasi bank di atas.</p>\n    {effectiveSalaryError&&<p role="alert">{effectiveSalaryError} Total kebutuhan staf tambahan belum dapat dipastikan.</p>}');
 // Both the general balance and salary reserve come from the same reconciliation.
 source=source.replace(/^(\s*)generalSaving: /m,'$1coverageReserve: linked?.salaryReserve,\n$1generalSaving: ');
 if(source.includes('coverageReserve: linked?.salaryReserve')){
   const simulation=source.match(/<section\b[^>]*aria-label=["']Simulasi kebutuhan gaji 13 bulan["'][^>]*>[\s\S]*?<\/section>/);
   if(!simulation)throw Error('Salary planning section missing');
   once(simulation[0],'<>'+simulation[0]+'\n    {year===Number(policyMonth.slice(0,4)) && effectiveSalaryStaff.length>0 && !effectiveSalaryError && <PayrollCoverage funds={view.generalSaving+(view.coverageReserve??NaN)} staff={view.totals} month={policyMonth} />}</>');
   source+='\n'+"function PayrollCoverage({funds,staff,month}:{funds:number,staff:any[],month:string}){\n  const [first,setFirst]=useState(month);\n  const [reserve,setReserve]=useState(\"\");\n  const [ends,setEnds]=useState<Record<string,string>>({});\n  const active=staff.filter(row=>row.active);\n  const formatMonth=(date:Date)=>date.toLocaleDateString(\"id-ID\",{month:\"long\",year:\"numeric\",timeZone:\"UTC\"});\n  const start=new Date(first+\"-01T00:00:00Z\");\n  const valid=Number.isFinite(funds)&&Number.isFinite(start.getTime())&&active.length>0&&active.every(row=>Number.isFinite(row.monthlySalary)&&row.monthlySalary>0);\n  let remaining=funds-Number(reserve),count=0,last=\"\",shortfall=0;\n  while(valid&&count<600){\n    const date=new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+count,1));\n    const period=date.toISOString().slice(0,7);\n    const cost=active.reduce((sum,row)=>sum+(!ends[row.staff]||period<=ends[row.staff]?row.monthlySalary:0),0);\n    if(cost===0)break;\n    if(cost>remaining){shortfall=cost-remaining;break;}\n    remaining-=cost;\n    last=formatMonth(date);\n    count++;\n  }\n  return <section className=\"salary-planning-card\" aria-label=\"Proyeksi penggajian\"><header><div><h3>Dana tersedia untuk gaji</h3></div>\n    <strong>{valid?(count?\"Cukup sampai \"+last:\"Belum cukup untuk \"+formatMonth(start)):\"Menunggu data gaji dan saldo\"}</strong></header>\n    {valid&&<div className=\"salary-planning-grid\"><div><span>Periode terdanai</span><strong>{count} bulan penuh</strong></div><div><span>Kas tersedia</span><strong>{idr(funds)}</strong></div><div><span>Sisa dana</span><strong>{idr(Math.max(0,remaining))}</strong></div>{shortfall>0&&<div><span>Kekurangan bulan berikutnya</span><strong>{idr(shortfall)}</strong></div>}</div>}\n    <small>Memakai saving gaji dan saving umum tersedia pada rekonsiliasi terakhir. Penerimaan yang masih ditunggu dan dana kegiatan proyek dikecualikan. Cadangan THR dan kewajiban lain {idr(Number(reserve))}.</small>\n    <details><summary>Asumsi penggajian</summary><div className=\"coverage-inputs\"><label>Bulan gaji pertama yang belum dibayar <input type=\"month\" value={first} onChange={e=>setFirst(e.target.value)}/></label>\n    <label>Cadangan THR dan kewajiban lainnya (Rp) <input type=\"number\" min=\"0\" value={reserve} placeholder=\"0\" onChange={e=>setReserve(String(Math.max(0,Number(e.target.value))))}/></label>\n    {active.map(row=><label key={row.staff}>Bulan gaji terakhir {staffLabel(row.staff)} <input type=\"month\" value={ends[row.staff]||\"\"} onChange={e=>setEnds({...ends,[row.staff]:e.target.value})}/></label>)}</div></details><style>{`.coverage-inputs{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,13rem),1fr));gap:1rem;margin-top:1rem}.coverage-inputs label{display:grid;align-content:start;gap:.35rem}.coverage-inputs input{box-sizing:border-box;width:100%;min-width:0;padding:.5rem;font:inherit}`}</style></section>;\n}";
 }
 return source;
}

export async function applyAdditionalSalaryList(root){
 const file=resolve(root,'app/salary-balance-enhancer.tsx');
 await writeFile(file,integrateAdditionalSalaryRows(await readFile(file,'utf8')));
}
