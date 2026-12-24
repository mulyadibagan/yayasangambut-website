// Compare only fields printed on the public receipt. The donation ID fixes its number.
export const matchingReceipt = `SELECT f.version FROM yg_donation_files f
 JOIN yg_donation_events e ON e.donation_id=f.request_id AND e.version=f.version
 WHERE f.request_id=d.id AND f.purpose='receipt-public-v2' AND f.version<=d.version
 AND json_extract(e.payload,'$.donor') IS json_extract(d.payload,'$.donor')
 AND json_extract(e.payload,'$.date') IS json_extract(d.payload,'$.date')
 AND json_extract(e.payload,'$.amount') IS json_extract(d.payload,'$.amount')
 AND coalesce(json_extract(e.payload,'$.reference'),'')=coalesce(json_extract(d.payload,'$.reference'),'')
 ORDER BY f.version DESC LIMIT 1`;
