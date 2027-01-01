'use strict';
let undoFrame = null;
function planHistory(id, w, log = ordered()) {
  const recent = log.filter((x) => !x.deload && before(x, w) && rows(x, id).length);
  if (!db.routines.find((r) => r.id === w.routineId)?.plans?.[id]) return recent;
  const matches = recent.filter((x) => x.routineId === w.routineId);
  // A routine with only drop sets so far has no progression history of its own.
  return matches.some((x) => rows(x, id).some(regularSet)) ? matches : recent;
}
function previousPlan(id, w) {
  return planHistory(id, w).at(-1);
}
function editMachine(index) {
  const e = ex(db.active.items[index].id);
  openEditor(
    'Equipment notes',
    `<form><label>${esc(e.name)} <small>Optional</small><input name="machine" placeholder="e.g. Seat 4, wide grip" maxlength="160" value="${esc(e.machine)}"></label><button class="full primary">Save notes</button></form>`
  );
  dialog.querySelector('form').onsubmit = (event) => {
    event.preventDefault();
    e.machine = event.target.elements.machine.value.trim();
    dialog.close();
    save();
    render();
  };
}
function rememberAction(label) {
  undoFrame = { label, active: structuredClone(db.active), timer: structuredClone(db.timer), expanded };
}
function undoAction() {
  if (!undoFrame || undoFrame.active.id !== db.active?.id) return;
  db.active = undoFrame.active;
  db.timer = undoFrame.timer;
  expanded = undoFrame.expanded;
  undoFrame = null;
  dialog.close();
  document.querySelector('#toast').hidden = true;
  save();
  render();
}
function logSet(e, set, showUnit = false) {
  if (!set) return '—';
  const type = setType(set);
  const tag = type === 'normal' ? '' : `<small class="${type}">${setTypes[type].name}</small>`;
  if (set.seconds != null) return esc(set.seconds) + ' s' + tag;
  const kg = esc(set.kg);
  const load = e.kind === 'bodyweight' ? (+set.kg ? '+' + kg : 'BW') : kg;
  const unit = showUnit && load !== 'BW' ? ' kg' : '';
  return `${load}${unit} × ${esc(set.reps)}${tag}`;
}

function logComparison(e, recent) {
  const timed = e.kind === 'timed';
  const units = timed ? 'Seconds' : e.kind === 'bodyweight' ? 'Extra weight (kg) × reps' : 'kg × reps';
  const sessions = recent.map((w) => rows(w, e.id));
  const indices = Array.from({ length: Math.max(...sessions.map((s) => s.length)) }, (_, i) => i);
  const title = recent.length === 1 ? 'Last session' : 'Last ' + recent.length + ' sessions';
  const year = day().slice(0, 4);
  return `<div class="between"><h3 id="log-sessions">${title}</h3><small>${units}</small></div>
    <table aria-labelledby="log-sessions">
      <thead><tr><th scope="col">Set</th>${joinHTML(recent, (w) => {
        const [yr, mo, d] = w.date.split('-');
        const date = +d + ' ' + calendarMonths[+mo - 1].slice(0, 3);
        return `<th scope="col"><time datetime="${w.date}">${date}${yr === year ? '' : ' ' + yr}</time>${w.deload ? '<br><span class="deload">Deload</span>' : ''}</th>`;
      })}</tr></thead>
      <tbody>${joinHTML(
        indices,
        (i) =>
          `<tr><th scope="row">${i + 1}</th>${joinHTML(sessions, (sets) => `<td>${logSet(e, sets[i])}</td>`)}</tr>`
      )}</tbody>
      <tfoot><tr><th scope="row">Total</th>${joinHTML(sessions, (sets) => {
        const total = timed ? measures.time(sets) : totalReps(sets);
        return `<td>${total} ${timed ? 's' : total === 1 ? 'rep' : 'reps'}</td>`;
      })}</tr></tfoot>
    </table>`;
}

function logRecords(e, bests) {
  if (!bests) return '';
  return `<h3>${statIcon('trophy', 17)}Personal bests</h3>
    <dl>${joinHTML(Object.entries(bests), ([key, record]) => {
      const added = e.kind === 'bodyweight' && (key === 'weight' || key === 'strength');
      const name = key === 'volume' ? 'Best volume' : metricNames[key];
      return `<div><dt>${name}</dt><dd>${fmt(record.value)} <span>${added ? 'kg added' : unit(key)}</span></dd></div>`;
    })}</dl>`;
}

function recentLifts(id) {
  const e = ex(id);
  const past = ordered().filter((w) => before(w, db.active) && rows(w, id).length);
  const recent = past.slice(-3).reverse();
  const bests = recordHistory(past).highs.get(id);
  openEditor(
    e.name,
    `<div class="exercise-logs">${
      recent.length
        ? logComparison(e, recent) + logRecords(e, bests)
        : '<p class="muted">No previous working sets yet.</p>'
    }</div>`
  );
  const subtitle = document.createElement('small');
  subtitle.textContent = [e.muscle, e.machine].filter(Boolean).join(' · ');
  dialog.querySelector('#editor-title').append(subtitle);
}
function pairExercise(i) {
  const item = db.active.items[i],
    next = db.active.items[i + 1];
  if (!item.group && (!item.sets.length || !next?.sets.length)) return;
  rememberAction('superset');
  if (item.group) {
    const group = item.group;
    for (const x of db.active.items) if (x.group === group) delete x.group;
  } else if (next) {
    item.group = next.group = next.group || uid();
  }
  dialog.close();
  save();
  render();
}
// Cycle through unfinished partners, then start a new round.
function nextInGroup(item) {
  const group = item.group ? db.active.items.filter((x) => x.group === item.group) : [];
  return group.slice(group.indexOf(item) + 1).find(unfinished);
}
function firstInGroup(item) {
  return item.group && db.active.items.find((x) => x.group === item.group && unfinished(x));
}
function editSessionDetails() {
  const w = db.active;
  openEditor(
    'Session details',
    `<form>
      <label>Workout name<input name="title" value="${esc(w.name)}" required></label>
      <label class="date-picker">Workout date<input name="date" type="date" max="${day()}" value="${w.date}" required></label>
      <label class="check"><input type="checkbox" name="deload" ${w.deload ? 'checked' : ''}>Deload workout</label>
      <small>Counts toward weekly goals and volume. LockedIn Coach skips this session for progression.</small>
      <button class="primary full">Save details</button>
    </form>`
  );
  dialog.querySelector('form').onsubmit = (event) => {
    event.preventDefault();
    const fields = event.currentTarget.elements;
    const name = fields.title.value.trim();
    const date = fields.date.value;
    if (!name) return showNotice('Workout name', 'Enter a workout name.');
    if (!validDate(date) || date > day())
      return showNotice('Check date', 'Choose today or an earlier date.');
    dialog.close();
    const deload = fields.deload.checked;
    if (w !== db.active || (name === w.name && date === w.date && deload === !!w.deload)) return;
    rememberAction('session details');
    if (deload) w.deload = true;
    else delete w.deload;
    w.name = name;
    w.date = date;
    save();
    render();
  };
}

function updateSessionDate(input) {
  if (!validDate(input.value) || input.value > day()) {
    input.value = db.active.date;
    return showNotice('Check date', 'Choose today or an earlier date.');
  }
  rememberAction('date change');
  db.active.date = input.value;
  save();
  render();
}

function showUndo() {
  const button = app.querySelector('.undo-action');
  if (!button || !undoFrame) return;
  button.disabled = false;
  button.title = 'Undo ' + undoFrame.label;
  button.setAttribute('aria-label', button.title);
}
const elapsedSet = (start) => Math.max(1, Math.round((Date.now() - start) / 1000));
function timeSet(i, j) {
  const s = db.active.items[i].sets[j];
  if (s.clock) return toggleSet(i, j);
  if (db.active.items.some((x) => x.sets.some((s) => s.clock)))
    return showNotice('Stopwatch running', 'Stop the current timed set first.');
  rememberAction('stopwatch');
  s.clock = Date.now();
  db.timer = null;
  save();
  render();
}
