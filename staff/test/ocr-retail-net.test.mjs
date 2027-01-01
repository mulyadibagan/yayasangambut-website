import test from 'node:test';
import assert from 'node:assert/strict';
import {parseReading} from '../src/pjum-evidence.mjs';

const slip={document_type:'retail',currency:'IDR',total_item:75000,total_discount:5000,
 total_belanja:70000,cash_tendered:100000,change_due:30000,amount:100000};
test('use printed retail total only when discount and change both reconcile',()=>{
 for(const amount of [100000,75000,70000,null])assert.equal(parseReading({...slip,amount}).amount,70000);
 for(const bad of [{total_item:76000},{total_discount:0},{change_due:3000},{change_due:null},
  {paid_total:75000},{total_belanja:null},{amount:90000},{currency:'USD'},{slip_parts:[['A',5000],['B',65000]]}]){
  assert.equal(parseReading({...slip,...bad}).amount,null);
 }
 assert.equal(parseReading({currency:'IDR',amount:'Rp 100.000'}).amount,100000);
});
test('accept weekday slash in dated attendance sheets without relaxing calendar validation',()=>{
 assert.equal(parseReading({date_text:'Senin/ 28 Desember 2026'}).date,'2026-12-28');
 assert.equal(parseReading({date_text:'Senin/ 31 Februari 2026'}).date,null);
});
