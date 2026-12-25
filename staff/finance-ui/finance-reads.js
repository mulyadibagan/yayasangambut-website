// Share only overlapping, same-tab GETs. A cancelled consumer cannot abort another.
const pending = new Map();
export async function financeRead(url, options = {}) {
 const {signal, cache, ...other} = options;
 if (cache !== 'no-store' || Object.keys(other).length ||
     !['/finance/payroll/api/report','/finance/bank/api?view=project-cash&summary=1'].includes(url))
  return fetch(url, options);
 signal?.throwIfAborted();
 let job = pending.get(url);
 if (!job) {
  job = fetch(url,{cache:'no-store',signal:AbortSignal.timeout(30000)})
   .then(async response => ({body:await response.arrayBuffer(),status:response.status,headers:response.headers}))
   .finally(()=>pending.delete(url));
  pending.set(url,job);
 }
 const result = await job;
 signal?.throwIfAborted();
 return new Response(result.body,{status:result.status,headers:result.headers});
}
