'use client';
import {Children,isValidElement,useEffect,useRef,useState,type ReactNode} from 'react';
import {activeProjectsFirst,isProjectClosed,projectKey} from './project-order.js';
import {financeRead} from './finance-reads.js';

type Row={key:string;linked?:number;movements?:number;incoming:number;outgoing:number;balance:number;closeout:number};
type Report={projects:Row[];asOf:string};
const titles:Record<string,string>={ARC3:'Aramco Phase 3',SPM25:'SPM 2025',SPMCLS:'SPM-CLS Riau',PENABULU:'Penabulu',APRIL:'APRIL Dayun',PPCF:'PPCF Pematang Duku',BPDPKS:'BPDPKS · Bengkalis & Siak',CORE25:'Core Fund 2025',CORE26:'Core Fund 2026',RESTO:'Restorasi Imbo Putui',MAEARTH:'Ma Earth'};
const money=new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',minimumFractionDigits:0,maximumFractionDigits:2});
function documents(nodes:ReactNode){
 const links=new Map<string,{href:string;label:string}>();
 function visit(children:ReactNode):string{
  return Children.toArray(children).map(node=>{
   if(!isValidElement<{children?:ReactNode;href?:string}>(node))return String(node);
   const text=visit(node.props.children);
   const href=node.props.href;
   if(href?.includes('/projects/')){
    const code=text.toUpperCase().replace(/AK-CF(25|26)/g,'CORE$1').replace(/[^A-Z0-9]/g,'');
    const key=code.includes('ARAMCOPHASE3')?'ARC3':Object.keys(titles).find(k=>code.includes(k));
    if(key)links.set(key,{href,label:text.match(/\b\d+\s*\/\s*\d+\b/)?.[0]||'Dokumen'});
   }
   return text;
  }).join(' ');
 }
 visit(nodes);
 return links;
}

export default function ProjectPositions({children}:{children:ReactNode}){
 const root=useRef<HTMLDivElement>(null);
 const [data,setData]=useState<Report|null>(null);
 const [error,setError]=useState(false);
 useEffect(()=>{
  const panel=root.current?.closest('details');
  const ctrl=new AbortController();
  let busy=false;
  async function refresh(){
   if(busy||document.hidden||(panel&&!panel.open))return;
   busy=true;
   try{
    const r=await financeRead('/finance/bank/api?view=project-cash&summary=1',{cache:'no-store',signal:ctrl.signal});
    if(!r.ok)throw Error();
    const report:Report=await r.json();
    if(!report.asOf||!report.projects?.length||new Set(report.projects.map(p=>projectKey(p.key))).size!==report.projects.length||
      !report.projects.every(p=>[p.incoming,p.outgoing,p.balance].every(Number.isFinite)))throw Error();
    if(ctrl.signal.aborted)return;
    setData(report);setError(false);
    try{
     const evidence=await financeRead('/finance/bank/api?view=project-cash&summary=documents',{cache:'no-store',signal:ctrl.signal});
     if(!evidence.ok||ctrl.signal.aborted)return;
     const checked:Report=await evidence.json();
     if(!ctrl.signal.aborted&&checked.asOf===report.asOf&&checked.projects.length===report.projects.length&&
       report.projects.every(p=>checked.projects.some(q=>p.key===q.key&&p.incoming===q.incoming&&p.outgoing===q.outgoing&&p.balance===q.balance)))
       setData({...report,projects:report.projects.map(p=>{
        const q=checked.projects.find(x=>x.key===p.key)!;
        return {...p,linked:q.linked,movements:q.movements};
       })});
    }catch{/* Keep balances available when evidence is unavailable. */}
   }catch{if(!ctrl.signal.aborted){setData(null);setError(true);}}
   finally{busy=false;}
  }
  // Initial dashboard view only. Users can still collapse the panel.
  if(panel&&!panel.open)panel.open=true;
  else refresh();
  const timer=setInterval(refresh,60000);
  panel?.addEventListener('toggle',refresh);
  window.addEventListener('focus',refresh);
  document.addEventListener('visibilitychange',refresh);
  return ()=>{ctrl.abort();clearInterval(timer);panel?.removeEventListener('toggle',refresh);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};
 },[]);
 const docs=documents(children);
 const peak=Math.max(1,...(data?.projects??[]).flatMap(p=>[p.incoming,p.outgoing]));
 const amount=(value:number)=><>{money.format(value/100)}<span className="yg-mini-bar" aria-hidden="true"><i style={{width:Math.max(0,value)/peak*100+'%'}}/></span></>;
 const year=Array.from(docs.values()).map(d=>d.href.match(/[?&]year=(20\d\d)/)?.[1]).find(Boolean);
 if(data&&year&&!data.asOf.startsWith(year))return <div ref={root}>{children}</div>;
 return <div ref={root} className="yg-positions">
  <style>{'.yg-positions{min-width:0;overflow:auto;font-variant-numeric:tabular-nums}.yg-positions table{width:100%;border-collapse:collapse}.yg-positions :is(th,td){padding:12px 10px;border-bottom:1px solid #dce4ec;text-align:right;white-space:nowrap}.yg-positions :is(th,td):first-child{text-align:left}.yg-positions thead{background:#edf3f9;color:#324a62}.yg-positions tr[data-closed=true]{color:#657483;background:#f6f7f9}.yg-positions a{color:#174e85;text-decoration:underline}.yg-positions td strong{font-size:inherit}'}</style>
  <div className="yg-position-heading"><h2>Posisi Dana Proyek</h2>
  {data&&<span>{data.projects.filter(p=>!isProjectClosed(p)).length} terbuka · {data.projects.filter(p=>isProjectClosed(p)).length} ditutup</span>}
  <a href="/finance/#kas-proyek">Arus Kas Proyek →</a></div>
  {error?<p role="alert">Register belum dapat diverifikasi. Periksa Arus Kas Proyek.</p>:!data?<p role="status">Memuat posisi proyek…</p>:
   <table><thead><tr>{['Proyek','Status','Penerimaan','Pengeluaran','Saldo register','Dokumen'].map(label=><th scope="col" key={label}>{label}</th>)}</tr></thead>
    <tbody>{activeProjectsFirst(data.projects).map((p:Row)=>{
     const key=projectKey(p.key),archive=docs.get(key),closed=isProjectClosed(p);
     const doc=archive&&p.movements!=null&&p.linked!=null
      ?{...archive,label:p.movements?p.linked+' / '+p.movements:'—'}:archive?{...archive,label:'Cek dokumen'}:archive;
     return <tr key={key} data-closed={closed}><th scope="row">{titles[key]||key}</th>
      <td><span className="yg-tag">{closed?'Ditutup':'Terbuka'}</span></td><td data-label="Penerimaan">{amount(p.incoming)}</td><td data-label="Pengeluaran">{amount(p.outgoing)}</td>
      <td data-label="Saldo register"><strong>{money.format(p.balance/100)}</strong></td>
      <td>{doc?<a href={doc.href}>{doc.label}</a>:<a href="/finance/#kas-proyek">Arus kas</a>}</td></tr>;
    })}</tbody>
   </table>}
 </div>;
}
