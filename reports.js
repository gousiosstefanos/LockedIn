'use strict';
let summaryPeriod = 'week',
  reportDate = '',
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
function weekLabel(start) {
  const end = shiftDate(start, 6);
  const label = new Date(start).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: start.slice(0, 4) === end.slice(0, 4) ? undefined : 'numeric',
    timeZone: 'UTC',
  });
  return label + ' – ' + bestDate.format(new Date(end));
}
function summaryRange(today) {
  const anchor = reportDate || today;
  if (summaryPeriod === 'week') {
    const start = weekStart(anchor),
      previous = shiftDate(start, -7);
    return {
      start,
      end: start === weekStart(today) ? today : shiftDate(start, 6),
      previous,
      label: weekLabel(start),
    };
  }
  if (summaryPeriod === 'month') {
    const month = anchor.slice(0, 7),
      start = month + '-01';
    const previous = shiftDate(start, -1).slice(0, 7);
    const last = new Date(start);
    last.setUTCMonth(last.getUTCMonth() + 1, 0);
    return {
      start,
      end: month === today.slice(0, 7) ? today : last.toISOString().slice(0, 10),
      previous: previous + '-01',
      label: monthName(month),
    };
  }
  const year = anchor.slice(0, 4);
  return {
    start: year + '-01-01',
    end: today.startsWith(year) ? today : year + '-12-31',
    previous: String(+year - 1).padStart(4, '0') + '-01-01',
    label: year,
  };
}
function streakAt(all, end) {
  const weeks = new Set(all.filter((w) => w.date <= end).map((w) => weekStart(w.date)));
  let monday = weekStart(end);
  if (!weeks.has(monday)) monday = shiftDate(monday, -7);
  let streak = 0;
  while (weeks.has(monday)) {
    streak++;
    monday = shiftDate(monday, -7);
  }
  return streak;
}
function durationText(minutes) {
  const hours = Math.floor(minutes / 60),
    rest = minutes % 60;
  return hours ? hours + 'h' + (rest ? ' ' + rest + 'm' : '') : minutes + ' min';
}
const monthName = (m) => calendarMonths[Number(m.slice(5)) - 1] + ' ' + m.slice(0, 4);
function showReport(period, date = '') {
  const today = day();
  if (date && (!validDate(date) || date > today)) return;
  summaryPeriod = period;
  reportDate = date;
  if (summaryRange(today).end === today) reportDate = '';
  render();
  document.querySelector('#report-date')?.focus({ preventScroll: true });
}
function moveReport(direction) {
  const range = summaryRange(day());
  showReport(summaryPeriod, direction < 0 ? range.previous : shiftDate(range.end, 1));
}
function pickReportDate() {
  const today = day(),
    date = reportDate || today,
    week = summaryPeriod === 'week';
  const fields = week
    ? `<label class="date-picker">Any day in the week<input name="date" type="date" required min="0001-01-01" max="${today}" value="${date}"></label>
 <p class="muted" role="status"></p>`
    : `
 <label>Year<input type="number" inputmode="numeric" name="year" required min="1" max="${today.slice(0, 4)}" value="${+date.slice(0, 4)}"></label>
 ${summaryPeriod === 'month' ? `<label>Month<select name="month">${joinHTML(calendarMonths, (name, i) => `<option value="${String(i + 1).padStart(2, '0')}" ${i + 1 === +date.slice(5, 7) ? 'selected' : ''}>${name}</option>`)}</select></label>` : ''}`;
  openEditor(
    'Choose ' + summaryPeriod,
    `<form id="report-picker">${fields}<button class="primary full">Apply</button></form>`
  );
  const form = dialog.querySelector('#report-picker'),
    { date: chosen, year, month: monthInput } = form.elements;
  form.oninput = () => {
    if (week) {
      form.querySelector('[role=status]').textContent =
        validDate(chosen.value) && chosen.value <= today ? weekLabel(weekStart(chosen.value)) : '';
    } else if (monthInput) {
      for (const option of monthInput.options)
        option.disabled = +year.value === +today.slice(0, 4) && option.value > today.slice(5, 7);
      if (monthInput.selectedOptions[0]?.disabled) monthInput.value = today.slice(5, 7);
      syncPicker(monthInput);
    }
  };
  form.oninput();
  form.onsubmit = (event) => {
    event.preventDefault();
    const selected = week
      ? chosen.value
      : String(year.valueAsNumber).padStart(4, '0') + '-' + (monthInput?.value || '01') + '-01';
    if (!validDate(selected) || selected > day())
      return showNotice('Check date', 'Choose a current or past period.');
    dialog.close();
    showReport(summaryPeriod, selected);
  };
}
function overviewReport(all, log) {
  const range = summaryRange(day());
  const entries = all.filter((w) => w.date >= range.start && w.date <= range.end);
  const total = volumeTotals(entries);
  const minutes = Math.round(sumBy(entries, (w) => w.duration) / 60);
  const stats = [
    ['Workouts', fmt(entries.length)],
    ['Training volume', volumeLabel(total), 'volume'],
    ['New records', fmt(sumBy(entries, (w) => log.get(w.id).length))],
    ['Weekly training streak', streakAt(all, range.end) + ' wk'],
    ['Training time', durationText(minutes)],
    ['Working sets', fmt(sumBy(entries, count)), 'working'],
  ];
  const labels = { week: 'Week', month: 'Month', year: 'Year' };
  const current = range.end === day();
  return `<section class="overview-report" aria-labelledby="training-summary">
 <h2 id="training-summary" class="overview-title">${statIcon('summary')}Training summary</h2>
 <div class="summary-period" role="group" aria-label="Summary period">${joinHTML(Object.entries(labels), ([key, label]) => `<button aria-pressed="${summaryPeriod === key}" onclick="showReport('${key}')">${label}</button>`)}
 ${current ? '' : '<button class="report-today" onclick="showReport(summaryPeriod)">Today</button>'}</div>
 <div class="report-navigation">
 <button aria-label="Previous ${summaryPeriod}" onclick="moveReport(-1)" ${range.previous < '0001-01-01' ? 'disabled' : ''}>‹</button>
 <button id="report-date" aria-haspopup="dialog" onclick="pickReportDate()">${range.label}</button>
 <button aria-label="Next ${summaryPeriod}" onclick="moveReport(1)" ${current ? 'disabled' : ''}>›</button>
 </div>
 <div class="tiles">${joinHTML(stats, ([name, value, topic]) => tile(name, value, topic))}</div>
 ${total.incomplete ? volumeNotice : ''}
 </section>`;
}
