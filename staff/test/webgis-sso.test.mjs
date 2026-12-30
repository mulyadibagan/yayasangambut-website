import test from 'node:test';
import assert from 'node:assert/strict';
import {challenge,identityScope,destination,broker} from '../src/webgis-sso.mjs';
test('PKCE RFC7636 vector',async()=>{assert.equal(await challenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'),'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');});
test('KUPS never receives staff scope',()=>{const access=identityScope({email:'member@gmail.com',role:'admin'},{scope:'kups-finance'});assert.equal(access.scope,'kups-finance');assert.equal(access.role,'kups');assert.equal(destination(access.scope),'kups-finance.html');assert.throws(()=>identityScope({email:'member@gmail.com'},null));assert.throws(()=>identityScope({email:'staff@yayasangambut.org'},{disabled:1}));});
test('cross origin exchange and missing token rejected',async()=>{const env={};const url=new URL('https://staff.yayasangambut.org/api/webgis/exchange');assert.equal((await broker(new Request(url,{method:'POST',headers:{Origin:'https://example.com'}}),env,url)).status,403);const i=new URL('https://staff.yayasangambut.org/api/webgis/introspect');assert.equal((await broker(new Request(i),env,i)).status,401);});

test('SID viewer sessions stay separate from staff and KUPS',async()=>{
 const {villageEmail,validateWebgisSession}=await import('../src/webgis-sso.mjs')
 assert.equal(await villageEmail('not-registered@example.org'),false)
 assert.equal(destination('hj-register'),'desa/harapan-jaya/register.html')
 assert.equal(await validateWebgisSession({},'hj-view-example'),null)
 const url=new URL('https://staff.yayasangambut.org/api/webgis/hj-register')
 assert.equal((await broker(new Request(url,{headers:{Authorization:'Bearer yg-google-example'}}),{},url)).status,401)
})

test('SID single entry requires verified Workspace staff or the registered village identity',async()=>{
 const {sidIdentity,issueCode}=await import('../src/webgis-sso.mjs')
 const email='mulyadi@yayasangambut.org',hd='yayasangambut.org'
 const claims={email,hd,sub:'test',email_verified:true}
 const env={GOOGLE_WORKSPACE_DOMAIN:hd,ADMIN_EMAIL:email}
 const u=await sidIdentity(claims,env)
 assert.equal(u.role,'admin')
 for(const patch of [{email_verified:false},{hd:'other.org'},{email:'other@gmail.com'}])await assert.rejects(sidIdentity({...claims,...patch},env))
 let user=u
 env.DB={prepare:sql=>({bind:()=>({first:async()=>sql.includes('FROM users')?user:null,run:async()=>({})})})}
 const target={purpose:'hj-register',state:'state',challenge:'test'}
 const response=await issueCode(env,u,target)
 assert.equal(new URL(response.headers.get('Location')).pathname,'/desa/harapan-jaya/login.html')
 user=await sidIdentity({...claims,email:'other@yayasangambut.org'},env)
 assert.equal(user.role,'staff')
 assert.equal((await issueCode(env,user,target)).status,302)
 user={...u,email:'other@example.org'}
 await assert.rejects(issueCode(env,user,target))
})

test('WebGIS callback, preflight and exchange stay on the initiating site',async()=>{
 const {issueCode}=await import('../src/webgis-sso.mjs')
 const url=new URL('https://staff.yayasangambut.org/api/webgis/exchange')
 const env={DB:{prepare:sql=>({bind:()=>({first:async()=>sql.includes('FROM users')?{id:'test',email:'test@yayasangambut.org',role:'staff'}:sql.startsWith('DELETE FROM webgis_codes')?{user_id:'test',scope:'webgis-staff',role:'staff'}:null,run:async()=>({})})})}}
 const old='https://webgisyg.id', next='https://lanskap.yayasangambut.org'
 for(const origin of [old,next]){
  const state=(origin===next?'lanskap_':'')+'x'.repeat(43)
  const result=await issueCode(env,{id:'test',email:'test@yayasangambut.org',role:'staff'},{purpose:'staff',state,challenge:'y'.repeat(43)})
  assert.equal(result.headers.get('Location').split('#')[0],origin+'/staff-login.html')
  const opts=await broker(new Request(url,{method:'OPTIONS',headers:{Origin:origin}}),{},url)
  assert.equal(opts.headers.get('Access-Control-Allow-Origin'),origin)
  for(const site of [old,next,'https://invalid.example']){
   const req=new Request(url,{method:'POST',headers:{Origin:site},body:JSON.stringify({code:'test',state,verifier:'a'.repeat(43)})})
   const res=await broker(req,env,url)
   assert.equal(res.status,site===origin?200:403)
  }
 }
})
