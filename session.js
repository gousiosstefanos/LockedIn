'use strict';
let undoFrame = null;
function previousPlan(id, w) {
  const recent = previous(id, w);
  if (!w.routineId || !db.routines.find((r) => r.id === w.routineId)?.plans?.[id]) return recent;
  return (
    ordered()
      .reverse()
      .find((x) => x.routineId === w.routineId && before(x, w) && rows(x, id).length) || recent
  );
}
function editMachine(index) {
  const e = ex(db.active.items[index].id);
  openEditor(
    'Machine settings',
    `<form><label>${esc(e.name)}<input name="machine" placeholder="Gym, seat, pin or handle" maxlength="160" value="${esc(e.machine)}"></label><button class="full primary">Save settings</button></form>`
  );
  dialog.querySelector('form').onsubmit = (event) => {
    event.preventDefault();
    e.machine = event.target.elements.machine.value.trim();
    dialog.close();
    save();
    render();
  };
}
function useChallenge(i) {
  const item = db.active.items[i],
    e = currentExercise(item);
  const old = rows(previousPlan(item.id, db.active), item.id);
  const target = challenge(e, old);
  const set = item.sets.filter((s) => !s.warmup)[target.index];
  if (!set || set.done) return;
  rememberAction('target');
  if (target.kg != null) set.kg = String(target.kg);
  else set.reps = String(target.reps);
  save();
  render();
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
function logSet(e, set) {
  if (!set) return '—';
  const type = setType(set);
  const tag = type === 'normal' ? '' : `<small class="${type}">${setTypes[type].name}</small>`;
  if (set.seconds != null) return esc(set.seconds) + ' s' + tag;
  const kg = esc(set.kg);
  const load = e.kind === 'bodyweight' ? (+set.kg ? '+' + kg : 'BW') : kg;
  return `${load} × ${esc(set.reps)}${tag}`;
}

function logComparison(e, recent) {
  const timed = e.kind === 'timed';
  const units = timed ? 'Seconds' : e.kind === 'bodyweight' ? 'Added kg × reps' : 'kg × reps';
  const sessions = recent.map((w) => rows(w, e.id));
  const indices = Array.from({ length: Math.max(...sessions.map((s) => s.length)) }, (_, i) => i);
  const title = recent.length === 1 ? 'Last session' : 'Last ' + recent.length + ' sessions';
  const year = day().slice(0, 4);
  return `<div class="between"><h3 id="log-sessions">${title}</h3><small>${units}</small></div>
    <table aria-labelledby="log-sessions">
      <thead><tr><th scope="col">Set</th>${joinHTML(recent, (w) => {
        const [yr, mo, d] = w.date.split('-');
        const date = +d + ' ' + calendarMonths[+mo - 1].slice(0, 3);
        return `<th scope="col"><time datetime="${w.date}">${date}${yr === year ? '' : ' ' + yr}</time></th>`;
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
  return `<h3><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M6 3h12v6a6 6 0 0 1-12 0V3Zm0 2H2v1a5 5 0 0 0 5 5m11-6h4v1a5 5 0 0 1-5 5m-5 4v5m-4 1h8"/>
    </svg>Personal bests</h3>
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
  return group.slice(group.indexOf(item) + 1).find((x) => !complete(x));
}
function firstInGroup(item) {
  return item.group && db.active.items.find((x) => x.group === item.group && !complete(x));
}
function editSessionDetails() {
  const w = db.active;
  openEditor(
    'Session details',
    `<form>
      <label>Workout name<input name="title" value="${esc(w.name)}" required></label>
      <label class="date-picker">Workout date<input name="date" type="date" max="${day()}" value="${w.date}" required></label>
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
    if (w !== db.active || (name === w.name && date === w.date)) return;
    rememberAction('session details');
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
