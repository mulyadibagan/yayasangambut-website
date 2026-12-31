import {ter} from './ter.mjs';
import {fail,token,sha,assertIdentity} from './core.mjs';
const origin='https://webgisyg.id';
const lanskap='https://lanskap.yayasangambut.org';
const stateOrigin=state=>typeof state==='string' && state.startsWith('lanskap_') ? lanskap : origin;
const q=(env,sql,...args)=>env.DB.prepare(sql).bind(...args);
const responder=origin=>(data,status=200)=>new Response(status===204?null:JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST,GET,OPTIONS','Access-Control-Allow-Headers':'Content-Type,Authorization','Vary':'Origin'}});
export async function challenge(value){const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)));return btoa(String.fromCharCode(...bytes)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');}
export function identityScope(user,grant){
 if(grant?.disabled)fail(403,'Akses WebGIS dinonaktifkan.');
 if(grant?.scope==='kups-finance')return {scope:'kups-finance',role:'kups'};
 if(!String(user.email).endsWith('@yayasangambut.org'))fail(403,'Email belum memiliki akses.');
 return {scope:'webgis-staff',role:user.role==='admin'?'admin':user.role==='editor'?'gis':'staff'};
}
export function destination(scope){return scope==='hj-register'?'desa/harapan-jaya/register.html':scope==='kups-finance'?'kups-finance.html':'admin-dashboard.html';}
export async function villageEmail(email){
 return await sha(String(email||'').trim().toLowerCase())==='57b1bfd8692d4167e4f3218c71dd7e0acc4dd828f4ff8658b8d7464d745aa58e'
}
export async function sidIdentity(claims,env){
 if(String(claims.email||'').toLowerCase().endsWith('@yayasangambut.org'))return assertIdentity(claims,env)
 if(claims.email_verified!==true||!claims.sub||!await villageEmail(claims.email))fail(403,'Akun Google belum terdaftar untuk SID Harapan Jaya.')
 return {id:claims.sub,email:claims.email.trim().toLowerCase(),name:String(claims.name||claims.email).slice(0,160),role:'staff'}
}
async function grant(env,u){
 const row=await q(env,'SELECT * FROM webgis_access WHERE email=?',u.email).first()
 if(!row?.disabled&&await villageEmail(u.email))return {scope:'hj-register',role:'viewer'}
 return identityScope(u,row)
}
export async function issueCode(env,u,target){
 u=await q(env,'SELECT * FROM users WHERE id=? AND disabled=0',u.id).first();if(!u)fail(403,'Akses dinonaktifkan.');
 const access=await grant(env,u),code=token();
 const sidLogin=target.purpose==='hj-register'
 if(sidLogin?!(access.scope==='hj-register'||access.scope==='webgis-staff'):access.scope==='hj-register')fail(403,'Gunakan akun Google yang terdaftar untuk SID Harapan Jaya.');
 await q(env,'INSERT INTO webgis_codes(id,user_id,challenge,state,scope,role,expires) VALUES(?,?,?,?,?,?,?)',await sha(code),u.id,target.challenge,target.state,access.scope,access.role,Date.now()+60000).run();
 return new Response(null,{status:302,headers:{Location:(sidLogin?origin+'/desa/harapan-jaya/login.html':(target.purpose==='staff'?stateOrigin(target.state):origin)+'/staff-login.html')+'#'+new URLSearchParams({googleCode:code,state:target.state}),'Set-Cookie':'__Host-yg-webgis-target=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0','Cache-Control':'no-store'}});
}
export async function broker(req,env,url){
 const requestOrigin=req.headers.get('Origin');
 if(url.pathname==='/api/webgis/ter-2027'){
  const send=responder(lanskap);
  if(requestOrigin!==lanskap||url.hostname!=='staff.yayasangambut.org')return send({},403);
  if(req.method==='OPTIONS')return send({},204);
  try {
   const user=await validateWebgisSession(env,req.headers.get('Authorization')?.replace(/^Bearer /,'')||'');
   return user?ter(req,env,user,send):send({},401);
  }catch{return send({},403)}
 }
 const alternate=requestOrigin===lanskap && ['/api/webgis/exchange','/api/webgis/logout'].includes(url.pathname);
 const respond=responder(alternate?lanskap:origin);
 if(req.method==='OPTIONS')return respond({},204);
 if(url.pathname==='/api/webgis/hj-register'&&req.method==='GET'){
  const raw=req.headers.get('Authorization')?.replace(/^Bearer /,'')||''
  if(!raw.startsWith('hj-view-'))return respond({ok:false},401)
  const row=await q(env,"SELECT users.email,webgis_sessions.expires FROM webgis_sessions JOIN users ON users.id=webgis_sessions.user_id WHERE webgis_sessions.id=? AND webgis_sessions.scope='hj-register' AND webgis_sessions.role='viewer' AND webgis_sessions.expires>? AND users.disabled=0",await sha(raw),Date.now()).first()
  if(!row||!await villageEmail(row.email)||(await grant(env,row)).scope!=='hj-register')return respond({ok:false},403)
  return respond({ok:true,scope:'hj-register',role:'viewer',expiresAt:row.expires})
 }
 if(url.pathname==='/api/webgis/introspect'&&req.method==='GET'){
  const row=await validateWebgisSession(env,req.headers.get('Authorization')?.replace(/^Bearer /,'')||'');
  return row?respond({ok:true,...row}):respond({ok:false},401);
 }
 if(!alternate && requestOrigin!==origin)return respond({ok:false},403);
 if(url.pathname==='/api/webgis/exchange'&&req.method==='POST'){
  let b;try{b=await req.json();}catch{return respond({ok:false},400);}
  if(!/^[A-Za-z0-9_-]{43,128}$/.test(b.verifier||'')||!b.code||!b.state)return respond({ok:false},400);
  if(stateOrigin(b.state)!==requestOrigin)return respond({ok:false},403);
  const c=await q(env,'DELETE FROM webgis_codes WHERE id=? AND challenge=? AND state=? AND expires>? RETURNING *',await sha(b.code),await challenge(b.verifier),b.state,Date.now()).first();
  if(!c)return respond({ok:false,error:'Permintaan login kedaluwarsa. Mulai lagi.'},401);
  if(alternate && c.scope==='hj-register')return respond({ok:false},403);
  const u=await q(env,'SELECT * FROM users WHERE id=? AND disabled=0',c.user_id).first();if(!u)return respond({ok:false},401);
  const access=await grant(env,u);if(access.scope!==c.scope||access.role!==c.role)return respond({ok:false},403);
  const sid=access.scope==='hj-register',raw=(sid?'hj-view-':'yg-google-')+token(),expires=Date.now()+(sid?1:8)*3600000;
  await q(env,'INSERT INTO webgis_sessions VALUES(?,?,?,?,?)',await sha(raw),u.id,access.scope,access.role,expires).run();
  return respond({ok:true,sessionToken:raw,username:u.email.split('@')[0],name:u.name,email:u.email,role:access.role,scope:access.scope,expiresAt:expires,target:destination(access.scope)});
 }
 if(url.pathname==='/api/webgis/logout'&&req.method==='POST'){const raw=req.headers.get('Authorization')?.replace(/^Bearer /,'')||'';await q(env,'DELETE FROM webgis_sessions WHERE id=?',await sha(raw)).run();return respond({ok:true});}
 return respond({ok:false},404);
}


export async function validateWebgisSession(env,raw){
 if(!raw.startsWith('yg-google-'))return null;
 const row=await q(env,'SELECT users.*,webgis_sessions.scope,webgis_sessions.role AS webgis_role,webgis_sessions.expires FROM webgis_sessions JOIN users ON users.id=webgis_sessions.user_id WHERE webgis_sessions.id=? AND webgis_sessions.expires>? AND users.disabled=0',await sha(raw),Date.now()).first();
 if(!row)return null;
 const access=await grant(env,row);if(access.scope!==row.scope||access.role!==row.webgis_role)return null;
 return {email:row.email,username:row.email.split('@')[0],name:row.name,role:row.webgis_role,scope:row.scope,expiresAt:row.expires};
}
