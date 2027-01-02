import {bankMailboxToken} from './agenda-drive.mjs';
const address='rienaprasiddha@yayasangambut.org';
export const scope='{from:'+address+' to:'+address+' cc:'+address+'}';
const key='finance_riena_index_v1';
const terms='UM PJUM KPB realisasi honor termin SPJ pengeluaran "pengajuan dana" "penerimaan dana" invoice tagihan pencairan pembayaran donasi transfer payroll gaji kuitansi kwitansi pengembalian "uang muka" pemindahbukuan "bukti bayar" "laporan keuangan" "laporan finance" "Form PD" "klaim" PPh "mutasi rekening"';
const transaction=/\b(?:UM|PJUM|KPB|realisasi|honor|termin|SPJ|pengeluaran|(?:pengajuan|penerimaan)\s+dana|invoice|tagihan|pencairan|pembayaran|donasi|transfer|payroll|gaji|kuitansi|kwitansi|pengembalian|uang\s+muka|pemindahbukuan|bukti\s+bayar|laporan\s+(?:keuangan|finance)|form\s+PD|klaim|PPh\s*\d*|mutasi\s+rekening)\b/i;
export function participant(headers=[]){
 return headers.some(h=>/^(from|to|cc)$/i.test(h.name)&&String(h.value).replace(/"(?:\\.|[^"\\])*"/g,'').split(',').some(raw=>{
  const v=raw.trim().toLowerCase();
  return v===address||(!/[<>]/.test(v.split('<')[0])&&v.indexOf('<')===v.lastIndexOf('<')&&v.endsWith('<'+address+'>'));
 }));
}
export async function readIndex(env){
 const raw=(await env.DB.prepare('SELECT setting_value FROM finance_settings WHERE setting_key=?').bind(key).first())?.setting_value;
 return {raw,state:raw?JSON.parse(raw):{records:[]}};
}
export async function scanIndex(env,connect=bankMailboxToken,request=fetch,now=Date.now()){
 const {state,raw}=await readIndex(env);
 const access=await connect(env);
 if(!access)throw Error('CONNECT');
 const get=async path=>{
  const res=await request('https://gmail.googleapis.com/gmail/v1/users/me/messages'+path,{headers:{Authorization:'Bearer '+access},redirect:'manual'});
  if(!res.ok)throw Error(res.status===401?'CONNECT':'GMAIL');
  return res.json();
 };
 const until=state.next?state.until:Math.floor(now/1000);
 const since=state.next?state.since:state.completed?state.completed-86400:until-30*86400;
 const q=scope+' {'+terms+'} -in:drafts -in:trash -in:spam after:'+since+' before:'+until;
 const page=await get('?'+new URLSearchParams({q,maxResults:'30',...(state.next?{pageToken:state.next}:{})}));
 const records=new Map(state.records.map(r=>[r.id,r]));
 const ids=[...new Set((page.messages||[]).map(m=>m.id))];
 let matched=0,added=0;
 for(const id of ids){
  if(!/^[a-f0-9]{12,32}$/i.test(id))throw Error('GMAIL');
  const msg=await get('/'+id+'?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Cc&metadataHeaders=Subject&fields=id,internalDate,payload(headers)');
  const headers=msg.payload?.headers||[];
  if(msg.id!==id||!participant(headers))continue;
  const title=headers.find(h=>/^subject$/i.test(h.name))?.value||'';
  if(!transaction.test(title))continue;
  matched++;
  if(!records.has(id))added++;
  records.set(id,{id,title:title.slice(0,200),date:new Date(Number(msg.internalDate)).toISOString()});
 }
 const next=page.nextPageToken||null;
 const result={records:[...records.values()].sort((a,b)=>b.date.localeCompare(a.date)),since,until,next,
  completed:next?state.completed:until,checked:ids.length,matched,added,at:new Date(now).toISOString()};
 const saved=await env.DB.prepare('INSERT INTO finance_settings(setting_key,setting_value) VALUES (?,?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value WHERE finance_settings.setting_value=?').bind(key,JSON.stringify(result),raw??'').run();
 if(!saved.meta.changes)throw Error('STALE');
 return result;
}
