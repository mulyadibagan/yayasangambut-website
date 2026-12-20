export const aprilServiceReceipt={date:'2026-12-03',amount:195216000};

export function aprilCash(rows,year){
 const names=new Set(['april','aprilgroup','aprildayun','agroforestridayun','dayunapril']);
 const selected=rows.filter(r=>names.has(String(r.project||'').toLowerCase().replace(/[^a-z0-9]/g,''))&&(!year||r.year===year));
 return {incoming:selected.reduce((n,r)=>n+r.credit,0),outgoing:selected.reduce((n,r)=>n+r.debit,0),rows:selected};
}

export function aprilFunding(row){
 if(row.funding==='services'||row.funding==='activities')return row.funding;
 // Use reconciled bank references rather than inferring funding from the APRIL project label.
 if(row.date===aprilServiceReceipt.date&&row.credit===aprilServiceReceipt.amount*100&&(row.description||'').includes('RIAU ANDALAN PULP'))return 'services';
 if(row.debit>0&&/\b(?:pmbyrn|pembayaran)\s+jasa\s+tim\s+april\s+dayun\b/i.test(row.description)&&/\bUM\s+\d+\/YG-APRDYN\/\d{2}\/\d{4}\b/i.test(row.description))return 'services';
 if(row.credit>0&&/20261118CENAIDJA010O0267316311|20261119CENAIDJA010O0270734209|20261119CENAIDJA010O0270904473/.test(row.description))return 'activities';
 if(row.debit>0&&/\b0069903[78]\b/.test(row.description))return 'activities';
 return 'pending';
}

export function aprilCreditKind(row,refunds=new Map()){
 if(!row.credit)return 'out';
 const memo=[row.description,row.reference].join(' ');
 if((row.id&&refunds.get(row.id)===row.credit)||/\b(?:pengembalian|kembali|refund|sisa)\b.*\b(?:um|uang muka)\b/i.test(memo))return 'refund';
 if(/20261118CENAIDJA010O0267316311|20261119CENAIDJA010O0270734209|20261119CENAIDJA010O0270904473|RIAU ANDALAN PULP|\b(?:pencairan|termin)\b.*\bAPRIL\b/i.test(memo))return 'donor';
 return 'other';
}
