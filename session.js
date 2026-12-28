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
function recentLifts(id) {
  const e = ex(id),
    past = ordered().filter((w) => before(w, db.active) && rows(w, id).length),
    bests = recordHistory(past).highs.get(id);
  openEditor(
    e.name,
    `<p class="muted">${esc(e.machine)}</p>${bests ? '<h2>Personal bests</h2>' + joinHTML(Object.entries(bests), ([k, v]) => '<p>' + metricNames[k] + ' · ' + fmt(v.value) + ' ' + unit(k) + '</p>') : ''}
 <h2>Last three sessions</h2>${joinHTML(past.slice(-3).reverse(), (w) => '<section><strong>' + friendlyDate(w.date) + '</strong>' + labelSets(rows(w, id)) + '<p>' + esc(w.items.find((x) => x.id === id).note) + '</p></section>') || '<p>No previous working sets yet.</p>'}`
  );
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
