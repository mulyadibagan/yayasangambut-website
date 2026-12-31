// Number at first submission, in Jakarta time. The two series are independent.
export function annualSeries(records,kind,code,at){
 const [year,month]=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta'}).format(new Date(at)).split('-');
 const normalize=s=>s.toUpperCase().replace(/[^A-Z0-9]/g,'');
 const used=new Set();
 for(const r of records){
  if(r.type!==kind)continue;
  const m=String(r.documentNumber||(kind==='UM'?r.umNumber:r.pjumNumber)||'').trim()
    .match(/^(?:(?:PJUM|UM)[ _-]*)?(\d+)\s*\/\s*([\w-]+)\s*\/\s*(?:0?[1-9]|1[0-2])\s*\/\s*(20\d\d)$/i);
  if(m&&m[3]===year&&normalize(m[2])===normalize(code))used.add(Number(m[1]));
 }
 const floor=Math.max(0,...used);
 const suffix='/'+code+'/'+month+'/'+year;
 return {year,used:[...used].sort((a,b)=>a-b),next:String(floor+1).padStart(2,'0')+suffix};
}
