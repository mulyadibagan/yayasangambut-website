// Shared by the private React layout and the server-rendered Finance workspaces.
export const sections=[
 ['Ringkasan',[
  ['/#ringkasan','Dashboard'],['/#kas-proyek','Kas Proyek'],['/#gaji-tim','Gaji Tim']
 ]],
 ['Transaksi',[
  ['/advances','UM & PJUM'],['/advances/claims','KPB'],['/#status-um','Status UM dan PJUM'],
  ['/donations','Donasi'],['/invoices','Invoice'],['/payroll','Pengajuan gaji']
 ]],
 ['Bank & Rekonsiliasi',[
  ['/bank','Lembar Kas'],['/journal?view=rekonsiliasi-bank','Rekonsiliasi mutasi'],['/journal/pekanbaru','Mandiri Pekanbaru'],['/#riwayat-mutasi','Riwayat mutasi'],['/closing-2026','Rekonsiliasi']
 ]],
 ['Akuntansi',[
  ['/journal','Jurnal Umum'],['/journal?view=buku-besar','Buku besar'],['/journal?view=saldo#saldo-awal','Saldo awal & akun'],['/controls','Kontrol pembukuan']
 ]],
 ['Laporan',[
  ['/reports','Penerimaan & pengeluaran'],['/project-income','Penerimaan proyek'],['/payroll/report','Pembayaran gaji'],['/#arsip-transaksi','Arsip transaksi'],['/email-sync','Sinkronisasi email']
 ]]
];
export function activeRoute(path,search){
 const base=path.replace(/^\/finance/,'').replace(/\/$/,'');
 const view=new URLSearchParams(search).get('view');
 if(base==='/journal'&&view&&view!=='jurnal'){
  if(view==='saldo')return '/journal?view=saldo#saldo-awal';
  return '/journal?view='+(view==='rekonsiliasi'?'rekonsiliasi-bank':view);
 }
 if(base==='/payroll/staff'||base==='/payroll/guide')return '/payroll';
 if(base.startsWith('/advances/claims/'))return '/advances/claims';
 return base;
}
