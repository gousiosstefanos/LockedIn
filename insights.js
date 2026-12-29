'use strict';
const completedLog = () => ordered().filter((w) => w.date <= day());
const sumBy = (list, get) => list.reduce((sum, x) => sum + get(x), 0);
function shiftDate(date, delta) {
  const d = new Date(date + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}
const weekStart = (d) => shiftDate(d, -((new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7));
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
 <label class="check"><input type="checkbox" ${includeSecondary ? 'checked' : ''} onchange="includeSecondary=this.checked;render()">Include secondary muscle estimates</label>
 <small>${includeSecondary ? 'Each secondary muscle counts for half a set per working set.' : 'Primary muscles only.'} Unset targets use the busiest muscle as the scale.</small>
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
      <details class="optional-fields">
        <summary>Set targets per muscle <small></small></summary>
        <small>Enter weekly sets for any muscle. Clear a number to remove that target.</small>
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
    db.weekTarget = +fd.get('frequency');
    db.muscleTargets = Object.fromEntries(
      fd
        .getAll('sets')
        .map((v, i) => [muscles[i], +v])
        .filter((x) => x[1])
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
function coach(all) {
  const lines = [];
  for (const e of db.exercises.filter((x) => !x.deleted && x.kind !== 'timed')) {
    const history = all.filter((w) => rows(w, e.id).length),
      last = history.at(-1);
    if (!last || last.date < cutoff(14)) continue;
    const old = rows(history.at(-2), e.id),
      now = rows(last, e.id);
    const p = last.items.find((x) => x.id === e.id).plan;
    const challenge = nextTarget(prescribed(e, p), now);
    const gained = old.length && sameLoads(now, old) ? totalReps(now) - totalReps(old) : 0;
    const line =
      gained > 0
        ? '+' + gained + ' reps at the same load. '
        : plateau(history.map((w) => rows(w, e.id)))
          ? 'Possible plateau. '
          : '';
    if (line || challenge) lines.push({ date: last.date, id: e.id, text: line + challenge });
  }
  return `<section class="week-card"><h2 class="overview-title">${coachLogo}LockedIn Coach</h2>
 ${joinHTML(lines.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3), (x) => `<div class="list-item insight"><strong>${esc(ex(x.id).name)}</strong><small>${esc(x.text)}</small></div>`) || '<small>Log working sets to see recent changes and optional targets.</small>'}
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
