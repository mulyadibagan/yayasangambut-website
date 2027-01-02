import test from 'node:test';
import assert from 'node:assert/strict';
import {bankId,paymentReport,staffKey} from '../src/payroll-data.mjs';
import {applyStaffTerms} from '../src/payroll-staff.mjs';
for(const y of [2026,2027])test('WIB payroll continuity '+y,()=>{
 const date=y+'-12-31',asOf=(y+1)+'-01-01',entry={index:8,date,debit:100,credit:0,reference:'ref'};
 const source=applyStaffTerms({asOf,savingYear:String(y),entries:[entry],bank:{account:'A',closing:100},generalSaving:50,policy:{},rows:[{year:y,expenseDate:date,staff:'Ali',claimAmount:150,paidAmount:100}]},[100,200].map((monthly_salary,i)=>({name:'Ali',staff_key:'ali',effective_month:i?(y+1)+'-02':y+'-12',monthly_salary})),asOf.slice(0,7));
 const id=bankId(source,entry);
 assert.equal(id,'bank:'+y+':8');
 const p={source_account:'A',bank_entry_id:id,paid_date:date,amount:100,reference:'ref',allocations:[{staff_id:staffKey('Ali'),amount:100}]};
 const r=paymentReport(source,[p]);
 assert.equal(r.staff[0].monthlySalary,100);
 assert.equal(r.salaryReserve,50);
 assert.equal(r.generalSaving,50);
 assert.equal(r.issues.length,0);
 assert.ok(paymentReport(source,[p,p]).issues.length);
});