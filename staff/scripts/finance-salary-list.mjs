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
   once(simulation[0],'<>'+simulation[0]+'\n    {year===Number(policyMonth.slice(0,4)) && effectiveSalaryStaff.length>0 && !effectiveSalaryError && <PayrollCoverage funds={Math.max(0,view.generalSaving-300000000)+(view.coverageReserve??NaN)} general={view.generalSaving} staff={view.totals.map(row=>({...row,payrollEffectiveMonth:effectiveSalaryStaff.find(term=>canonicalSalaryName(term.name)===row.staff)?.effectiveMonth}))} month={policyMonth} />}</>');
   const hooks='import { useEffect, useMemo, useState } from "react";';
   once(hooks,hooks+'\nimport { estimateStaffThr, thrPaymentDate } from "./payroll-thr.mjs";');
   source+=payrollCoverageSource;
 }
 return source;
}

export async function applyAdditionalSalaryList(root){
 const file=resolve(root,'app/salary-balance-enhancer.tsx');
 const source=integrateAdditionalSalaryRows(await readFile(file,'utf8'));
 if(source.includes('from "./payroll-thr.mjs"')){
  await writeFile(resolve(root,'app/payroll-thr.mjs'),await readFile(new URL('../finance-ui/payroll-thr.mjs',import.meta.url)));
 }
 await writeFile(file,source);
}

const payrollCoverageSource = `
type CoverageStaff = {staff:string; active:boolean; monthlySalary:number|null; payrollEffectiveMonth?:string};
function PayrollCoverage({funds,general,staff,month}:{funds:number,general:number,staff:CoverageStaff[],month:string}){
  const [first,setFirst]=useState(month);
  const [otherReserve,setOtherReserve]=useState("");
  const [inputs,setInputs]=useState<Record<string,Record<string,string>>>({});
  const [ready,setReady]=useState(false);
  const [canSave,setCanSave]=useState(false);
  const [saving,setSaving]=useState(false);
  const [message,setMessage]=useState("");
  useEffect(()=>{
    const controller=new AbortController();
    fetch("/finance/payroll/api/coverage",{cache:"no-store",signal:controller.signal})
      .then(response=>{if(!response.ok)throw Error();return response.json();})
      .then(data=>{setInputs(data.assumptions);setCanSave(data.director);setReady(true);})
      .catch(error=>{if(error.name!=="AbortError")setMessage("Asumsi yang tersimpan belum dapat dimuat.");});
    return ()=>controller.abort();
  },[]);
  const save=async()=>{
    setSaving(true);
    setMessage("");
    try{
      const response=await fetch("/finance/payroll/api/coverage",{
        method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(inputs),
      });
      if(!response.ok)throw Error();
      setMessage("Asumsi staf tersimpan.");
    }catch{
      setMessage("Asumsi staf belum dapat disimpan. Periksa isian dan coba lagi.");
    }finally{setSaving(false);}
  };
  const dateLabel=(date:Date)=>date.toLocaleDateString("id-ID",{month:"long",year:"numeric",timeZone:"UTC"});
  const start=new Date(first+"-01T00:00:00Z");
  const holidayDefault=month<="2027-12"?"2027-03-10":"";
  const coverageStaff=staff.filter(row=>row.active).map(row=>{
    const name=staffLabel(row.staff);
    const terms={start:row.payrollEffectiveMonth?row.payrollEffectiveMonth+"-01":"",
      end:"",holiday:holidayDefault,departure:"",wage:String(row.monthlySalary??""),paid:"",fullThrHoliday:"",
      ...inputs[row.staff]};
    const thr=estimateStaffThr({...terms,wage:Number(terms.wage),
      paid:terms.paid===terms.holiday && !!terms.holiday,
      full:terms.fullThrHoliday===terms.holiday && !!terms.holiday,
    });
    return {...row,name,terms,thr};
  });
  const update=(staffName:string,field:string,value:string)=>setInputs(previous=>({
    ...previous,[staffName]:{...previous[staffName],[field]:value},
  }));
  const valid=ready&&Number.isFinite(funds)&&Number.isFinite(start.getTime())&&coverageStaff.length>0&&
    coverageStaff.every(row=>row.monthlySalary!==null&&Number.isFinite(row.monthlySalary)&&row.monthlySalary>0&&Number.isSafeInteger(Number(row.terms.wage))&&Number(row.terms.wage)>0);
  const thrReserve=coverageStaff.reduce((sum,row)=>sum+row.thr.amount,0);
  const review=coverageStaff.some(row=>row.thr.review);
  const thrDates=[...new Set(coverageStaff.filter(row=>row.thr.amount>0 && row.terms.holiday)
    .map(row=>thrPaymentDate(row.terms.holiday)))].sort();
  const formatDate=(date:string)=>new Date(date+"T00:00:00Z").toLocaleDateString("id-ID",{
    day:"numeric",month:"long",year:"numeric",timeZone:"UTC",
  });
  let remaining=funds-thrReserve-Number(otherReserve),count=0,last="",shortfall=0;
  while(valid&&count<600){
    const date=new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+count,1));
    const period=date.toISOString().slice(0,7);
    const cost=coverageStaff.reduce((sum,row)=>sum+(!row.terms.end||period<=row.terms.end.slice(0,7)?(row.monthlySalary??0):0),0);
    if(cost===0)break;
    if(cost>remaining){shortfall=cost-remaining;break;}
    remaining-=cost;
    last=dateLabel(date);
    count++;
  }
  return <section className="salary-planning-card yg-runway" aria-label="Proyeksi penggajian">
    <header><div><h3>Dana tersedia untuk gaji</h3></div>
    <strong>{valid?(count?"Cukup sampai "+last:"Belum cukup untuk "+dateLabel(start)):"Menunggu data gaji dan saldo"}</strong></header>
    <p>Kas umum minimum <b>Rp300.000.000</b> · Dapat digunakan untuk gaji <b>{idr(Math.max(0,general-300000000))}</b></p>
    {general<300000000&&<p role="alert">Kas umum di bawah batas sebesar {idr(300000000-general)}. Simulasi hanya memakai saving gaji.</p>}
    {valid&&<div className="salary-planning-grid">
      <div><span>Periode terdanai</span><strong>{count} bulan penuh</strong>
        <span className="yg-months" aria-hidden="true">{Array.from({length:12},(_,i)=><i key={i} data-funded={i<count}/>)}</span><small>12 bulan pertama</small></div>
      <div><span>Dana sebelum THR dan kewajiban</span><strong>{idr(funds)}</strong></div>
      <div><span>Cadangan THR berikutnya</span><strong>{idr(thrReserve)}</strong>{thrDates.length>0&&<small>{thrDates.map(formatDate).join(", ")}</small>}</div>
      <div><span>Sisa dana</span><strong>{idr(Math.max(0,remaining))}</strong></div>
      {shortfall>0&&<div className="yg-shortfall"><span>Kekurangan bulan berikutnya</span><strong>{idr(shortfall)}</strong></div>}
    </div>}
    <details><summary>Dasar simulasi</summary><small>Proyeksi memakai saving gaji dan kelebihan kas umum di atas Rp300 juta. THR dan kewajiban lain dikurangi satu kali. Penerimaan yang masih ditunggu dan dana kegiatan proyek dikecualikan.</small></details>
    {review&&<p>Cadangan sementara memakai satu bulan upah untuk staf dengan data THR yang perlu diperiksa.</p>}
    <details><summary>Asumsi penggajian dan rincian THR</summary>
      <p>Gaji dijadwalkan setiap tanggal 28. THR dijadwalkan pada tanggal 28 bulan sebelum hari raya atau lebih awal agar memenuhi tenggat H-7. Bila tersedia, bulan efektif gaji dipakai sebagai perkiraan awal masa kerja. Sesuaikan bila bulan efektif berasal dari perubahan gaji. Periksa tanggal mulai kerja berkelanjutan, hari raya masing-masing staf, dan ketentuan kontrak. Dasar THR memakai upah tanpa tunjangan atau upah pokok ditambah tunjangan tetap. Nilai di bawah merupakan THR sebelum pajak.</p>
      <div className="coverage-inputs">
        <label>Bulan gaji pertama yang belum dibayar <input type="month" value={first} onChange={e=>setFirst(e.target.value)}/></label>
        <label>Kewajiban lain (Rp) <input type="number" min="0" value={otherReserve} placeholder="0" onChange={e=>setOtherReserve(String(Math.max(0,Number(e.target.value))))}/></label>
      </div>
      {coverageStaff.map(({staff:staffName,name,terms,thr})=><fieldset key={staffName}>
        <legend>{name} · {thr.months===null?"Masa kerja belum tersedia":thr.months+" bulan kerja"} · {idr(thr.amount)}{thr.amount>0&&terms.holiday?" · "+formatDate(thrPaymentDate(terms.holiday)):""}{thr.review?" · Perlu diperiksa":""}</legend>
        <div className="coverage-inputs">
          <label>Mulai kerja berkelanjutan <input type="date" value={terms.start} onChange={e=>update(staffName,"start",e.target.value)}/></label>
          <label>Hari raya berikutnya <input type="date" value={terms.holiday} onChange={e=>update(staffName,"holiday",e.target.value)}/></label>
          <label>Dasar upah THR (Rp) <input type="number" min="1" value={terms.wage} onChange={e=>update(staffName,"wage",e.target.value)}/></label>
          <label>Tanggal kerja terakhir <input type="date" value={terms.end} onChange={e=>update(staffName,"end",e.target.value)}/></label>
          {terms.end&&<label>Kondisi berakhirnya kerja <select value={terms.departure} onChange={e=>update(staffName,"departure",e.target.value)}>
            <option value="">Perlu ditinjau</option><option value="pkwt">PKWT berakhir</option><option value="phk">PKWTT · PHK oleh pemberi kerja</option>
          </select></label>}
          {terms.holiday&&<label>THR penuh ditetapkan YG <input type="checkbox" checked={terms.fullThrHoliday===terms.holiday} onChange={e=>update(staffName,"fullThrHoliday",e.target.checked?terms.holiday:"")}/></label>}
          {terms.holiday&&<label>THR ini sudah tercermin dalam kas <input type="checkbox" checked={terms.paid===terms.holiday} onChange={e=>update(staffName,"paid",e.target.checked?terms.holiday:"")}/></label>}
        </div>
      </fieldset>)}
      {canSave&&<p><button type="button" onClick={save} disabled={saving||!ready}>{saving?"Menyimpan…":"Simpan asumsi staf"}</button></p>}
      {message&&<p role="status">{message}</p>}
      <a href="https://jdih.kemnaker.go.id/peraturan/detail/1207/peraturan-menteri-ketenagakerjaan-nomor-6-tahun-2016" target="_blank" rel="noreferrer">Permenaker No. 6 Tahun 2016</a>
    </details><style>{".coverage-inputs{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,13rem),1fr));gap:1rem;margin:.75rem 0}.coverage-inputs label{display:grid;align-content:start;gap:.35rem}.coverage-inputs input:not([type=checkbox]),.coverage-inputs select{box-sizing:border-box;width:100%;min-width:0;padding:.5rem;font:inherit}"}</style>
  </section>;
}
`;
