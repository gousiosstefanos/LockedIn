'use strict';
const openWorkouts = new Set();
const calendarMonths = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
function pickHistoryMonth() {
  const [year, current] = month.split('-').map(Number);
  openEditor(
    'Calendar month',
    `<form id="month-picker">
    <div class="between">
      <button type="button" aria-label="Previous year" onclick="this.form.elements.year.stepDown()">‹</button>
      <input aria-label="Year" name="year" type="number" inputmode="numeric" min="1" max="9999" required value="${year}">
      <button type="button" aria-label="Next year" onclick="this.form.elements.year.stepUp()">›</button>
    </div>
    <div class="tabs month-grid">${joinHTML(
      calendarMonths,
      (name, i) => `<button type="button"
      aria-label="${name}" aria-pressed="${current === i + 1}" value="${i + 1}">${name.slice(0, 3)}</button>`
    )}</div>
    <div class="row"><button type="button" onclick="dialog.close()">Cancel</button>
      <button class="primary" type="submit">✓ Apply</button></div>
  </form>`
  );
  const form = dialog.querySelector('#month-picker');
  const months = form.querySelectorAll('.month-grid button');
  for (const button of months)
    button.onclick = () => {
      for (const option of months) option.setAttribute('aria-pressed', String(option === button));
    };
  form.onsubmit = (event) => {
    event.preventDefault();
    const selectedMonth = form.querySelector('[aria-pressed="true"]').value;
    month =
      String(form.elements.year.valueAsNumber).padStart(4, '0') + '-' + selectedMonth.padStart(2, '0');
    dialog.close();
    showHistory();
    document.querySelector('#history-month').focus({ preventScroll: true });
  };
}
function logPastWorkout() {
  if (db.active) return showNotice('Workout in progress', 'Finish the active workout first.');
  start('custom', true);
}
function monthWorkouts() {
  return ordered(db.workouts.filter((w) => w.date.startsWith(month + '-'))).reverse();
}

const historyWeekday = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' });

function historyCard(w, view) {
  // Popup expansion should not change which rows are open on the History tab.
  const open = view === 'day' || (view === 'latest' && openWorkouts.has(w.id));
  const track = view === 'latest'
    ? `ontoggle="this.open?openWorkouts.add('${w.id}'):openWorkouts.delete('${w.id}')"`
    : '';
  const date = new Date(w.date + 'T00:00:00Z');
  return `<div class="history-card" data-date="${w.date}">
    <details ${open ? 'open' : ''} ${track}>
      <summary>
        <time datetime="${w.date}">${date.getUTCDate()}<small>${historyWeekday.format(date)}</small></time>
        <span class="history-overview">
          <strong>${esc(w.name)}${w.deload ? ' <span class="deload">Deload</span>' : ''}</strong>
          <small>${setCount(count(w), true)} · ${volumeLabel(volumeTotals([w]))} · ${Math.round(w.duration / 60)}&nbsp;min</small>
        </span>
      </summary>
      ${joinHTML(
        w.items,
        (x) => `<details><summary>${esc(ex(x.id)?.name)}<small>${setCount(x.sets.length)}</small></summary>
        ${labelSets(x.sets)}${x.note ? '<p class="muted">' + esc(x.note) + '</p>' : ''}</details>`
      )}
      <div class="row"><button onclick="dialog.close();openSummary('${w.id}')">Summary</button>
      <button onclick="editWorkout('${w.id}')">Edit</button><button class="danger" onclick="deleteWorkout('${w.id}')">Delete</button></div>
    </details>
  </div>`;
}

function openHistoryDay(date) {
  const workouts = monthWorkouts().filter((w) => w.date === date);
  if (!workouts.length) return;
  const [year, mo, d] = date.split('-').map(Number);
  openEditor(
    `${d} ${calendarMonths[mo - 1]} ${year}`,
    `<div class="history-list">${joinHTML(workouts, (w) => historyCard(w, 'day'))}</div>`
  );
}

function openHistoryMonth() {
  const workouts = monthWorkouts();
  const [yr, mo] = month.split('-').map(Number);
  const name = calendarMonths[mo - 1];
  const last = new Date(month + '-01T00:00:00Z');
  last.setUTCMonth(mo, 0);
  let previousWeek;
  const rows = joinHTML(workouts, (w) => {
    const date = new Date(w.date + 'T00:00:00Z');
    // Match the calendar's Monday-to-Sunday weeks, clipped to this month.
    const monday = date.getUTCDate() - ((date.getUTCDay() + 6) % 7);
    let heading = '';
    if (monday !== previousWeek) {
      const firstDay = Math.max(1, monday);
      const lastDay = Math.min(last.getUTCDate(), monday + 6);
      const range = firstDay === lastDay ? firstDay : firstDay + ' – ' + lastDay;
      heading = `<h3>${range} ${name.slice(0, 3)}</h3>`;
      previousWeek = monday;
    }
    return heading + historyCard(w, 'month');
  });
  openEditor(`${name} ${yr}`, `<div class="history-list">${rows}</div>`);
  const total = document.createElement('small');
  total.textContent = workouts.length + (workouts.length === 1 ? ' workout' : ' workouts');
  dialog.querySelector('#editor-title').append(total);
}
function enableMonthSwipe(calendar) {
  let origin;
  calendar.ontouchstart = (event) => {
    origin = event.touches.length === 1 ? event.touches[0] : null;
  };
  calendar.ontouchcancel = () => {
    origin = null;
  };
  calendar.ontouchend = (event) => {
    if (!origin) return;
    const end = event.changedTouches[0],
      dx = end.clientX - origin.clientX,
      dy = end.clientY - origin.clientY;
    origin = null;
    if (Math.abs(dx) < 50 || Math.abs(dx) < 1.5 * Math.abs(dy)) return;
    event.preventDefault();
    const next = new Date(month + '-01T00:00:00Z');
    next.setUTCMonth(next.getUTCMonth() + (dx < 0 ? 1 : -1));
    if (next.getUTCFullYear() < 1 || next.getUTCFullYear() > 9999) return;
    month = next.toISOString().slice(0, 7);
    showHistory();
  };
}
function moveMonth(delta) {
  const d = new Date(month + '-01T00:00:00Z');
  d.setUTCMonth(d.getUTCMonth() + delta);
  if (d.getUTCFullYear() > 0 && d.getUTCFullYear() < 10000) {
    month = d.toISOString().slice(0, 7);
    showHistory();
  }
}
let historyPeriod = 'Month';
function switchHistoryPeriod(period) {
  historyPeriod = period;
  render();
  app.querySelector('.summary-period [aria-pressed="true"]').focus({ preventScroll: true });
}
function showHistory() {
  const today = day();
  const monthly = historyPeriod === 'Month';
  const header = `<div class="between history-heading"><h1>History</h1>
      ${monthly ? '<button class="plain accent" onclick="logPastWorkout()">+ Log a past workout</button>' : ''}
    </div>
    <div class="summary-period" role="group" aria-label="History period">
      ${joinHTML(['Month', 'Year'], (period) => `<button aria-pressed="${historyPeriod === period}" onclick="switchHistoryPeriod('${period}')">${period}</button>`)}
      ${monthly && month !== today.slice(0, 7) ? '<button class="report-today" onclick="month=day().slice(0,7);showHistory()">This month</button>' : ''}
    </div>`;
  if (historyPeriod === 'Year') {
    app.innerHTML = header + activity(completedLog());
    return;
  }
  const [yr, mo] = month.split('-').map(Number);
  const first = new Date(month + '-01T00:00:00Z');
  const start = (first.getUTCDay() + 6) % 7;
  first.setUTCMonth(mo, 0);
  const days = first.getUTCDate();
  const workouts = monthWorkouts();
  const trained = new Set(workouts.map((w) => w.date));
  app.innerHTML = `${header}
    <section class="history-calendar"><div class="between month-controls"><button aria-label="Previous month" onclick="moveMonth(-1)">‹</button><button id="history-month" class="between full" aria-haspopup="dialog" onclick="pickHistoryMonth()">
      <small>Calendar month</small><span>${calendarMonths[mo - 1]} ${yr}</span></button><button aria-label="Next month" onclick="moveMonth(1)">›</button></div>
    <div class="calendar">${joinHTML([...'MTWTFSS'], (d) => `<small>${d}</small>`)}${'<span></span>'.repeat(start)}
    ${joinHTML(
      Array.from({ length: days }, (_, i) => i + 1),
      (d) => {
        const date = month + '-' + String(d).padStart(2, '0'),
          logged = trained.has(date);
        const currentDay = date === today ? 'aria-current="date"' : '';
        if (!logged)
          return `<span class="day${date > today ? ' future' : ''}" ${currentDay}>${d}</span>`;
        return `<button class="day trained" aria-haspopup="dialog" aria-label="View workouts, ${d} ${calendarMonths[mo - 1]} ${yr}"
        ${currentDay} onclick="openHistoryDay('${date}')">${d}</button>`;
      }
    )}</div>
    </section>
    ${workouts.length ? `<div class="between history-latest">
      <h2>Latest workouts</h2>
      <button class="plain accent" aria-haspopup="dialog" onclick="openHistoryMonth()">View ${calendarMonths[mo - 1]} workouts</button>
    </div>
    <section class="history-list">${joinHTML(workouts.slice(0, 3), (w) => historyCard(w, 'latest'))}</section>`
      : '<p class="muted">No workouts logged for this month.</p>'}`;
  enableMonthSwipe(app.querySelector('.calendar'));
}
function editWorkout(id) {
  if (db.active) return showNotice('Workout in progress', 'Finish the active workout first.');
  dialog.close();
  db.active = structuredClone(db.workouts.find((w) => w.id === id));
  pruneWorkoutGroups(db.active.items);
  db.active.editing = true;
  editing = id;
  resetWorkoutView();
  save();
  changeTab('Workout');
}
async function deleteWorkout(id) {
  if (db.active?.editing && db.active.id === id)
    return showNotice(
      'Workout being edited',
      'Save or discard the changes in Workout before deleting this session.'
    );
  if (
    !(await showNotice(
      'Delete workout?',
      'This permanently removes the workout from your history.',
      'Delete workout',
      true
    ))
  )
    return;
  dialog.close();
  archiveCopy(db, 'Before deleting a workout');
  db.workouts = db.workouts.filter((w) => w.id !== id);
  openWorkouts.delete(id);
  save();
  render();
}
