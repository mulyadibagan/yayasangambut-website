import test from 'node:test';
import assert from 'node:assert/strict';
import {personalFinance} from '../src/personal-finance.mjs';
const me={id:'z',email:'zamharier@yayasangambut.org'};
const db={prepare(sql){
 assert.ok(sql.startsWith('SELECT'));
 let key;
 return {bind(v){key=v;return this},async first(){return {setting_value:JSON.stringify({closing:{projects:[{key:'APRIL',incoming:15000000,outgoing:8000000,balance:7000000},{key:'HIDDEN',balance:7654321}]}})}},
 async all(){
 if(sql.includes('yg_advance_requests')){
  assert.ok(sql.includes('WHERE creator=?'));assert.equal(key,me.id);
  return {results:[{creator:'z',id:'example',title:'UM kegiatan <desa>',total:3000,status:'disbursed'},{creator:'x',title:'PRIVATE'}]};
 }
 if(sql.includes('yg_expense_claims')){
  assert.ok(sql.includes('WHERE applicant_email=?'));assert.equal(key,me.email);
  return {results:[{applicant_email:me.email,id:3,title:'Biaya transport',amount:1000,status:'paid'},{applicant_email:'x',title:'PRIVATE'}]};
 }
 return {results:[{setting_value:JSON.stringify({source:'one',pkuKey:'one',posted:true,cashKey:'JPIK-GCI-2027',amount:500000000,debit:'1102.02 · Mandiri Tabungan Bisnis KCP Pekanbaru Nangka',date:'2026-12-30'})}]};
 }};
}};
test('Zamharir gets only scoped projects and personal documents',async()=>{
 const r=await personalFinance({DB:db},me);
 assert.match(r.headers.get('Cache-Control'),/no-store/);
 const html=await r.text();
 assert.match(html,/UM kegiatan &lt;desa&gt;/);assert.match(html,/Biaya transport/);
 assert.match(html,/Rp5[.]000[.]000/);assert.match(html,/Rp7[.]000[.]000/);
 assert.doesNotMatch(html,/PRIVATE|HIDDEN|7[.]654[.]321|Buku besar|Mutasi Rekening/);
 for(const u of [{...me,disabled:true},{...me,email:'x'},null])await assert.rejects(personalFinance({DB:db},u));
});
