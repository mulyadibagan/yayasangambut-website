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
export async function inboxPD(env,user){
 if(!user||user.disabled||user.email?.toLowerCase()!==recipient)return [];
 const rows=await env.DB.prepare(`SELECT json_extract(setting_value,'$.id') id,json_extract(setting_value,'$.number') number,
 json_extract(setting_value,'$.amount') amount FROM finance_settings WHERE setting_key GLOB 'fpar_draft:*'
 AND json_extract(setting_value,'$.signatureRequest.to')=? ORDER BY setting_key DESC`).bind(recipient).all();
 return rows.results.filter(r=>idPattern.test(r.id));
}
