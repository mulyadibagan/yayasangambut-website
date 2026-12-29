import {financeReturnPath} from './finance-return.mjs';
export const financeOrigin='https://finance.yayasangambut.org';
const staff='https://staff.yayasangambut.org';
const valid=s=>/^[a-f0-9-]{72}$/.test(s||'');
const reject=status=>new Response(null,{status,headers:{'Cache-Control':'no-store'}});
function jump(location,cookies=[]){
  const headers=new Headers({Location:location,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});
  for(const value of cookies) headers.append('Set-Cookie',value);
  return new Response(null,{status:303,headers});
}
// The bank endpoint also serves the read-only HTML view linked by PD mail.
function pdDocument(req,url){
  const p=url.searchParams;
  return req.method==='GET' && url.pathname==='/finance/bank/api' &&
    p.size===2 && p.get('view')==='fpar' && /^FPAR-\d{8}-BTR-PKU-[1-9]\d{0,11}$/.test(p.get('id')||'') &&
    req.headers.get('Accept')?.includes('text/html') &&
    (!req.headers.has('Sec-Fetch-Mode') || req.headers.get('Sec-Fetch-Mode')==='navigate');
}
function mailForm(dest){
  const url=new URL(dest,financeOrigin);
  return (['/finance/advances','/finance/payroll'].includes(url.pathname) && !!url.searchParams.get('id')) ||
    /^\/finance\/advances\/claims\/[1-9]\d*$/.test(url.pathname) ||
    (url.pathname==='/finance/bank/api' && url.searchParams.get('view')==='fpar');
}
export async function financeEntry(req,env,ctx,route,{session,token,sha,cookies,cookie}){
  const url=new URL(req.url), path=url.pathname, jar=cookies(req);
  const q=(sql,...args)=>env.DB.prepare(sql).bind(...args);
  const onFinance=url.origin===financeOrigin;
  if(!['pilot','active'].includes(env.FINANCE_SSO)||env.APP_ORIGIN!==staff)
    return onFinance?reject(404):route(req,env,ctx);
  if(!onFinance){
    // Preserve previously sent links without redirecting the login handshake or API calls.
    if(env.FINANCE_SSO==='active'&&url.origin===staff&&req.method==='GET'&&
       (path==='/finance'||path.startsWith('/finance/'))&&path!=='/finance/sso'&&
       (!/[/]api(?:[/]|$)/.test(path)||pdDocument(req,url))&&!path.startsWith('/finance/sso/')&&
       (!req.headers.has('Sec-Fetch-Dest')||req.headers.get('Sec-Fetch-Dest')==='document'||req.headers.get('Sec-Fetch-Dest')==='iframe')){
      return jump(financeOrigin+path+url.search);
    }
    if(url.origin!==staff||path!=='/finance/sso')return route(req,env,ctx);
    const challenge=url.searchParams.get('challenge');
    const dest=financeReturnPath(url.searchParams.get('next'));
    if(req.method!=='GET'||!/^([a-f0-9]{64})$/.test(challenge||'')||dest==='/'||dest.startsWith('/finance/sso'))return reject(400);
    try{await session(req,env);}catch(e){
      if(e.status!==401)throw e;
      // Browsers omit fragments from HTTP. Restore the claim target across Google sign-in.
      if(/^\/finance\/advances\/claims\/[1-9]\d*$/.test(dest.split('?')[0])&&!dest.includes('#'))
        url.searchParams.set('next',dest+'#rincian');
      const back=financeReturnPath(path+url.search);
      return jump(staff+(mailForm(dest)?'/auth/login':'/'),[cookie('__Host-yg-finance-return',encodeURIComponent(back),600)]);
    }
    const code=token();
    await q('DELETE FROM finance_sso WHERE expires<=?',Date.now()).run();
    await q('INSERT INTO finance_sso VALUES(?,?,?,?,?)',await sha(code),await sha(jar['__Host-yg-session']),challenge,dest,Date.now()+60000).run();
    return jump(financeOrigin+'/sso/callback?code='+code);
  }
  if(path==='/sso/callback'){
    const code=url.searchParams.get('code'), proof=jar['__Host-finance-proof'];
    if(req.method!=='GET'||!valid(code)||!valid(proof))return reject(403);
    const row=await q('DELETE FROM finance_sso WHERE id=? AND challenge=? AND expires>? RETURNING parent,destination',await sha(code),await sha(proof),Date.now()).first();
    if(!row)return reject(403);
    const sid=token();
    await q("INSERT INTO finance_sso SELECT ?,id,'','',expires FROM sessions WHERE id=? AND expires>?",await sha(sid),row.parent,Date.now()).run();
    return jump(financeOrigin+row.destination,[cookie('__Host-finance-proof','',0),cookie('__Host-finance-session',sid,28800)]);
  }
  if(path==='/')return req.method==='GET'?jump(financeOrigin+'/finance/'):reject(405);
  const asset=/^\/(?:brand\/yayasan-gambut-logo\.png|favicon\.(?:ico|png)|(?:style|finance-shell|april-project-cash|advances|invoices|payroll)\.css|(?:finance-cards|advances|pjum-options|pjum-register|pjum-pair|document-signature|project-budget|invoice-bank|invoice-money|invoice-print|invoices|payroll|payroll-report|payroll-review|payroll-staff)\.js)$/.test(path);
  if(asset)return ['GET','HEAD'].includes(req.method)?env.ASSETS.fetch(req):reject(405);
  if(path==='/finance/sso'||!(path==='/finance'||path.startsWith('/finance/')))return reject(404);
  const sid=jar['__Host-finance-session'];
  const link=valid(sid)&&await q("SELECT f.parent FROM finance_sso f JOIN sessions s ON f.parent=s.id WHERE f.id=? AND f.challenge='' AND s.expires>? AND f.expires>?",await sha(sid),Date.now(),Date.now()).first();
  // Recheck the currently signed-in staff account when entering from the dashboard.
  const fromStaff=['/finance/','/finance/advances','/finance/donations'].includes(path)&&url.searchParams.get('from')==='staff'&&req.method==='GET';
  if(fromStaff)url.searchParams.delete('from');
  if(!link||fromStaff){
    const dest=financeReturnPath(path+url.search);
    if(req.method!=='GET'||dest==='/'||(/\/api(?:\/|$)/.test(path)&&!pdDocument(req,url))||!req.headers.get('Accept')?.includes('text/html'))return reject(401);
    const proof=token();
    const back=new URL('/finance/sso',staff);
    back.searchParams.set('challenge',await sha(proof));
    back.searchParams.set('next',dest);
    if(back.pathname.length+back.search.length>2048)return reject(414);
    return jump(back.href,[cookie('__Host-finance-proof',proof,600)]);
  }
  // Keep all transaction writes on the established staff origin during the pilot.
  if(env.FINANCE_SSO==='pilot'&&!['GET','HEAD'].includes(req.method))return new Response('Uji coba hanya untuk membaca. Simpan perubahan melalui Login Staf di alamat lama.',{status:405,headers:{Allow:'GET, HEAD','Cache-Control':'no-store'}});
  const response=await route(req,{...env,APP_ORIGIN:financeOrigin,financeParent:link.parent},ctx);
  if(req.method!=='GET'||!response.ok||!response.headers.get('Content-Type')?.includes('text/html'))return response;
  return new HTMLRewriter()
    .on('a[href="/"]',{element(el){el.setAttribute('href',staff+'/');}})
    .on('a[href]',{element(el){
      if(env.FINANCE_SSO!=='active')return;
      const href=el.getAttribute('href');
      if(!href?.startsWith(staff+'/finance'))return;
      const link=new URL(href);
      if(link.origin===staff&&(link.pathname==='/finance'||link.pathname.startsWith('/finance/'))&&link.pathname!=='/finance/sso')
        el.setAttribute('href',financeOrigin+link.pathname+link.search+link.hash);
    }})
    .on('body',{element(el){
      if(env.FINANCE_SSO==='pilot')el.prepend('<aside style="background:#fff4cd;color:#302600;padding:10px;text-align:center;font:14px system-ui">Uji coba baca saja · <a style="color:#134936;text-decoration:underline" href="https://staff.yayasangambut.org/finance/">Buka YG Finance untuk transaksi</a></aside>',{html:true});
    }}).transform(response);
}

// Native form POSTs under no-referrer can send Origin: null. Keep SSO
// and redirects private without weakening the worker's exact Origin check.
export function financeReferrerPolicy(path,status){
  return path.startsWith('/finance/') && path!=='/finance/sso' && status===200
    ? 'same-origin' : 'no-referrer';
}

