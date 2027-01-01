'use strict';
const completedLog = () => ordered().filter((w) => w.date <= day());
const sumBy = (list, get) => list.reduce((sum, x) => sum + get(x), 0);
function shiftDate(date, delta) {
  const d = new Date(date + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}
const weekStart = (d) => shiftDate(d, -((new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7));
// A target change applies from Monday. Keep the previous value for older weeks,
// including workouts logged later with an earlier date.
function setWeeklyTarget(log, target, today = day()) {
  const previous = log.weekTarget || 3;
  if (previous !== target) {
    const before = weekStart(today);
    const history = (log.weekTargetHistory || []).filter((entry) => entry.before <= before);
    if (history.at(-1)?.before !== before) history.push({ before, target: previous });
    log.weekTargetHistory = history;
  }
  log.weekTarget = target;
}

const hasWorkingSet = (w) => w.items.some((item) => item.sets.some(working));

function goalStreak(log, end, today = day()) {
  const counts = new Map();
  for (const w of log.workouts) {
    if (w.date > end || w.date > today || !hasWorkingSet(w)) continue;
    const week = weekStart(w.date);
    counts.set(week, (counts.get(week) || 0) + 1);
  }
  const history = log.weekTargetHistory || [];
  let change = 0, current = 0, best = 0, last;
  for (const week of [...counts.keys()].sort()) {
    while (change < history.length && week >= history[change].before) change++;
    const target = history[change]?.target ?? (log.weekTarget || 3);
    if (counts.get(week) < target) continue;
    current = last && shiftDate(last, 7) === week ? current + 1 : 1;
    best = Math.max(best, current);
    last = week;
  }
  const monday = weekStart(end);
  // A past Sunday closes the week. Today still has time left, even on Sunday.
  const closed = end < today && shiftDate(monday, 6) === end;
  if (last !== monday && (closed || last !== shiftDate(monday, -7))) current = 0;
  return { current, best, workouts: counts.get(monday) || 0 };
}

function averageDuration(ws) {
  const timed = ws.filter((w) => w.duration > 0);
  return timed.length ? Math.round(sumBy(timed, (w) => w.duration) / timed.length / 60) : 0;
}
let musclePeriod = 'week',
  includeSecondary = false;
const secondarySetCredit = 0.5;
function muscleCounts(ws, secondary = false) {
  const counts = new Map();
  function add(m, n) {
    if (n) counts.set(m, (counts.get(m) || 0) + n);
  }
  for (const w of ws)
    for (const x of w.items) {
      const e = ex(x.id),
        n = x.sets.filter(working).length;
      add(e.muscle, n);
      if (secondary) for (const s of e.secondary || []) add(s.name, n * secondarySetCredit);
    }
  return counts;
}
function musclePanel(all) {
  const start = weekStart(day()),
    month = day().slice(0, 7) + '-01';
  const from = { week: start, previous: shiftDate(start, -7), rolling: cutoff(7), month }[musclePeriod];
  const to = musclePeriod === 'previous' ? shiftDate(start, -1) : day();
  const factor = musclePeriod === 'month' ? 7 / (1 + (Date.parse(to) - Date.parse(from)) / 86400000) : 1;
  const counts = muscleCounts(
    all.filter((w) => w.date >= from && w.date <= to),
    includeSecondary
  );
  const names = new Set([...counts.keys(), ...Object.keys(db.muscleTargets || {})]);
  const max = Math.max(1, ...counts.values()) * factor;
  return `<section><div class="between"><h2 class="overview-title">${statIcon('muscle')}Sets by muscle</h2><button class="compact" onclick="editTargets()">Targets</button></div>
 <label>Volume period<select onchange="musclePeriod=this.value;render()">${joinHTML(Object.entries({ week: 'This week', previous: 'Last week', rolling: 'Last 7 days', month: 'Month to date · weekly average' }), ([key, name]) => '<option value="' + key + '" ' + (musclePeriod === key ? 'selected' : '') + '>' + name + '</option>')}</select></label>
 <div class="help-heading"><label class="check"><input type="checkbox" ${includeSecondary ? 'checked' : ''} onchange="includeSecondary=this.checked;render()">Include secondary muscle estimates</label>${helpButton('estimates')}</div>
 ${
   joinHTML([...names], (m) => {
     const n = (counts.get(m) || 0) * factor,
       target = Object.hasOwn(db.muscleTargets || {}, m) ? db.muscleTargets[m] : null;
     return (
       '<p class="between">' +
       esc(m) +
       '<strong>' +
       fmt(n) +
       (target ? ' / ' + target : '') +
       '</strong></p><div class="bar"><i style="width:' +
       Math.min(100, (n * 100) / (target || max)) +
       '%"></i></div>'
     );
   }) || '<p class="muted">No working sets in this period.</p>'
 }</section>`;
}
function editTargets() {
  const muscles = [
    ...new Set([
      ...db.exercises.flatMap((e) => [e.muscle, ...(e.secondary || []).map((s) => s.name)]),
      ...Object.keys(db.muscleTargets || {}),
    ]),
  ].sort();
  openEditor(
    'Weekly targets',
    `<form>
      <label class="frequency-label" for="target-frequency">Workouts per week</label>
      <div class="weekly-adjust">
        <button type="button" aria-label="Decrease weekly goal">&minus;</button>
        <input id="target-frequency" name="frequency" type="number" inputmode="numeric" min="1" max="99" required value="${db.weekTarget || 3}">
        <button type="button" aria-label="Increase weekly goal">+</button>
      </div>
      <div class="help-heading"><label class="check"><input type="checkbox" name="deloadWeek" ${db.deloadWeek === weekStart(day()) ? 'checked' : ''}>Deload week</label>${helpButton('deload')}</div>
      <details class="optional-fields">
        <summary>Set targets per muscle <small></small></summary>
        <div class="help-heading target-hint"><small>Enter weekly sets. You can change or clear any target later.</small></div>
        <div class="measurements">${joinHTML(muscles, (m) =>
          `<label>${esc(m)}<input type="number" inputmode="numeric" min="1" max="999" name="sets" value="${esc(db.muscleTargets?.[m] ?? '')}"></label>`
        )}</div>
      </details>
      <div class="dialog-actions"><button class="primary full">Save targets</button></div>
    </form>`
  );
  const form = dialog.querySelector('form');
  const frequency = form.elements.frequency;
  const [less, more] = form.querySelectorAll('.weekly-adjust button');
  const details = form.querySelector('details');
  const count = details.querySelector('summary small');
  const targets = details.querySelectorAll('input');
  function refresh() {
    less.disabled = frequency.valueAsNumber <= 1;
    more.disabled = frequency.valueAsNumber >= 99;
    const active = [...targets].filter((input) => input.value && input.validity.valid).length;
    count.textContent = active ? active + ' active' : 'Optional';
  }
  less.onclick = () => {
    frequency.stepDown();
    refresh();
  };
  more.onclick = () => {
    frequency.stepUp();
    refresh();
  };
  form.oninput = refresh;
  details.addEventListener('invalid', () => { details.open = true; }, true);
  refresh();
  form.onsubmit = (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const weekly = +fd.get('frequency');
    const sets = fd.getAll('sets');
    if (!integer(weekly, 1, 99))
      return showNotice('Check weekly goal', 'Enter a whole number between 1 and 99 workouts.');
    if (sets.some((v) => v !== '' && !integer(+v, 1, 999))) {
      details.open = true;
      return showNotice('Check muscle targets', 'Enter a whole number between 1 and 999 sets or leave the field blank.');
    }
    if (fd.has('deloadWeek')) db.deloadWeek = weekStart(day());
    else delete db.deloadWeek;
    setWeeklyTarget(db, weekly);
    db.muscleTargets = Object.fromEntries(
      sets.map((v, i) => [muscles[i], +v]).filter((x) => x[1])
    );
    save();
    dialog.close();
    render();
    app.querySelector('.week-target')?.focus({ preventScroll: true });
  };
}
const coachLogo = `<svg class="coach-logo" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">
  <g transform="rotate(-12 16 16)">
    <circle cx="4.5" cy="19" r="3.1" stroke="currentColor" stroke-width="2.5" fill="none"/>
    <path d="M14 9h4v3h4V9h9v6l-8 3A9 9 0 1 1 14 9Z"/>
    <circle cx="14" cy="18" r="4.2" fill="#141711"/>
    <path stroke="currentColor" stroke-linecap="round" fill="none" stroke-width="2.3" d="M20 5V2m-5 4-2-2m12 2 2-2"/>
  </g>
</svg>`;
function coachAdvice(item, history, liveTypes) {
  return nextTarget(currentExercise(item), history.map((w) => rows(w, item.id)), liveTypes);
}
function adviceLine(e, target) {
  return `<div class="list-item insight"><strong>${esc(e.name)}</strong>
    <span class="accent">${esc(target.title)}</span><small>${esc(target.detail)}</small></div>`;
}
function summaryCoach(w, past, comparisons, recordCount) {
  const lines = [];
  let reached = 0;
  for (const { e } of comparisons) {
    if (e.deleted || e.kind === 'timed') continue;
    const item = w.items.find((x) => x.id === e.id);
    const history = planHistory(e.id, w, past);
    // Score every exercise against its pre-workout target, even beyond the three suggestions.
    const target = coachAdvice(item, history);
    if (target && coachReached(target, item.sets)) reached++;
    if (lines.length < 3) {
      const next = coachAdvice(item, [...history, w]);
      if (next) lines.push(adviceLine(e, next));
    }
  }
  if (!lines.length && !reached) return '';
  const improved = comparisons.filter((c) => c.status === 'Improved').length;
  const maintained = comparisons.filter((c) => c.status === 'Maintained').length;
  const recap = [
    reached && `<strong class="accent">✓ ${reached} Coach target${reached === 1 ? '' : 's'} reached</strong>`,
    recordCount && `${statIcon('trophy', 16)}${recordCount} personal record${recordCount === 1 ? '' : 's'}`,
    improved && `${improved} exercise${improved === 1 ? '' : 's'} improved`,
    maintained && `${maintained} exercise${maintained === 1 ? '' : 's'} maintained`,
  ].filter(Boolean);
  return `<section class="week-card summary-coach">
    <h2 class="overview-title">${coachLogo}LockedIn Coach</h2>
    ${recap.length ? `<ul class="coach-recap">${joinHTML(recap, (line) => `<li>${line}</li>`)}</ul>` : ''}
    ${lines.length ? '<h3>Next session</h3>' + lines.join('') : ''}</section>`;
}
function coach(all) {
  const lines = [];
  for (const e of db.exercises.filter((x) => !x.deleted && x.kind !== 'timed')) {
    const history = all.filter((w) => !w.deload && rows(w, e.id).some(regularSet)),
      last = history.at(-1);
    if (!last || last.date < cutoff(14)) continue;
    const item = last.items.find((x) => x.id === e.id);
    const target = coachAdvice(item, [...planHistory(e.id, last, history), last]);
    if (target) lines.push({ date: last.date, e, target });
  }
  return `<section class="week-card"><h2 class="overview-title">${coachLogo}LockedIn Coach</h2>
 ${joinHTML(lines.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3), (x) => adviceLine(x.e, x.target)) || '<small>Complete your planned sets to see optional targets here.</small>'}
 </section>`;
}
function showExercise(id) {
  rememberProgressExercise(id);
  statsPage = 'Exercise';
  changeTab('Statistics');
}
function goalAchieved(e, goal = e.goal) {
  return completedLog().find((w) => goalMet(goal, rows(w, e.id)))?.date;
}
function archiveGoal(e) {
  if (!e.goal) return;
  (db.goalHistory ??= []).push({ ...e.goal, id: e.id, date: day(), reached: goalAchieved(e) || null });
}
function removeGoal(id) {
  const e = ex(id);
  archiveGoal(e);
  delete e.goal;
  dialog.close();
  save();
  render();
}
function goalLog() {
  const past = [
    ...(db.goalHistory || []),
    ...db.exercises
      .filter((e) => e.goal && goalAchieved(e))
      .map((e) => ({ ...e.goal, id: e.id, reached: goalAchieved(e) })),
  ];
  return past.length
    ? '<details><summary>Goal history · ' +
        past.length +
        '</summary>' +
        joinHTML(
          [...past].reverse(),
          (g) =>
            '<p>' +
            esc(ex(g.id).name) +
            ' · ' +
            goalLabel(g) +
            '<br><small>' +
            (g.reached ? 'Reached ' + friendlyDate(g.reached) : 'Archived ' + friendlyDate(g.date)) +
            '</small></p>'
        ) +
        '</details>'
    : '';
}
