import {fail,now} from './core.mjs';
import {canonicalStaffName,displayStaffName} from './payroll-identity.mjs';

export function taxProfileInput(body) {
 const {name,year,married,dependents,ptkp}=body;
 if(typeof name!=='string'||!name.trim()||name.length>160||
    !Number.isInteger(year)||year<2000||year>2099||typeof married!=='boolean'||
    (dependents!==null&&(!Number.isInteger(dependents)||dependents<0||dependents>3))||
    (ptkp!==null&&!/^(TK|K)\/[0-3]$/.test(ptkp))) fail(400,'Periksa nama, tahun, status perkawinan, tanggungan, dan PTKP.');
 return {key:canonicalStaffName(name).toLowerCase(),name:displayStaffName(name),year,married,dependents,ptkp};
}

export async function payrollTaxProfiles(env) {
 return (await env.DB.prepare('SELECT name,tax_year,married,dependents,ptkp,updated_at FROM yg_payroll_tax_profiles ORDER BY tax_year DESC,name').all()).results;
}

export async function savePayrollTaxProfile(env,user,body) {
 const p=taxProfileInput(body);
 await env.DB.prepare(`INSERT INTO yg_payroll_tax_profiles
  (staff_key,tax_year,name,married,dependents,ptkp,actor,updated_at) VALUES (?,?,?,?,?,?,?,?)
  ON CONFLICT(staff_key,tax_year) DO UPDATE SET name=excluded.name,married=excluded.married,
  dependents=excluded.dependents,ptkp=excluded.ptkp,actor=excluded.actor,updated_at=excluded.updated_at`)
  .bind(p.key,p.year,p.name,Number(p.married),p.dependents,p.ptkp,user.id,now()).run();
}
