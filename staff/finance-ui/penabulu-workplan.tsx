const activities = [
  ['1.1.1', 'Perancangan dan pembangunan rumah jemur', 'Terlaksana', 'Ringkasan kegiatan, 13–16 Juni 2026'],
  ['1.1.2', 'Pengadaan dan instalasi mesin pengupas kopi', 'Terlaksana', 'Ringkasan kegiatan, 16–18 Juli 2026'],
  ['1.1.3', 'Penyusunan dan penerapan SOP micro-mill', 'Terlaksana', 'Ringkasan kegiatan, 24–26 Juli 2026'],
  ['1.2.1', 'Pelatihan panen, pascapanen dan pengendalian mutu kopi', 'Terlaksana', 'Ringkasan kegiatan dan lampiran bukti laporan Q2'],
  ['1.2.2', 'Pelatihan pengemasan, branding dan pemasaran', 'Terlaksana', 'Ringkasan kegiatan dan lampiran bukti laporan Q2'],
  ['1.3.1', 'Pembangunan menara dan distribusi air untuk nursery', 'Terlaksana', 'Ringkasan kegiatan, 21–24 Juni 2026'],
  ['1.3.2', 'Produksi dan perawatan bibit pertanian gambut', 'Pelaksanaan dilaporkan', 'Ringkasan kegiatan terlampir dalam laporan Q2'],
  ['1.4.1', 'Rencana pemasaran, kemitraan dan pendampingan manajemen usaha', 'Belum terverifikasi', 'Tercantum di rencana kerja'],
  ['2.1.1', 'Perbaikan atau penambahan sekat kanal', 'Pelaksanaan dilaporkan', 'PJUM rehabilitasi sekat kanal dan EWS'],
  ['2.1.2', 'Mekanisme pemeliharaan sekat kanal berbasis komunitas', 'Belum terverifikasi', 'Tercantum di rencana kerja'],
  ['2.2.1', 'Instalasi dua titik monitoring TMAT dan FDRS', 'Pelaksanaan dilaporkan', 'PJUM rehabilitasi sekat kanal dan EWS'],
  ['2.2.2', 'Pelatihan monitoring hidrologi dan pengisian logbook', 'Belum terverifikasi', 'Tercantum di rencana kerja'],
] as const;

export default function PenabuluWorkplan() {
  return <section className="spm-workplan" aria-labelledby="penabulu-workplan">
    <div className="spm-workplan-heading"><div>
      <h3 id="penabulu-workplan">Pelaksanaan kegiatan Penabulu</h3>
      <p>12 kegiatan dari Annex 2 Rencana Kerja. Bukti diperiksa sampai 4 Desember 2026.</p>
    </div></div>
    <div className="spm-workplan-summary">
      {['Terlaksana', 'Pelaksanaan dilaporkan', 'Belum terverifikasi'].map(status =>
        <span key={status}><small>{status}</small><b>{activities.filter(row => row[2] === status).length} kegiatan</b></span>)}
    </div>
    <div className="spm-workplan-table">
      <div className="spm-workplan-row head"><span>Kode</span><span>Kegiatan</span><span>Status</span><span>Dasar status</span></div>
      {activities.map(([code, activity, status, evidence]) => <article key={code} className="spm-workplan-row">
        <div><code>{code}</code></div><div><b>{activity}</b></div><div>{status}</div><p>{evidence}</p>
      </article>)}
    </div>
  </section>;
}
