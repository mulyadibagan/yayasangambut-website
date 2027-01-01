// Display only. An expired contract or zero cash does not establish closure.
const ends = new Map([
 ['ARC3','2026-12-31'], ['PENABULU','2027-02-28'],
 ['JPIK-GCI-2027','2027-03-15'], ['SPMCLS','2027-03-31'], ['APRIL','2027-09-14']
]);
export function projectKey(key){
 return key==='__APRIL'?'APRIL':key==='AK_CORE_2025'?'CORE25':key;
}
export function isProjectClosed(p){
 if(!p)return false;
 if(p.closed===false || p.status==='active')return false;
 if(p.closed===true || p.status==='closed' || p.closedAt)return true;
 // Confirmed legacy closures, including SPM 2025 (distinct from ongoing SPM-CLS).
 // Never infer closure from zero alone or hide a reopened project.
 return ((p.closeoutToYG??p.closeout??0)>0 || ['PPCF','SPM25','BPDPKS'].includes(p.key)) && p.balance===0 &&
  !p.fundingPosition?.outstanding && !p.funds?.advance && !p.fundAdvance;
}
export function projectRank(p,today){
 const key=projectKey(p?.key);
 const tie=':'+String(displayOrder.get(key)??999).padStart(3,'0')+':'+key;
 if(isProjectClosed(p))return '2'+tie;
 const end=p?.contract?.end || ends.get(projectKey(p?.key));
 return (end && end>=today?'0'+end:'1')+tie;
}
export function jakartaDay(){
 return new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Jakarta'});
}
/** @template T @param {readonly T[]} rows @returns {T[]} */
export function activeProjectsFirst(rows,today=jakartaDay()){
 return [...rows].sort((a,b)=>projectRank(a,today).localeCompare(projectRank(b,today)));
}

/** @type {Record<string,string>} */
export const titles={'JPIK-GCI-2027':'JPIK GCI · Riau',ARC3:'Aramco Phase 3',SPM25:'SPM 2025',SPMCLS:'SPM-CLS Riau',PENABULU:'Penabulu',APRIL:'APRIL Dayun',PPCF:'PPCF Pematang Duku',BPDPKS:'BPDPKS · Bengkalis & Siak',CORE25:'Core Fund 2025',CORE26:'Core Fund 2026',RESTO:'Restorasi Imbo Putui',MAEARTH:'Ma Earth'};
export const aprilRoute='#kas-proyek-april';

// Stable across both views even when the register arrives in a different order.
const displayOrder=new Map(['PPCF','ARC3','SPM25','SPMCLS','PENABULU','APRIL','BPDPKS','CORE25','CORE26','RESTO','MAEARTH'].map((key,i)=>[key,i]));
