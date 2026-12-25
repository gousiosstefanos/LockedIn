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
    timedCount: entries.filter((w) => w.duration > 0).length,
  };
}
function reportDetails(all, log = recordLog(all)) {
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
  const stats = [
    ['Workouts', fmt(data.n)],
    ['Training time', durationText(data.minutes)],
    ['Personal records', fmt(data.prs)],
  ];
  const highlights = [];
  if (data.top) highlights.push(['Most trained', data.top[0], setCount(data.top[1])]);
  if (data.best)
    highlights.push(['Best estimated 1RM gain', data.best.name, signed(data.best.delta) + '%']);
  const changes = [
    ['Workouts', signed(data.n - prev.n)],
    ['Time', signed(data.minutes - prev.minutes) + ' min'],
  ];
  if (prev.total.kg && !prev.total.incomplete && !data.total.incomplete)
    changes.push(['Volume', percentage(data.total.kg, prev.total.kg)]);
  const notes = [];
  if (data.timedCount === 1) notes.push('Time logged for 1 workout');
  else if (data.timedCount)
    notes.push(durationText(data.average) + ' avg. across ' + data.timedCount + ' workouts');
  if (totalWeeks) notes.push(onTarget + ' of ' + totalWeeks + ' weeks at ' + target + '+ workouts');
  return { stats, highlights, changes, notes, volume: volumeLabel(data.total), empty: !data.n };
}
function durationText(minutes) {
  const hours = Math.floor(minutes / 60),
    rest = minutes % 60;
  return hours ? hours + 'h' + (rest ? ' ' + rest + 'm' : '') : minutes + ' min';
}
const monthName = (m) => calendarMonths[Number(m.slice(5)) - 1] + ' ' + m.slice(0, 4);
function monthlyReport(all, log) {
  const options = [...new Set([day().slice(0, 7), ...all.map((w) => w.date.slice(0, 7))])]
    .sort()
    .reverse();
  if (!options.includes(reportMonth)) reportMonth = options[0];
  const { stats, highlights, changes, notes, volume, empty } = reportDetails(all, log);
  return `<section class="monthly-report">
   <div class="between report-heading"><h2>Monthly report</h2>
   <select aria-label="Report month" onchange="reportMonth=this.value;render()">${joinHTML(options, (m) => '<option value="' + m + '" ' + (m === reportMonth ? 'selected' : '') + '>' + monthName(m) + '</option>')}</select></div>
   ${
     empty
       ? '<p class="muted">No workouts logged this month yet.</p>'
       : `
   <div class="report-totals">${joinHTML([...stats, ['Volume', volume]], ([name, value]) => `<div><small>${name}</small><strong>${value}</strong></div>`)}</div>`
   }
   <details><summary>Report details</summary>
   ${joinHTML(highlights, ([label, name, value]) => `<p><small>${label}</small><br>${esc(name)} · ${value}</p>`)}
   ${joinHTML(notes, (n) => '<p class="muted">' + n + '</p>')}
   <p><small>Compared with ${monthName(shiftDate(reportMonth + '-01', -1).slice(0, 7))}</small><br>
   ${changes.map(([name, value]) => name + ' ' + value).join(' · ')}</p>
   </details>
   <button class="full" onclick="downloadReport()">Save report image</button>
  </section>`;
}
function downloadReport() {
  const { stats, highlights, changes, notes, volume } = reportDetails(completedLog());
  const canvas = document.createElement('canvas'),
    ctx = canvas.getContext('2d');
  canvas.width = 1080;
  canvas.height = 1350;
  const lime = '#c6fa54',
    muted = '#b6bac5';
  function panel(x, y, w, h, color, r = 32) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
  }
  function text(value, x, y, size, color = '#fafafa', weight = 700, width = 930, align = 'left') {
    ctx.fillStyle = color;
    ctx.font = weight + ' ' + size + 'px system-ui';
    ctx.textAlign = align;
    ctx.fillText(value, x, y, width);
  }
  panel(0, 0, 1080, 1350, '#101114', 0);
  text('LockedIn.', 64, 91, 46, lime);
  text('MONTHLY REPORT', 1016, 87, 26, muted, 600, 400, 'right');
  text(monthName(reportMonth), 64, 215, 90);
  panel(64, 272, 952, 234, '#1c1d22');
  text('Training volume', 102, 353, 34, muted, 500);
  text(volume, 100, 451, 86, lime, 800, 870);
  stats.forEach(([label, value], i) => {
    const x = 64 + 322 * i;
    panel(x, 531, 308, 161, '#1c1d22');
    text(value, x + 28, 609, 53, '#fafafa', 700, 253);
    text(label, x + 28, 656, 28, muted, 500, 253);
  });
  text(notes.join('  ·  '), 64, 755, 30, muted, 500, 952);
  highlights.forEach(([label, name, value], i) => {
    const y = 808 + i * 132;
    panel(64, y, 952, 116, '#1c1d22');
    text(label, 94, y + 42, 27, muted, 500);
    text(name, 94, y + 91, 39, '#fafafa', 700, 610);
    text(value, 984, y + 78, 40, lime, 700, 245, 'right');
  });
  text(
    'Compared with ' + monthName(shiftDate(reportMonth + '-01', -1).slice(0, 7)),
    64,
    1155,
    32,
    muted,
    500
  );
  changes.forEach(([label, value], i) => {
    const x = 64 + 322 * i;
    text(label, x, 1224, 29, muted, 500);
    text(value, x, 1283, 44, value.startsWith('+') ? lime : '#fafafa', 700, 300);
  });
  const a = document.createElement('a');
  a.download = 'LockedIn-' + reportMonth + '.png';
  a.href = canvas.toDataURL();
  a.click();
}
