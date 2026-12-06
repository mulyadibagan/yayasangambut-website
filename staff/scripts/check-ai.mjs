// Exercise the same model and translation validation as the deployed worker.
// The direct API avoids the unrelated Wrangler remote-preview session.
import {translateBatch} from '../src/translation.mjs';

const account = process.env.CLOUDFLARE_ACCOUNT_ID;
const token = process.env.CLOUDFLARE_AI_API_TOKEN || process.env.CLOUDFLARE_API_TOKEN;
if (!/^[a-f0-9]{32}$/i.test(account || '') || !token) {
 throw Error('Workers AI check requires a Cloudflare account ID and API token.');
}

const ai = {
 async run(model, input) {
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${model}`, {
   method: 'POST',
   headers: {Authorization: `Bearer ${token}`, 'Content-Type': 'application/json'},
   body: JSON.stringify(input),
   signal: AbortSignal.timeout(90000),
  });
  const data = await response.json();
  if (!response.ok || !data.success || !data.result) {
   const errors = (data.errors || []).map(error => error.code).filter(Number.isInteger);
   const failure = new Error(`Workers AI API returned HTTP ${response.status} (codes: ${errors.join(', ') || 'none'}).`);
   failure.quota = errors.includes(10036) || (data.errors || []).some(error =>
    /quota|neurons|daily allocation/i.test(String(error.message || '')));
   throw failure;
  }
  return data.result;
 },
};

try {
 const values = await translateBatch(ai, [
  {id: 's0', text: 'Yayasan Gambut bersama masyarakat menanam 700 bibit mangrove.'},
  {id: 's1', text: 'Sebanyak 300 bibit masih dirawat di persemaian.'},
 ]);
 if (!/700/.test(values.s0) || !/Yayasan Gambut/.test(values.s0) || !/mangrove/i.test(values.s0) ||
     !/300/.test(values.s1) || !/nurser/i.test(values.s1) ||
     /sebanyak|masyarakat|ditanam/i.test(Object.values(values).join(' '))) {
  throw Error('Live Workers AI translation validation failed.');
 }
 console.log('Live Workers AI translation check passed.');
} catch (error) {
 if (error.cause?.quota) {
  console.warn('::warning::Workers AI quota exhausted. Automatic English publication remains unavailable until quota is restored.');
 } else {
  throw error;
 }
}
