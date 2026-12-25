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
function openHistoryDay(date) {
  const cards = app.querySelectorAll(`.history-card[data-date="${date}"] > details`);
  if (!cards.length) return;
  for (const card of cards) card.open = true;
  cards[0].querySelector('summary').focus({ preventScroll: true });
  cards[0].scrollIntoView({ block: 'start' });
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
  showHistory();
  app.querySelector('.summary-period [aria-pressed="true"]').focus({ preventScroll: true });
}
function showHistory() {
  const header = `<h1>History</h1>
    <div class="summary-period" role="group" aria-label="History period">
      ${joinHTML(['Month', 'Year'], (period) => `<button aria-pressed="${historyPeriod === period}" onclick="switchHistoryPeriod('${period}')">${period}</button>`)}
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
  const today = day(),
    current = today.slice(0, 7);
  const workouts = ordered(db.workouts.filter((w) => w.date.startsWith(month + '-'))).reverse();
  const trained = new Set(workouts.map((w) => w.date));
  app.innerHTML = `${header}
    <section><div class="between month-controls"><button aria-label="Previous month" onclick="moveMonth(-1)">‹</button><button id="history-month" class="between full" aria-haspopup="dialog" onclick="pickHistoryMonth()">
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
        return `<button class="day trained" aria-label="View workouts, ${d} ${calendarMonths[mo - 1]} ${yr}"
        ${currentDay} onclick="openHistoryDay('${date}')">${d}</button>`;
      }
    )}</div>
    <div class="between month-total"><strong>${workouts.length} workout${workouts.length === 1 ? '' : 's'}</strong>
      ${month !== current ? `<button class="plain compact accent" onclick="month=day().slice(0,7);showHistory()">This month</button>` : ''}</div></section>
    <button class="full" onclick="logPastWorkout()">+ Log a past workout</button>
    ${
      joinHTML(
        workouts,
        (w) => `<section class="history-card" data-date="${w.date}">
      <details ${openWorkouts.has(w.id) ? 'open' : ''} ontoggle="this.open?openWorkouts.add('${w.id}'):openWorkouts.delete('${w.id}')">
      <summary>
        <span class="history-overview">
          <span class="between"><strong>${esc(w.name)}</strong><small>${friendlyDate(w.date)}</small></span>
          <small>${setCount(count(w), true)} · ${volumeLabel(volumeTotals([w]))} · ${Math.round(w.duration / 60)} min</small>
        </span>
      </summary>
      ${joinHTML(
        w.items,
        (
          x
        ) => `<details><summary>${esc(ex(x.id)?.name)}<small>${setCount(x.sets.length)}</small></summary>
        ${labelSets(x.sets)}<p class="muted">${esc(x.note)}</p></details>`
      )}
      <div class="row"><button onclick="openSummary('${w.id}')">Summary</button>
      <button onclick="editWorkout('${w.id}')">Edit</button><button class="danger" onclick="deleteWorkout('${w.id}')">Delete</button></div>
      </details>
    </section>`
      ) || '<p class="muted">No workouts logged for this month.</p>'
    }`;
  enableMonthSwipe(app.querySelector('.calendar'));
}
function editWorkout(id) {
  if (db.active) return showNotice('Workout in progress', 'Finish the active workout first.');
  db.active = structuredClone(db.workouts.find((w) => w.id === id));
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
  archiveCopy(db, 'Before deleting a workout');
  db.workouts = db.workouts.filter((w) => w.id !== id);
  openWorkouts.delete(id);
  save();
  render();
}
