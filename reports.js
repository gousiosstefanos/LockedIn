'use strict';
let reportMonth = day().slice(0, 7),
  activityYear = day().slice(0, 4);
function activity(all) {
  const years = [...new Set([day().slice(0, 4), ...all.map((w) => w.date.slice(0, 4))])]
    .sort()
    .reverse();
  if (!years.includes(activityYear)) activityYear = years[0];
  const first = activityYear + '-01-01';
  const counts = new Map();
  const monthly = Array(12).fill(0);
  let yearCount = 0;
  let firstWorkout;
  const today = day();
  for (const { date } of all) {
    if (!date.startsWith(activityYear + '-')) continue;
    if (!firstWorkout || date < firstWorkout) firstWorkout = date;
    yearCount++;
    counts.set(date, (counts.get(date) || 0) + 1);
    monthly[Number(date.slice(5, 7)) - 1]++;
  }
  const through = today.startsWith(activityYear + '-') ? today : activityYear + '-12-31';
  // Count both endpoints and avoid projecting a full week's pace from just a few days.
  const days = firstWorkout ? (Date.parse(through) - Date.parse(firstWorkout)) / 86400000 + 1 : 0;
  const weeklyAverage = yearCount / Math.max(1, days / 7);
  const peak = Math.max(...monthly);
  const busiest = calendarMonths.filter((_, i) => peak && monthly[i] === peak);
  const monthLabel =
    busiest.length > 1 ? busiest.map((name) => name.slice(0, 3)).join(', ') : busiest[0] || '—';
  let cells = '<i></i>'.repeat((new Date(first + 'T00:00:00Z').getUTCDay() + 6) % 7);
  for (let i = 0; i < 366; i++) {
    const date = shiftDate(first, i);
    if (!date.startsWith(activityYear)) break;
    const count = counts.get(date) || 0;
    cells +=
      '<i title="' +
      date +
      ' · ' +
      count +
      '" class="' +
      (count > 1 ? 'multiple' : count ? 'once' : date > day() ? 'later' : '') +
      '"></i>';
  }
  return `<section><h2>Activity calendar</h2>
 <label>Activity year<select onchange="activityYear=this.value;render()">${joinHTML(years, (y) => '<option ' + (y === activityYear ? 'selected' : '') + '>' + y + '</option>')}</select></label>
 <dl class="activity-summary">
   <div><dt>Total workouts</dt><dd>${yearCount}</dd></div>
   <div><dt>Avg. workouts / week</dt><dd>${fmt(weeklyAverage)}</dd></div>
   <div><dt>Most active month${busiest.length > 1 ? 's' : ''}</dt><dd>${monthLabel}${peak ? ' · ' + peak + (peak === 1 ? ' workout' : ' workouts') + (busiest.length > 1 ? ' each' : '') : ''}</dd></div>
 </dl>
 <div class="between"><small>Jan</small><small>Apr</small><small>Jul</small><small>Oct</small><small>Dec</small></div>
 <div class="heatmap" role="img" aria-label="${yearCount} workouts during ${activityYear}">${cells}</div>
 <small>Green = one session · Lime = two or more</small></section>`;
}
function monthlyData(all, month, log) {
  const entries = all.filter((w) => w.date.slice(0, 7) === month),
    total = volumeTotals(entries),
    muscles = [...muscleCounts(entries)].sort((a, b) => b[1] - a[1]);
  let best;
  for (const e of db.exercises) {
    const values = entries
      .map((w) => {
        const sets = rows(w, e.id);
        return sets.length ? sessionStrength(sets, e, w.date) : NaN;
      })
      .filter(Number.isFinite);
    if (values.length < 2 || values[0] <= 0) continue;
    const delta = (100 * (values.at(-1) - values[0])) / values[0];
    if (delta > 0 && (!best || delta > best.delta)) best = { name: e.name, delta };
  }
  const minutes = Math.round(sumBy(entries, (w) => w.duration) / 60);
  return {
    n: entries.length,
    minutes,
    total,
    prs: sumBy(entries, (w) => log.get(w.id).length),
    best,
    top: muscles[0],
    average: averageDuration(entries),
  };
}
function monthLines(all, log = recordLog(all)) {
  const data = monthlyData(all, reportMonth, log),
    prev = monthlyData(all, shiftDate(reportMonth + '-01', -1).slice(0, 7), log);
  const target = db.weekTarget || 3;
  const end = shiftDate(weekStart(day()), -1);
  let totalWeeks = 0,
    onTarget = 0;
  for (
    let sunday = shiftDate(weekStart(reportMonth + '-01'), 6);
    sunday.startsWith(reportMonth) && sunday <= end;
    sunday = shiftDate(sunday, 7)
  ) {
    const monday = shiftDate(sunday, -6);
    if (all.filter((w) => w.date >= monday && w.date <= sunday).length >= target) onTarget++;
    totalWeeks++;
  }
  return [
    data.n + ' workouts · ' + data.minutes + ' min',
    data.average + ' min average (recorded durations)',
    volumeLabel(data.total) + ' volume',
    data.prs + ' personal records',
    totalWeeks ? onTarget + ' / ' + totalWeeks + ' weeks at ' + target + '+ workouts' : '',
    data.top ? 'Most trained · ' + data.top[0] + ' (' + data.top[1] + ' sets)' : '',
    data.best ? 'Best 1RM gain · ' + data.best.name + ' ' + signed(data.best.delta) + '%' : '',
    'Compared with the previous month',
    signed(data.n - prev.n) + ' workouts · ' + signed(data.minutes - prev.minutes) + ' min',
    prev.total.kg && !prev.total.incomplete && !data.total.incomplete
      ? percentage(data.total.kg, prev.total.kg) + ' volume'
      : '',
  ].filter(Boolean);
}
function monthlyReport(all, log) {
  const options = [...new Set([day().slice(0, 7), ...all.map((w) => w.date.slice(0, 7))])]
    .sort()
    .reverse();
  if (!options.includes(reportMonth)) reportMonth = options[0];
  return `<section><h2>Monthly report</h2><label>Report month<select onchange="reportMonth=this.value;render()">${joinHTML(options, (m) => '<option ' + (m === reportMonth ? 'selected' : '') + '>' + m + '</option>')}</select></label>
 ${joinHTML(monthLines(all, log), (line) => '<p>' + esc(line) + '</p>')}
 <button class="full" onclick="downloadReport()">Save report image</button></section>`;
}
function downloadReport() {
  const canvas = document.createElement('canvas'),
    ctx = canvas.getContext('2d');
  canvas.width = 1080;
  canvas.height = 1320;
  ctx.fillStyle = '#101114';
  ctx.fillRect(0, 0, 1080, 1320);
  ctx.fillStyle = '#c6fa54';
  ctx.font = 'bold 58px system-ui';
  ctx.fillText('LockedIn.', 70, 120);
  ctx.fillStyle = '#fafafa';
  ctx.font = 'bold 82px system-ui';
  ctx.fillText(reportMonth, 70, 260);
  monthLines(completedLog()).forEach((line, i) => {
    ctx.font = i === 0 ? 'bold 52px system-ui' : '40px system-ui';
    ctx.fillStyle = line.startsWith('Compared') ? '#c6fa54' : '#fafafa';
    ctx.fillText(line, 70, 400 + i * 91, 935);
  });
  const a = document.createElement('a');
  a.download = 'LockedIn-' + reportMonth + '.png';
  a.href = canvas.toDataURL();
  a.click();
}
