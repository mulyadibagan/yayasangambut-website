// Preserve the signed whole-rupiah audit. Apply the approved 2026 precision
// bridge on read only, identically for the ledger and Mandiri controls.
export function preciseOpening(opening) {
 if(!opening || Number(opening.year)!==2026 || !Array.isArray(opening.rows))return opening;
 const find=code=>opening.rows.filter(r=>r.code===code);
 const [bank]=find('1102'),[net]=find('3101');
 if(find('1102').length!==1||find('3101').length!==1||
    bank.date!=='2026-01-01'||net.date!==bank.date||bank.c!==0||net.d!==0||
    !Number.isSafeInteger(bank.d)||!Number.isSafeInteger(net.c)||net.c<1)return opening;
 const match=/GL revisi menunjukkan satu saldo rekening eksternal Rp\s*([\d.]+),(\d{2})\b/i.exec(bank.notes);
 if(!match)return opening;
 const sen=Number(match[1].replaceAll('.','')+match[2]);
 if(!Number.isSafeInteger(sen)||bank.d*100-sen!==35)return opening;
 return {...opening,precisionNote:'Penyesuaian presisi saldo awal 2026 sesuai GL revisi Mandiri · debit 3101 dan kredit 1102 masing-masing Rp0,35. Saldo audit tetap tersimpan dalam rupiah penuh.',
  debit:(opening.debit*100-35)/100,credit:(opening.credit*100-35)/100,
  rows:opening.rows.map(r=>r===bank?{...r,d:sen/100}:r===net?{...r,c:(r.c*100-35)/100}:r)};
}
