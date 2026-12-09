const programUrl = 'https://webgisyg.id/dayun.html#perjalanan-program';
const scheduleUrl = 'https://webgisyg.id/data/dayun-program.json';
const escape = value => String(value ?? '').replace(/[&<>"']/g, character =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[character]);
const rupiah = new Intl.NumberFormat('id-ID', {
  style: 'currency', currency: 'IDR', maximumFractionDigits: 0
});
const amount = value => Number.isFinite(value) ? rupiah.format(value) : '—';
const monthNames = ['Okt 2026', 'Nov 2026', 'Des 2026', 'Jan 2027', 'Feb 2027', 'Mar 2027',
  'Apr 2027', 'Mei 2027', 'Jun 2027', 'Jul 2027', 'Agu 2027', 'Sep 2027'];
const stages = {planned: 'Rencana', in_progress: 'Berjalan', completed: 'Terlaksana'};
const cell = value => '<td>' + escape(value) + '</td>';

export async function loadDayunSchedule() {
  const response = await fetch(scheduleUrl, {signal: AbortSignal.timeout(8000)});
  if (!response.ok) throw Error('Jadwal WebGIS tidak tersedia');
  const schedule = await response.json();
  if (schedule.program?.id !== 'PRG-DAYUN-KUPS-2026' || !Array.isArray(schedule.timeline)
    || !schedule.timeline.length || !Array.isArray(schedule.timelineObjectives)) {
    throw Error('Format jadwal WebGIS tidak sesuai');
  }
  return schedule;
}

export function dayunWorkplanPage(schedule, source) {
  const period = source?.budgetSummary;
  const terminOne = period?.periodStart?.startsWith('2026-10-')
    && period?.periodEnd?.startsWith('2026-12-');
  const budgetByCode = new Map((source?.activities ?? [])
    .filter(activity => !activity.management).map(activity => [activity.code, activity]));
  const objectives = new Map(schedule?.timelineObjectives.map(group => [group.codes[0], group.title]));
  const rows = (schedule?.timeline ?? []).map(item => {
    const budget = budgetByCode.get(item.code);
    const active = terminOne && budget?.periodBudget > 0;
    const state = !source ? 'Anggaran belum tersedia' : !budget ? 'Perlu pemetaan'
      : active ? 'Termin 1' : terminOne ? 'RAB proposal' : 'Termin 1 belum terverifikasi';
    const months = item.months.map(month => {
      const label = monthNames[month - 1];
      const stage = stages[item.progress?.[month]?.status];
      return label && (stage ? label + ' · ' + stage : label);
    }).filter(Boolean).join(', ');
    const group = objectives.get(item.code);
    const heading = group ? '<tr class="objective"><th colspan="8" scope="rowgroup">' + escape(group) + '</th></tr>' : '';
    return heading + '<tr><th scope="row"><small>' + escape(item.code) + '</small>'
      + escape(item.title) + '</th>' + cell(months) + cell(state)
      + cell(amount(budget?.annualBudget)) + cell(amount(active ? budget.periodBudget : null))
      + cell(amount(active ? (budget.legacyUm ?? 0) + (budget.disbursed ?? 0) : null))
      + cell(amount(active ? budget.reported : null)) + cell(amount(active ? budget.remaining : null)) + '</tr>';
  }).join('');

  return `<!doctype html>
<html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Jadwal dan anggaran APRIL Dayun · YG Finance</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f3f7f4;color:#17382a;font:15px/1.5 system-ui,sans-serif}
main{max-width:1320px;margin:auto;padding:clamp(16px,4vw,48px)}h1{line-height:1.1;font-size:clamp(26px,4vw,42px);margin:12px 0}
nav{display:flex;flex-wrap:wrap;gap:12px 22px;margin:16px 0 24px}a{color:#185b42;font-weight:650}
.workplan{background:#fff;border:1px solid #cbdcd2;border-radius:12px;overflow:auto}
table{width:100%;min-width:980px;border-collapse:collapse;text-align:left;font-size:14px}
th,td{padding:10px 12px;border-bottom:1px solid #e1ebe4;vertical-align:top}
thead th{background:#205540;color:#fff}tbody th{min-width:215px}td:nth-child(n+4){white-space:nowrap;text-align:right;font-variant-numeric:tabular-nums}
.objective th{background:#e6efe8}small{display:block;color:#446959;font-weight:700}p{max-width:78ch}
</style></head><body><main>
<h1>Jadwal dan anggaran APRIL Dayun</h1>
<nav aria-label="Tautan proyek"><a href="${programUrl}">Jadwal publik Dayun</a>
<a href="/finance/advances/budget">RAB dan dokumen termin</a>
<a href="/finance/advances?project=APRIL">UM dan PJUM APRIL</a></nav>
<p>Jadwal Oktober 2026–September 2027. Termin 1 mencakup Oktober–Desember 2026. Pagu RAB proposal menjadi acuan perencanaan untuk kegiatan yang belum masuk termin. Sisa pagu Termin 1 memperhitungkan komitmen UM.</p>
${!source ? '<p role="status">Anggaran proyek sementara belum dapat dimuat. Muat ulang untuk mencoba kembali.</p>' : ''}
${source && !terminOne ? '<p role="status">Pagu Termin 1 belum dapat ditampilkan karena periode pada tabel anggaran aktif berbeda atau belum diisi.</p>' : ''}
${schedule ? `<div class="workplan" tabindex="0" role="region" aria-label="Jadwal dan anggaran per kegiatan"><table>
<thead><tr><th scope="col">Kegiatan</th><th scope="col">Jadwal</th><th scope="col">Sumber pagu</th>
<th scope="col">RAB proposal</th><th scope="col">Pagu Termin 1</th><th scope="col">UM cair</th>
<th scope="col">PJUM dilaporkan</th><th scope="col">Sisa pagu Termin 1</th></tr></thead><tbody>${rows}</tbody></table></div>`
: '<p role="status">Jadwal Dayun sementara belum dapat dimuat. Muat ulang untuk mencoba kembali.</p>'}
</main></body></html>`;
}
