import {readdir,readFile,writeFile,copyFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {prepareAprilCash} from './finance-april-cash.mjs';

// Render the same navigation, branding and stylesheet on the server and client.
// Never rewrite React-owned body markup at the staff service boundary.
export function financeLayout(source){
 if(source.includes("import FinanceStaffTools from './finance-staff-tools'")){
  if(source.includes('<DonationBalanceSummary />'))return source;
  return "import DonationBalanceSummary from './donation-balance-summary';\n"+source.replace('<FinanceStaffTools />','<FinanceStaffTools /><DonationBalanceSummary />');
 }
 if(!source.includes('{children}')||!/<body\b/.test(source)||!source.includes('</body>'))throw Error('Finance React layout anchor missing.');
 source=source.replace(/<a\b(?=[^>]*href=["']\/["'])[^>]*>\s*(?:←|&larr;|&#8592;)?\s*(?:Dashboard Staf YG|Portal staf YG)\s*<\/a>/g,'');
 source="import DonationBalanceSummary from './donation-balance-summary';\nimport FinanceNotifications from './finance-notifications';\nimport ProjectAdvancePanel from './project-advances';\nimport FinanceStaffTools from './finance-staff-tools';\nimport './finance-staff-shell.css';\nimport './finance-notifications.css';\n"+source;
 source=source.replace('{children}','<FinanceStaffTools /><FinanceNotifications /><ProjectAdvancePanel /><DonationBalanceSummary />\n        {children}');
 source=source.replace(/metadataBase:\s*new URL\([^)]*\)/,'metadataBase: new URL("https://finance.yayasangambut.org")');
 source=source.replace(/(["'])\/favicon\.(?:svg|ico)\1/g,'"/favicon.png?v=yg-20261019-1"');
 source=source.replace(/(["'])\/og\.png\1/g,'"https://finance.yayasangambut.org/brand/yayasan-gambut-logo.png"');
 return source;
}

export async function applyFinanceReactShell(root){
 await copyFile(new URL('../finance-ui/finance-menu.js',import.meta.url),resolve(root,'app/finance-menu.js'));
 await copyFile(new URL('../finance-ui/finance-sheet.tsx',import.meta.url),resolve(root,'app/finance-sheet.tsx'));
 await copyFile(new URL('../finance-ui/live-bank.tsx',import.meta.url),resolve(root,'app/live-bank.tsx'));
 await mkdir(resolve(root,'app/bank'),{recursive:true});
 await writeFile(resolve(root,'app/bank/page.tsx'),"import '../finance-history.css';\nexport {default} from '../live-bank';\n");
 await copyFile(new URL('../finance-ui/donation-balance-summary.tsx',import.meta.url),resolve(root,'app/donation-balance-summary.tsx'));
 await copyFile(new URL('../finance-ui/finance-notifications.tsx',import.meta.url),resolve(root,'app/finance-notifications.tsx'));
 await copyFile(new URL('../public/finance-notifications.css',import.meta.url),resolve(root,'app/finance-notifications.css'));
 await copyFile(new URL('../finance-ui/project-advances.tsx',import.meta.url),resolve(root,'app/project-advances.tsx'));
 await copyFile(new URL('../finance-ui/disbursement.tsx',import.meta.url),resolve(root,'app/disbursement.tsx'));
 const layout=resolve(root,'app/layout.tsx'),dashboard=resolve(root,'app/finance-archive-dashboard.tsx');
 const source=await readFile(layout,'utf8'),page=await prepareAprilCash(root,await readFile(dashboard,'utf8'));
 await writeFile(layout,financeLayout(source));
 await writeFile(resolve(root,'app/finance-staff-tools.tsx'),`import Disbursement from "./disbursement";\nexport default function FinanceStaffTools(){return <><nav className="yg-finance-tools" aria-label="Layanan Finance"><a className="yg-finance-portal" href="/">← Portal staf YG</a><div><a href="/finance/">Ringkasan</a><a href="/finance/bank">Lembar Kas</a><a href="/finance/closing-2026">Rekonsiliasi</a><a href="/finance/donations">Donasi</a><a href="/finance/invoices">Invoice</a><a href="/finance/advances">Pengajuan UM &amp; PJUM</a><a href="/finance/journal">Jurnal &amp; Buku Besar</a><a href="/finance/payroll">Pengajuan gaji</a><a href="/finance/email-sync">Sinkronisasi email</a></div></nav><Disbursement /></>;}`);
 await copyFile(new URL('../public/finance-shell.css',import.meta.url),resolve(root,'app/finance-staff-shell.css'));
 await writeFile(dashboard,page.replace(/src="\/logo-yayasan-gambut\.png"\s+alt="Logo Yayasan Gambut"/g,'src="/brand/yayasan-gambut-logo.png" alt="Logo Yayasan Gambut" style={{width:46,height:46,objectFit:"contain"}}'));
 // The original single-register card reconciles Bintaro only.
 for(const name of await readdir(resolve(root,'app'))){
  if(!name.endsWith('.tsx'))continue;
  const file=resolve(root,'app',name),tsx=await readFile(file,'utf8');
  if(tsx.includes('Saldo rekening Mandiri'))await writeFile(file,tsx.replaceAll('Saldo rekening Mandiri','Saldo Mandiri Bintaro · 8440'));
 }
 console.log('Finance navigation and branding prepared inside the React layout; finance data unchanged.');
}
