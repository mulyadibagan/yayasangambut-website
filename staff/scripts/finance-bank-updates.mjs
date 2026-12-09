import {readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';

import {reconcileBankUpdates} from '../src/finance-bank-reconcile.mjs';
export {reconcileBankUpdates};

export async function applyPrivateBankUpdates(root, updates){
 if(!updates.length)return;
 const bankPath=resolve(root,'app/bank-statement-2026.ts');
 const snapshotPath=resolve(root,'app/closing-august-2026.json');
 const bank=(await import(pathToFileURL(bankPath).href)).bankStatement2026;
 const snapshot=JSON.parse(await readFile(snapshotPath,'utf8'));
 const result=reconcileBankUpdates(bank,snapshot,updates);
 if(!result.additions.length)return;
 const original=await readFile(bankPath,'utf8');
 // Values exist only in the decrypted, private build directory, never in Git or logs.
 const payload={closingBalance:result.bank.closingBalance,period:result.bank.period,source:result.bank.source};
 const appended='\n// Authorized private bank statement additions.\nObject.assign(bankStatement2026,'+JSON.stringify(payload)+');\nbankStatement2026.mutations.push(...'+JSON.stringify(result.additions)+');\n';
 await writeFile(bankPath,original+appended);
 await writeFile(snapshotPath,JSON.stringify(result.snapshot,null,2)+'\n');
 console.log('Private bank updates validated: identities, allocations, and balance reconcile.');
}
