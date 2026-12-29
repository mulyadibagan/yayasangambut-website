import {financeOwner} from './finance-access.mjs';
import {fail} from './core.mjs';
const recipient='rienaprasiddha@yayasangambut.org';
const idPattern=/^FPAR-\d{8}-BTR-PKU-[1-9]\d{0,11}$/;
export async function requestPD(env,user,{id,number}){
 if(!financeOwner(user))fail(403,'Hanya Direktur dapat mengirim Form PD.');
 if(!idPattern.test(id)||!/^PD-[A-F0-9]{8}\/YG-Bnd\/\d{2}\/20\d{2}$/.test(number))fail(400,'Periksa nomor register.');
 const sent={to:recipient,by:user.email,at:new Date().toISOString()};
 const key='fpar_draft:'+id;
 const row=await env.DB.prepare(`UPDATE finance_settings
  SET setting_value=json_set(setting_value,'$.signatureRequest',json(?))
  WHERE setting_key=? AND json_extract(setting_value,'$.id')=? AND json_extract(setting_value,'$.number')=?
  AND json_extract(setting_value,'$.signatureRequest') IS NULL RETURNING setting_key`)
  .bind(JSON.stringify(sent),key,id,number).first();
 if(!row)fail(409,'Permintaan sudah dikirim atau formulir berubah. Muat ulang daftar.');
 return {sent:true};
}
function stage(d){
 if(d.signatureRequest?.to!==recipient)return '';
 return d.directorSign?'transfer':d.financeSign?'director':'finance';
}
export function canSign(d,user){
 if(!user||user.disabled)return false;
 return stage(d)==='finance'?user.email?.toLowerCase()===recipient:stage(d)==='director'&&financeOwner(user);
}
export async function revision(raw){
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('BTR8440-PKU9894-v1:'+raw));
 return Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
}
export async function signPD(env,user,data){
 const id=data.get('id');
 if(!idPattern.test(id)||data.get('agree')!=='yes')fail(400,'Konfirmasi tanda tangan diperlukan.');
 const key='fpar_draft:'+id;
 const row=await env.DB.prepare('SELECT setting_value FROM finance_settings WHERE setting_key=?').bind(key).first();
 if(!row)fail(404,'Form PD tidak ditemukan.');
 const d=JSON.parse(row.setting_value);
 if(!canSign(d,user))fail(403,'Bukan giliran Anda untuk menandatangani.');
 const hash=await revision(row.setting_value);
 if(d.id!==id||!d.number||d.number!==data.get('number')||hash!==data.get('revision')||!id.endsWith('-'+d.amount))fail(409,'Periksa kembali dokumen terbaru.');
 const field=stage(d)==='finance'?'financeSign':'directorSign';
 d[field]={by:user.email.toLowerCase(),at:new Date().toISOString(),hash};
 const ok=await env.DB.prepare('UPDATE finance_settings SET setting_value=? WHERE setting_key=? AND setting_value=? RETURNING setting_key')
 .bind(JSON.stringify(d),key,row.setting_value).first();
 if(!ok)fail(409,'Dokumen berubah. Muat ulang.');
 return id;
}
export async function inboxPD(env,user){
 const director=financeOwner(user);
 if(!director&&(!user||user.disabled||user.email?.toLowerCase()!==recipient))return [];
 const rows=await env.DB.prepare(`SELECT json_extract(setting_value,'$.id') id,json_extract(setting_value,'$.number') number,
 json_extract(setting_value,'$.amount') amount,json_extract(setting_value,'$.financeSign.at') signed,
 json_extract(setting_value,'$.directorSign.at') approved FROM finance_settings WHERE setting_key GLOB 'fpar_draft:*'
 AND json_extract(setting_value,'$.signatureRequest.to')=? ORDER BY setting_key DESC`).bind(recipient).all();
 return rows.results.filter(r=>idPattern.test(r.id)&&(director?r.signed&&!r.approved:!r.signed||r.approved))
 .map(({id,number,amount,approved})=>({id,number,amount,...(director?{stage:'director'}:approved?{stage:'transfer'}:{})}));
}
