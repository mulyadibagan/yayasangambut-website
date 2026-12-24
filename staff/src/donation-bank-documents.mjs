import {matchingReceipt} from './receipt-match.mjs';
export const donationDocumentsQuery = `
 SELECT d.id,d.seq,d.created_at,json_extract(d.payload,'$.bankId') AS bankId,
        json_extract(d.payload,'$.date') AS date,json_extract(d.payload,'$.amount') AS amount,
        a.web_url AS archiveUrl
 FROM yg_donations d
 LEFT JOIN yg_donation_files f ON f.request_id=d.id AND f.version=(${matchingReceipt}) AND f.purpose='receipt-public-v2'
 LEFT JOIN yg_donation_drive a ON a.file_id=f.id AND a.status='archived'
 WHERE json_extract(d.payload,'$.bankId') IS NOT NULL`;

export function receiptEvidence(receipt,fallback){
 const url=URL.parse(receipt.archiveUrl);
 const archived=url?.origin==='https://drive.google.com' && url.pathname.startsWith('/file/d/');
 if(!archived && !fallback)return null;
 return {label:'Kuitansi DON/'+receipt.created_at.slice(0,4)+'/'+String(receipt.seq).padStart(5,'0'),
         url:archived?url.href:fallback, origin:'system'};
}
