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
  return timed.length ? Math.round(sumBy(timed, (w) => w.duration) / 60) : 0;
}
let musclePeriod = 'week',
  includeSecondary = false;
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
      if (secondary) for (const s of e.secondary || []) add(s.name, (n * s.share) / 100);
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
  return `<section><div class="between"><h2>Sets by muscle</h2><button class="compact" onclick="editTargets()">Targets</button></div>
 <label>Volume period<select onchange="musclePeriod=this.value;render()">${joinHTML(Object.entries({ week: 'This week', previous: 'Last week', rolling: 'Last 7 days', month: 'Month to date · weekly average' }), ([key, name]) => '<option value="' + key + '" ' + (musclePeriod === key ? 'selected' : '') + '>' + name + '</option>')}</select></label>
 <label class="check"><input type="checkbox" ${includeSecondary ? 'checked' : ''} onchange="includeSecondary=this.checked;render()">Include secondary muscle estimates</label>
 <small>${includeSecondary ? 'Shares are set per exercise in Settings.' : 'Primary muscles only.'} Unset targets use the busiest muscle as the scale.</small>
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
    `<form><label>Workouts per week<input name="frequency" type="number" min="1" max="99" required value="${db.weekTarget || 3}"></label>
 <p class="muted">Set a weekly number of sets. Leave a field blank to remove its target.</p><div class="measurements">${joinHTML(muscles, (m) => '<label>' + esc(m) + '<input type="number" min="1" max="999" name="sets" value="' + esc(db.muscleTargets?.[m] ?? '') + '"></label>')}</div>
 <button class="primary full">Save targets</button></form>`
  );
  dialog.querySelector('form').onsubmit = (e) => {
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
  };
}
// Only an explicit failure tag counts. Legacy numeric effort entries are archival.
function failureStats(workouts, id) {
  const muscles = new Map();
  let total = 0,
    failed = 0;
  for (const w of workouts)
    for (const item of w.items) {
      if (id && item.id !== id) continue;
      for (const set of item.sets) {
        if (!working(set)) continue;
        total++;
        if (set.tag !== 'failure') continue;
        failed++;
        const muscle = ex(item.id).muscle;
        muscles.set(muscle, (muscles.get(muscle) || 0) + 1);
      }
    }
  return { total, failed, rate: total ? (100 * failed) / total : null, muscles };
}
const failureRate = (stats) => (stats.rate === null ? '—' : fmt(stats.rate) + '%');
function failureTrend(workouts, id) {
  const start = weekStart(day());
  return (
    '<h3>Weekly failure rate</h3>' +
    joinHTML([0, 1, 2, 3], (offset) => {
      const from = shiftDate(start, -7 * offset),
        to = shiftDate(from, 7);
      const counts = failureStats(
        workouts.filter((w) => w.date >= from && w.date < to),
        id
      );
      return `<p class="between"><small>${offset ? 'Week of ' + friendlyDate(from) : 'This week'}</small><span>${counts.failed} / ${counts.total} · ${failureRate(counts)}</span></p>
 <div class="bar"><i style="width:${counts.rate ?? 0}%"></i></div>`;
    })
  );
}
function failurePanel(workouts, id) {
  const current = id ? workouts : workouts.filter((w) => w.date >= weekStart(day()));
  const stats = failureStats(current, id);
  const muscles = [...stats.muscles].sort((a, b) => b[1] - a[1]);
  return `<p class="between">Working sets<strong>${stats.total}</strong></p>
 <p class="between">Failure sets<strong>${stats.failed}</strong></p>
 <p class="between">Failure rate<strong class="accent">${failureRate(stats)}</strong></p>
 <small>Only completed working sets tagged F count as failures.</small>
 ${!id && muscles.length ? '<h3>Failure sets by primary muscle</h3>' + joinHTML(muscles, ([name, n]) => '<p class="between">' + esc(name) + '<strong>' + n + '</strong></p>') : ''}
 ${failureTrend(workouts, id)}`;
}
function failureOverview(all) {
  return (
    '<section><details><summary>Failure training · This week</summary>' +
    failurePanel(all) +
    '</details></section>'
  );
}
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
  const n = all.filter((w) => w.date >= weekStart(day())).length;
  return `<section class="week-card"><h2>LockedIn Coach</h2><p>${n} of ${db.weekTarget || 3} workouts this week · ${averageDuration(all.filter((w) => w.date >= cutoff(30)))} min average over 30 days</p>
 ${joinHTML(lines.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3), (x) => `<button class="list-item insight" onclick="showExercise('${x.id}')"><strong>${esc(ex(x.id).name)}</strong><small>${esc(x.text)}</small></button>`) || '<small>Log working sets to see recent changes and optional targets.</small>'}
 <small>Based on your saved log · calculated on this device</small></section>`;
}
function showExercise(id) {
  selected = id;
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
function eventsFor(all, log) {
  const events = [];
  all.forEach((w, i) => {
    if ([1, 10, 25, 50, 100].includes(i + 1) || (i + 1) % 100 === 0)
      events.push({ date: w.date, text: i === 0 ? 'First workout' : i + 1 + ' workouts logged' });
    for (const record of log.get(w.id))
      events.push({ date: w.date, text: ex(record.id).name + ' · ' + recordText(record) });
  });
  for (const goal of [
    ...(db.goalHistory || []),
    ...db.exercises
      .filter((e) => e.goal)
      .map((e) => ({ ...e.goal, id: e.id, reached: goalAchieved(e) })),
  ]) {
    if (goal.reached)
      events.push({ date: goal.reached, text: 'Goal · ' + ex(goal.id).name + ' · ' + goalLabel(goal) });
  }
  return events.sort((a, b) => b.date.localeCompare(a.date));
}
let eventLimit = 12;
function timeline(all, log) {
  const events = eventsFor(all, log);
  return `<section><details id="timeline" ${app.querySelector('#timeline')?.open ? 'open' : ''}><summary>Progress timeline</summary>${joinHTML(events.slice(0, eventLimit), (v) => '<p><small>' + friendlyDate(v.date) + '</small><br>' + esc(v.text) + '</p>') || '<small>Your first workout will appear here.</small>'}
 ${events.length > eventLimit ? '<button class="full" onclick="eventLimit+=20;render()">Show earlier milestones</button>' : ''}</details></section>`;
}
