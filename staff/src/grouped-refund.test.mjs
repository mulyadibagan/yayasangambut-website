import assert from 'node:assert/strict';
import {refundAliases,integrateFinance,groupedRefundReview} from './finance-integration.mjs';
const number='02/YG_PPR/06/26';
const um={id:'a',type:'UM',documentNumber:number,project:'PENABULU',amount:50000000};
const other={...um,id:'b',project:'RESTO'};
const report={id:'p',type:'PJUM',umNumber:number,project:um.project,advanceAmount:um.amount,actualAmount:49915000,status:'Draf'};
const parent=(rows,r=report)=>integrateFinance([...rows,r],[],null).records.find(v=>v.id==='p').parentUmId;
assert.equal(parent([other,um]),'a');
assert.ok(!parent([other]));
assert.ok(!parent([um,{...um,id:'c'}]));
assert.ok(!parent([um],{...report,advanceAmount:5000000}));
const reports=['a','b'].map((id,i)=>({id,approved:true,url:'doc'+id,amount:[71650000,63791500][i],number:id}));
const settlements=reports.map((v,i)=>({reportId:v.id,kind:'refund',amount:[210000,18500][i],date:i?'2026-06-02':null}));
const r={id:'u',number:'UM',paid:true,reports,settlements,approved:135441500,refund:228500,amount:135670000};
const debit={id:'2026:51',project:'ARC3',date:'2026-05-05',credit:0,debit:r.amount};
const review=(x={},rows=[debit])=>groupedRefundReview({id:'ARC3'},{...r,...x},rows);
assert.match(review(),/2026:51.*belum terverifikasi untuk a/);
assert.doesNotMatch(review({},[debit,debit]),/Kandidat/);
assert.doesNotMatch(review({},[{...debit,project:'RESTO'}]),/Kandidat/);
assert.doesNotMatch(review({refund:0}),/sesuai UM/);
assert.doesNotMatch(review({settlements:[settlements[0],settlements[0]]}),/sesuai UM/);
assert.doesNotMatch(review({underReview:1}),/sesuai UM/);

const url='https://docs.google.com/spreadsheets/d/abcdefghijklmnopqrstuv/edit';
const parentRow={type:'UM',id:'group',project:'ARC3',amount:135670000,status:'Dicairkan'};
const child={type:'PJUM',id:'one',parentUmId:'group',project:'ARC3',documentUrl:url,status:'Disetujui',
 advanceAmount:71860000,actualAmount:71650000,bankAmount:210000,bankStatus:'Cocok',sourceVerifiedReturn:true};
const sibling={...child,id:'two',documentUrl:url.replace('abc','xyz'),advanceAmount:63810000,
 actualAmount:63791500,bankAmount:18500,bankDate:'2026-06-02'};
const credit={id:'2026:53',project:'ARC3',date:'2026-05-20',reference:'99101',debit:0,credit:21000000,evidence:[{url}]};
function checkDate(rows,extra={},first=child){
 const data=integrateFinance([parentRow,first,sibling],[],{rows,...extra});
 const req=data.projects.find(v=>v.id==='ARC3').requests[0];
 assert.equal(req.refund,22850000);
 assert.equal(req.settlements.length,2);
 assert.equal(req.approved,13544150000);
 return req.settlements.find(x=>x.reportId==='one').date;
}
assert.equal(checkDate([credit]),credit.date);
for(const change of [{project:'RESTO'},{credit:21000001},{dateIssue:true},{date:'2026-02-30'},{evidence:[]},{reference:''}])
 assert.equal(checkDate([{...credit,...change}]),null);
assert.equal(checkDate([credit,{...credit,id:'2026:54'}]),null);
assert.equal(checkDate([credit],{verifiedReturns:[{index:53,pjumId:'different'}]}),null);
assert.equal(checkDate([credit],{}, {...child,bankDate:'2026-05-21'}),'2026-05-21');

const copy=url.replace('abc','def');
const copied={...credit,evidence:[{url:copy}]};
const keys=new Set();
for(const link of [url,copy]){
 const bytes=new TextEncoder().encode(link.split('/d/')[1].split('/')[0]);
 keys.add(Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex'));
}
const aliases=await refundAliases([child],[copied],keys);
assert.equal(aliases.size,2);
assert.equal(checkDate([copied]),null);
assert.equal(checkDate([copied],{refundAliases:aliases}),credit.date);
assert.equal(checkDate([copied,{...credit,id:'2026:54'}],{refundAliases:aliases}),null);
assert.equal(checkDate([{...copied,project:'RESTO'}],{refundAliases:aliases}),null);
assert.equal(checkDate([copied],{refundAliases:aliases,verifiedReturns:[{index:53,pjumId:'other'}]}),null);
assert.equal(checkDate([copied],{refundAliases:aliases},{...child,bankReference:'other'}),null);
assert.equal((await refundAliases([child],[copied])).size,0);
