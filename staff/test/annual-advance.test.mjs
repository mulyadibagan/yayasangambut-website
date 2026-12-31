import test from 'node:test';
import assert from 'node:assert/strict';
import {annualSeries} from '../src/annual-advance.mjs';
const records=[{type:'UM',documentNumber:'04/YG-APRDYN/12/2026'},{type:'PJUM',documentNumber:'03/YG-APRDYN/12/2026'},{type:'PJUM',documentNumber:'01/YG_ARC3/01/2027'}];
const now='2026-12-31T17:00:00Z';
test('UM and PJUM start independently at midnight WIB per project',()=>{
 for(const kind of ['UM','PJUM'])assert.equal(annualSeries(records,kind,'YG-APRDYN',now).next,'01/YG-APRDYN/01/2027');
 assert.equal(annualSeries(records,'UM','YG-APRDYN','2026-12-31T16:59:59Z').next,'05/YG-APRDYN/12/2026');
 assert.equal(annualSeries(records,'PJUM','YG_ARC3',now).next,'02/YG_ARC3/01/2027');
});
test('repeated archive entries do not consume extra numbers or reset in February',()=>{
 const r={type:'PJUM',documentNumber:'01/YG_APRDYN/01/2027'};
 const input=[...records,r,r];
 assert.equal(annualSeries(input,'PJUM','YG-APRDYN','2027-02-01').next,'02/YG-APRDYN/02/2027');
 assert.equal(annualSeries(input,'UM','YG-APRDYN',now).next,'01/YG-APRDYN/01/2027');
});
