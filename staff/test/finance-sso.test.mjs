import {financeReturnPath} from '../src/finance-return.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {financeEntry,financeReferrerPolicy,financeOrigin as f} from '../src/finance-sso.mjs';
const staff='https://staff.yayasangambut.org';
const token=()=>crypto.randomUUID()+crypto.randomUUID();
const sha=async x=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(x))).toString('hex');
const cookies=r=>Object.fromEntries((r.headers.get('cookie')||'').split(';').map(x=>x.trim().split('=')));
const session=async r=>{if(cookies(r)['__Host-yg-session']!=='staff')throw {status:401}};
const cookie=(k,v)=>k+'='+v+'; Path=/; Secure; HttpOnly';
test('Finance pilot requires staff, binds code to browser and revokes on staff logout',async()=>{
  const db=new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../migrations/202612221750_finance_sso.sql',import.meta.url),'utf8'));
  db.exec('CREATE TABLE sessions(id TEXT PRIMARY KEY,expires INTEGER)');
  const parent=await sha('staff');
  db.prepare('INSERT INTO sessions VALUES(?,?)').run(parent,Date.now()+60000);
  const env={APP_ORIGIN:staff,DB:{prepare:sql=>({bind:(...args)=>({first:()=>db.prepare(sql).get(...args),run:()=>db.prepare(sql).run(...args)})})}};
  const call=(url,c='',method='GET')=>financeEntry(new Request(url,{method,headers:{cookie:c,accept:'text/html'}}),env,{},(r,e)=>new Response(e.financeParent||'old'),{token,sha,cookies,cookie,session});
  const loc=r=>r.headers.get('Location');
  assert.equal((await call(f+'/')).status,404);
  assert.equal(await (await call(staff+'/finance/')).text(),'old');
  env.FINANCE_SSO='pilot';
  assert.equal((await call(f+'/api/users')).status,404);
  assert.equal((await call(f+'/finance/bank/api')).status,401);
  assert.equal((await call(f+'/finance/','','POST')).status,401);
  env.ASSETS={fetch:r=>new Response(new URL(r.url).pathname)};
  for(const path of ['/finance-cards.js','/advances.js','/pjum-options.js','/advances.css','/brand/yayasan-gambut-logo.png']){
    assert.equal(await (await call(f+path+'?v=1')).text(),path);
    assert.equal((await call(f+path,'','POST')).status,405);
  }
  assert.equal((await call(f+'/app.js')).status,404);
  const page=f+'/finance/advances?year=2026';
  const start=await call(page);
  const proof=start.headers.get('Set-Cookie').split(';')[0];
  assert.equal(loc(await call(loc(start))),staff+'/');
  const bad=new URL(loc(start));bad.searchParams.set('next','https://other.invalid/');
  assert.equal((await call(bad)).status,400);
  const cb=loc(await call(loc(start),'__Host-yg-session=staff'));
  assert.equal((await call(cb,'__Host-finance-proof='+token())).status,403);
  const ok=await call(cb,proof);
  assert.equal(loc(ok),page);
  assert.equal((await call(cb,proof)).status,403);
  const sid=ok.headers.getSetCookie()[1].split(';')[0];
  assert.equal(await (await call(page,sid)).text(),parent);
  assert.equal((await call(page,sid,'POST')).status,405);
  assert.equal((await call(page,sid,'DELETE')).status,405);
  assert.equal(await (await call(staff+'/finance/','__Host-yg-session=staff','POST')).text(),'old');
  env.FINANCE_SSO='active';
  for(const path of ['/finance','/finance/','/finance/advances?id=123&view=review','/finance/payroll?id=456','/finance/advances/claims/3','/finance/donations?id=7','/finance/journal?view=buku-besar']){
    const old=await call(staff+path);
    assert.equal(old.status,303);
    assert.equal(loc(old),f+path);
  }
  assert.equal((await call(staff+'/finance/sso')).status,400);
  assert.equal(await (await call(staff+'/finance/advances/api')).text(),'old');
  assert.equal(await (await call(staff+'/finance/advances','','POST')).text(),'old');
  // Start without a fragment, exactly as received over HTTP.
  for(const [path,anchor] of [['/finance/advances/claims/3','#rincian'],['/finance/advances/claims/21?from=email','#rincian'],['/finance/advances/claims',''],['/finance/advances/claims/3/files/workbook',''],['/finance/payroll?id=3',''],['/finance/advances?id=1',''],['/finance/advances?id=2&view=review',''],['/finance/bank/api?view=fpar&id=FPAR-20260101-BTR-PKU-100','']]){
    const start=await call(f+path);
    const login=await call(loc(start));
    assert.equal(loc(login),staff+(path.endsWith('/claims')||path.endsWith('/workbook')?'/':'/auth/login'));
    const saved=login.headers.get('Set-Cookie').split(';')[0].split('=')[1];
    const back=financeReturnPath(decodeURIComponent(saved));
    const resume=await call(staff+back,'__Host-yg-session=staff');
    const done=await call(loc(resume),start.headers.get('Set-Cookie').split(';')[0]);
    assert.equal(loc(done),f+path+anchor);
  }
  const pd='/finance/bank/api?view=fpar&id=FPAR-20260101-BTR-PKU-100';
  assert.equal(loc(await call(staff+pd)),f+pd);
  for(const path of [pd+'&id=2',pd+'&action=sign',pd.replace('fpar','fpar-sign'),'/finance/bank/api','/finance/advances/api']){
    assert.equal((await call(f+path)).status,401);
  }
  assert.equal((await call(f+pd,'','POST')).status,401);
  const review=await call(f+'/finance/advances?id=123&view=review&from=staff',sid);
  assert.equal(new URL(loc(review)).searchParams.get('next'),'/finance/advances?id=123&view=review');
  const refresh=await call(f+'/finance/?from=staff',sid);
  assert.equal(new URL(loc(refresh)).origin,staff);
  assert.equal(new URL(loc(refresh)).searchParams.get('next'),'/finance/');
  assert.equal(await (await call(page,sid,'POST')).text(),parent);
  assert.equal((await call(page,'','POST')).status,401);
  db.exec('DELETE FROM sessions');
  assert.equal((await call(page,sid,'POST')).status,401);
  assert.equal((await call(page,sid)).status,303);
  db.close();
});

test('Finance mail templates use the Finance host for all workflow links',()=>{
 for(const name of ['UmReview','PjumReviewNotifications','PayrollNotifications','ExpenseClaimNotifications']){
  const source=readFileSync(new URL('../integrations/'+name+'.gs',import.meta.url),'utf8');
  assert.ok(source.includes('https://finance.yayasangambut.org/finance/'),name);
  assert.ok(!source.includes('https://staff.yayasangambut.org/finance'),name);
 }
});

test('Finance form pages retain same-origin POSTs and isolate SSO redirects',async()=>{
  const src=readFileSync(new URL('../src/worker.mjs',import.meta.url),'utf8');
  assert.ok(src.includes("out.headers.set('Referrer-Policy',financeReferrerPolicy(new URL(req.url).pathname,out.status))"));
  for(const [path,status,policy] of [
    ['/finance/controls',200,'same-origin'],['/finance/journal',200,'same-origin'],
    ['/sso/callback?code=test',303,'no-referrer'],['/finance/controls',303,'no-referrer'],
    ['/finance/sso',200,'no-referrer']
  ]){
    assert.equal(financeReferrerPolicy(new URL(f+path).pathname,status),policy);
  }
  assert.ok(src.includes("req.headers.get('Origin')!==env.APP_ORIGIN)fail(403,'Permintaan lintas situs ditolak.')"));
});

