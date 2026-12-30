import {personalRail} from './personal-finance.mjs';
import {jpikPic} from './jpik-gci.mjs';
import {sections,activeRoute} from '../finance-ui/finance-menu.js';
import {financeDashboardAccess} from './finance-access.mjs';

const workspaces=new Set(['advances','advances/jpik','advances/claims','advances/budget','payroll','payroll/report','payroll/staff','payroll/guide','donations','invoices','controls','journal','journal/pekanbaru','email-sync','signature','projects','projects/april/cash']);
const escapeText=value=>value.replaceAll('&','&amp;');
export function financeRail(url){
 const active=activeRoute(url.pathname,url.search);
 return `<nav class="yg-finance-tools yg-rail" aria-label="Layanan Finance">
 <a class="yg-finance-portal" href="/"><img src="/brand/yayasan-gambut-logo.png" width="34" height="34" alt="">YG Finance<small>Portal staf ↗</small></a>
 <input type="checkbox" id="yg-nav-toggle" aria-label="Semua menu" aria-controls="yg-nav-items"><label for="yg-nav-toggle">Menu</label>
 <div id="yg-nav-items">${sections.map(([title,items])=>`<section><h2>${escapeText(title)}</h2>${items.map(([route,label])=>`<a href="/finance${route}"${route===active?' aria-current="page"':''}>${escapeText(label)}</a>`).join('')}</section>`).join('')}</div></nav>`;
}
export async function financeScreen(req,user,result){
 const url=new URL(req.url);
 const path=url.pathname.slice('/finance/'.length).replace(/\/$/,'');
 if(req.method!=='GET'||!workspaces.has(path)||['print','export','download','pdf'].some(key=>url.searchParams.has(key)))return result;
 const response=await result;
 if(!response.ok||!response.headers.get('content-type')?.includes('text/html')||response.headers.has('content-disposition')||typeof HTMLRewriter==='undefined')return response;
 return new HTMLRewriter()
  .on('head',{element(el){el.append('<link rel="stylesheet" href="/finance-shell.css?v=lists3">'+(url.searchParams.has('archive')?'':'<script defer src="/finance-cards.js?v=4"></script>'),{html:true});}})
  .on('body',{element(el){
   el.setAttribute('data-yg-screen',path);
   if(financeDashboardAccess(user))el.prepend(financeRail(url),{html:true});
   else if(jpikPic(user)&&user.id)el.prepend(personalRail(url.pathname+url.search),{html:true});
  }}).transform(response);
}

