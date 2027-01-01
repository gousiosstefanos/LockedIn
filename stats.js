'use strict';

let hideDeloads = false;
let statsPage = 'Overview',
  bodyKey = 'weight';
const bodyFields = { weight: 'Bodyweight', arm: 'Arm', chest: 'Chest', waist: 'Waist', thigh: 'Thigh' };
const statIcons = {
  summary: 'M4 20V10m8 10V4m8 16v-7',
  goals: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM18 12a6 6 0 1 1-12 0 6 6 0 1 1 12 0ZM12 11v2m-1-1h2',
  trophy: 'M6 3h12v6a6 6 0 0 1-12 0V3Zm0 2H2v1a5 5 0 0 0 5 5m11-6h4v1a5 5 0 0 1-5 5m-5 4v5m-4 1h8',
  plateau: 'M2 18l7-9h13m-4-4 4 4-4 4',
  muscle: 'M9 2c0 3-3 3-6 4l-1 6 4 1 1 8h10l1-8 4-1-1-6c-3-1-6-1-6-4M6 9v3q3 2 6 0 3 2 6 0V9M12 9v3m-2 5h4',
};
function statIcon(key, size = 22) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${statIcons[key]}"/></svg>`;
}

function openSummary(id) {
  summaryId = id;
  tab = 'Workout';
  document.querySelector('#toast').hidden = true;
  render();
  window.scrollTo(0, 0);
}
function bodyweightDetails(label, explanation) {
  return `<details class="bodyweight-details">
    <summary>${label}</summary>
    <p>${explanation} You can add a measurement in <strong>Statistics → Body</strong> for the workout date or earlier.</p>
  </details>`;
}
const volumeNotice = bodyweightDetails(
  'How is partial volume counted?',
  'For bodyweight exercises without a measurement, only the added weight counts toward volume.'
);
function recordLabels(e) {
  return e.kind === 'bodyweight'
    ? { ...metricNames, weight: 'Max added weight', strength: 'Est. 1RM (added)' }
    : metricNames;
}
function summaryRecords(records) {
  if (!records.length) return '';
  const groups = new Map();
  for (const record of records) {
    if (!groups.has(record.id)) groups.set(record.id, []);
    groups.get(record.id).push(record);
  }
  return `<section class="summary-records">
    <h2 class="overview-title">${statIcon('trophy')}${records.length} personal record${records.length === 1 ? '' : 's'}</h2>
    ${joinHTML([...groups], ([id, group]) => {
      const e = ex(id);
      const labels = recordLabels(e);
      const badge = `<small class="record-badge">${group.length} PR${group.length === 1 ? '' : 's'}</small>`;
      return `<details ${groups.size === 1 ? 'open' : ''}>
        <summary><strong>${esc(e.name)}</strong>${groups.size > 1 ? badge : ''}</summary>
        ${joinHTML(
          group,
          ({ key, previous, value }) => `<div class="between best-row">
            <span>${labels[key]}</span>
            <div><span class="muted">${fmt(previous)} →</span> <strong class="accent">${fmt(value)} ${unit(key)}</strong></div>
          </div>`
        )}
      </details>`;
    })}
  </section>`;
}
function summary() {
  const w = db.workouts.find((x) => x.id === summaryId);
  const past = ordered().filter((x) => before(x, w));
  const records = recordLog([...past, w]).get(w.id);
  const prior = past
    .slice()
    .reverse()
    .find((x) => !w.deload && !x.deload && matchingSession(w, x));
  const total = volumeTotals([w]),
    headline = workoutHeadline(w, total),
    last = prior && volumeTotals([prior]);
  const comparisons = w.items
    .filter((x) => x.sets.some(working))
    .map((x) => {
      const e = ex(x.id),
        sets = x.sets.filter(working),
        p = w.deload ? null : previous(x.id, w),
        old = rows(p, x.id);
      const change = w.deload ? { status: 'Deload', text: '' } : compareSets(sets, old);
      const nowKg = sessionVolume(sets, e, w.date),
        oldKg = p && sessionVolume(old, e, p.date);
      const delta = oldKg > 0 && Number.isFinite(nowKg) ? percentage(nowKg, oldKg) : '';
      return { e, sets, p, old, delta, ...change };
    });
  const targets = comparisons.filter(
    ({ e, sets }) => goalMet(e.goal, sets) && !past.some((x) => goalMet(e.goal, rows(x, e.id)))
  );
  const statuses = w.deload ? [] : ['Improved', 'Maintained', 'Decreased', 'Changed', 'New'];
  const duration = w.duration < 60 ? '&lt;1' : Math.round(w.duration / 60);
  const details = [
    w.deload && '<span class="deload">Deload</span>',
    friendlyDate(w.date),
    w.duration && duration + ' min',
    count(w) && setCount(count(w), true),
  ].filter(Boolean);
  const label = total.incomplete && comparisons.length === 1 ? comparisons[0].e.name : headline.label;
  app.innerHTML = `<section class="summary">
    <strong class="eyebrow">Workout complete</strong><h1>${esc(w.name)}</h1>
    <p>${details.join(' · ')}</p>
    <div class="metric">${headline.value}</div><small>${esc(label)}</small>
    ${total.incomplete && total.kg ? `<p class="volume-hint">${fmt(total.kg)} kg counted · Partial volume</p>` : ''}
    ${last && !last.incomplete && !total.incomplete && last.kg > 0 ? `<p>${percentage(total.kg, last.kg)} vs matching session · ${friendlyDate(prior.date)}</p>` : ''}
    <div class="badges">${joinHTML(statuses, (status) => {
      const n = comparisons.filter((x) => x.status === status).length;
      return n ? `<span>${n} ${status.toLowerCase()}</span>` : '';
    })}</div>
    ${canSaveRoutine(w) ? `<button class="save-as-routine" aria-haspopup="dialog" onclick="routineFromWorkout('${w.id}')">
      <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M6 3h12v18l-6-4-6 4z"/></svg>Save as routine</button>` : ''}
    </section>
    ${targets.length ? `<section><h2 class="accent">Goals reached</h2>${joinHTML(targets, ({ e }) => `<p>${esc(e.name)} · ${goalLabel(e.goal)}</p>`)}</section>` : ''}
    ${summaryRecords(records)}
    ${coachEnabled() && !w.deload ? summaryCoach(w, past, comparisons, records.length) : ''}
    <h2>${w.deload ? 'Exercises' : 'Exercise comparison'}</h2>
    ${
      joinHTML(
        comparisons,
        ({ e, sets, p, old, delta, status, text }) => `<section>
      <div class="between"><strong>${esc(e.name)}</strong><small class="${status === 'Improved' ? 'accent' : ''}">${status}</small></div>
      ${text ? '<p>' + text + '</p>' : ''}
      <small>${e.kind === 'timed' ? measures.time(sets) + ' s' : totalReps(sets) + ' total reps'}${p ? ' · vs ' + friendlyDate(p.date) : ''}${delta ? ' · Volume ' + delta : ''}</small>
      <details><summary>Sets</summary>${labelSets(sets)}${old.length ? '<p class="muted">Previous</p>' + labelSets(old) : ''}</details>
    </section>`
      ) || '<p class="muted">Warm-ups saved. This session has no working sets, so it doesn’t count toward your weekly goal.</p>'
    }
    <button class="primary full" onclick="changeTab('History')">Done</button>`;
}
function statistics() {
  app.innerHTML = `<h1>Statistics</h1><div class="tabs">${joinHTML(
    ['Overview', 'Exercise', 'Body'],
    (key) =>
      `<button aria-pressed="${statsPage === key}" onclick="statsPage='${key}';render()">${key}</button>`
  )}</div>
    ${statsPage === 'Overview' ? overview() : statsPage === 'Exercise' ? exerciseProgress() : bodyProgress()}`;
  const chart = app.querySelector('.chart-wrap');
  if (chart) bindChart(chart);
}
const bestDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
function personalBests(highs, since) {
  const exercises = Array.from(highs.keys(), ex).sort((a, b) => a.name.localeCompare(b.name));
  const isNew = (record) => record?.improved && record.date >= since;
  const badge = '<small class="record-badge">NEW</small>';
  return `<section class="personal-bests"><div class="between"><h2 class="overview-title">${statIcon('trophy')}${showAllBests ? 'All-time personal bests' : 'Latest personal bests'}</h2><button class="compact" onclick="showAllBests=!showAllBests;render()">${showAllBests ? 'Show recent' : 'View all records'}</button></div>
    ${
      joinHTML(exercises, (e) => {
        const bests = highs.get(e.id);
        const labels = recordLabels(e);
        return `<details><summary><strong>${esc(e.name)}${e.deleted ? ' (deleted)' : ''}</strong>
        ${Object.values(bests).some(isNew) ? badge : ''}</summary>
        ${joinHTML(e.kind === 'timed' ? timedKeys : recordKeys, (key) => {
          const r = bests[key];
          return `<div class="between best-row"><span>${labels[key]} ${isNew(r) ? badge : ''}</span>
            ${
              r
                ? `<div><strong>${fmt(r.value)} ${unit(key)}</strong>
              <time datetime="${r.date}">${bestDate.format(new Date(r.date))}</time></div>`
                : '<small>Needs bodyweight</small>'
            }</div>`;
        })}
      </details>`;
      }) || '<p class="muted">Complete a working set to see your first personal best.</p>'
    }
  </section>`;
}
const repText = (n) => n + (n === 1 ? ' rep' : ' reps');
function goalCard(e, sets, showName = false) {
  const goal = e.goal,
    body = e.kind === 'bodyweight';
  const { reps, kg, reached } = goalProgress(goal, sets);
  const weight = (n) => (n === 0 ? 'Bodyweight' : fmt(n) + (body ? ' kg added' : ' kg'));
  const bar = (label, value, target, unit) => `<span class="goal-line">
    <span class="between"><small>${label}</small><strong>${fmt(value)} / ${fmt(target)} ${unit}</strong></span>
    <span class="bar" aria-hidden="true"><i style="width:${(100 * value) / target}%"></i></span></span>`;
  let detail = '';
  if (!reached) {
    if (Number.isFinite(reps)) {
      detail += bar(
        goal.kg ? weight(goal.kg) + ' or more' : 'Bodyweight or heavier',
        reps,
        goal.reps,
        'reps'
      );
    }
    if (Number.isFinite(kg) && goal.kg > 0) {
      detail += bar(repText(goal.reps) + ' or more', kg, goal.kg, body ? 'kg added' : 'kg');
    }
    if (!detail && sets.length) {
      const top = sets.reduce((a, b) =>
        +b.kg > +a.kg || (+b.kg === +a.kg && +b.reps > +a.reps) ? b : a
      );
      detail = `<small>Heaviest set · ${weight(+top.kg)} × ${repText(+top.reps)}</small>`;
    }
    if (!detail) detail = '<small>Log a working set to see your progress.</small>';
  }
  return `<button class="list-item goal-card" onclick="goalEditor('${e.id}')">
    <span class="between"><span>${showName ? esc(e.name) : 'Training goal'}</span>
      <small class="${reached ? 'accent' : ''}">${reached ? 'Reached ✓' : 'Edit ›'}</small></span>
    <span class="goal-target">${weight(goal.kg)} × ${repText(goal.reps)}</span>${detail}</button>`;
}
let showAllBests = false;
const latestBest = (entry) => Math.max(...Object.values(entry[1]).map((b) => Date.parse(b.date)));
function exercisePlateau(all, id) {
  return plateau(all.filter((w) => !w.deload).map((w) => coachSets(rows(w, id))).filter((s) => s.length));
}
function overview() {
  const today = day();
  const all = ordered().filter((w) => w.date <= today);
  const since = weekStart(today);
  const { log, highs } = recordHistory(all);
  const active = db.exercises.filter((e) => !e.deleted);
  const goals = active.filter((e) => e.goal);
  const stalled = coachEnabled() ? active.filter(
    (e) => e.kind !== 'timed' && exercisePlateau(all, e.id)
  ) : [];
  return `${overviewReport(all, log)}
    ${coachEnabled() ? coach(all) : ''}
    <section><div class="between"><h2 class="overview-title">${statIcon('goals')}Training goals</h2><button class="compact" onclick="goalEditor()">+ Goal</button></div>
      ${
        joinHTML(goals, (e) =>
          goalCard(
            e,
            all.flatMap((w) => rows(w, e.id)),
            true
          )
        ) || '<p class="muted">Pick a weight and reps to hit in one working set.</p>'
      }
    ${goalLog()}</section>
    ${personalBests(showAllBests ? highs : new Map([...highs].sort((a, b) => latestBest(b) - latestBest(a)).slice(0, 3)), since)}
    ${
      stalled.length
        ? `<section><h2 class="overview-title">${statIcon('plateau')}Possible plateaus</h2>
      <p class="muted">No new rep high across the last four sessions with matching weights and set counts.</p>
      <details><summary>What can I try?</summary>
        <p>Review your rest times, rep range or weight step. Change one thing at a time so you can compare sessions.</p>
      </details>
      ${joinHTML(stalled, (e) => `<button class="list-item" onclick="showExercise('${e.id}')">${esc(e.name)} ›</button>`)}
    </section>`
        : ''
    }
    ${musclePanel(all)}`;
}

function goalEditor(id) {
  const options = db.exercises.filter((e) => !e.deleted && e.kind !== 'timed');
  const e = options.find((e) => e.id === id) || options.find((e) => !e.goal) || options[0];
  if (!e) return showNotice('No exercises yet', 'Create an exercise in Settings first.');
  openEditor(
    'Training goal',
    `<form onsubmit="saveGoal(event)">
    <label>Exercise<select name="exercise" onchange="goalEditor(this.value)">
      ${joinHTML(exerciseGroups(options), ([muscle, entries]) =>
        `<optgroup label="${esc(muscle)}">${joinHTML(entries, ({exercise: x}) =>
          `<option value="${x.id}" ${x === e ? 'selected' : ''}>${esc(x.name)}</option>`)}</optgroup>`)}</select></label>
    <div class="row"><label>${e.kind === 'bodyweight' ? 'Added kg' : 'Weight (kg)'}
      <input name="kg" inputmode="decimal" required value="${e.goal?.kg ?? (e.kind === 'bodyweight' ? 0 : '')}"></label>
      <label>Reps<input name="reps" type="number" min="1" step="1" required value="${e.goal?.reps ?? e.max}"></label></div>
    <p class="muted">You can update this goal as you progress.</p>
    <button class="primary full">Save goal</button></form>
    ${e.goal ? `<button class="danger plain full" onclick="removeGoal('${e.id}')">Remove goal</button>` : ''}`,
    'goal'
  );
}
function saveGoal(event) {
  event.preventDefault();
  const data = new FormData(event.target),
    e = ex(data.get('exercise'));
  const kg = normalizeWeight(data.get('kg')),
    reps = +data.get('reps');
  if (!isWeight(kg) || !Number.isFinite(+kg) || (!+kg && e.kind !== 'bodyweight'))
    return showNotice('Check target weight', 'Enter a valid target weight.');
  const goal = { kg: +kg, reps };
  if (!validGoal(goal))
    return showNotice('Check target reps', 'Enter a positive whole number of reps within the supported range.');
  if (e.goal && (e.goal.kg !== +kg || e.goal.reps !== reps)) archiveGoal(e);
  e.goal = goal;
  dialog.close();
  save();
  render();
}

// An automatic choice follows new workouts until the user picks a specific exercise.
const progressPreferenceKey = () => 'lockedin-progress-exercise:' + (window.lockedInCloud?.owner() || 'local');
let progressPreference;
function rememberProgressExercise(id) {
  progressPreference = id;
  try {
    localStorage.setItem(progressPreferenceKey(), id);
  } catch {
    // Keep the selection for this session if storage is unavailable.
  }
}
function progressSelection(choices) {
  if (progressPreference === undefined) {
    try {
      progressPreference = localStorage.getItem(progressPreferenceKey());
    } catch {
      progressPreference = null;
    }
  }
  const preferred = choices.find((e) => e.id === progressPreference);
  if (preferred) return preferred;
  for (const w of completedLog().reverse()) {
    const last = w.items.findLast((item) => item.sets.some(working) && !ex(item.id)?.deleted);
    if (last) return ex(last.id);
  }
  return choices.find((e) => !e.deleted) || choices[0];
}
function progressName(e) {
  return esc(e.name) + (e.deleted ? ' (deleted)' : '');
}
function pickProgressExercise() {
  openEditor(
    'Choose exercise',
    `
    <input type="search" autofocus placeholder="Search name or muscle" aria-label="Search exercises" oninput="filterList(this)">
    <div class="choices exercise-scroll">${exerciseChoices(
      progressExercises(),
      (e) => `<button class="list-item" value="${esc(e.id)}"
      aria-current="${e.id === selected}" onclick="rememberProgressExercise(this.value);dialog.close();render();document.getElementById('progress-choice').focus()">
      <span>${progressName(e)}${e.id === selected ? ' ✓' : ''}</span></button>`
    )}
      <p class="muted" role="status" hidden>No matching exercises.</p></div>`
  );
}
function exerciseSessions(id) {
  const all = completedLog().filter((w) => rows(w, id).length);
  const recent = all.filter((w) => period === 'all' || w.date >= cutoff(+period));
  return { all, recent };
}

function sessionRecord(w, id) {
  const e = ex(id);
  const sets = rows(w, id);
  const note = w.items.find((item) => item.id === id).note;
  const total = e.kind === 'timed' ? measures.time(sets) + ' s' : repText(totalReps(sets));
  return `<article class="session-record">
    <div class="between">
      <div><time datetime="${w.date}">${friendlyDate(w.date)}</time><small>${esc(w.name)}${w.deload ? ' · <span class="deload">Deload</span>' : ''}</small></div>
      <strong class="accent">${total}</strong>
    </div>
    <ol>${joinHTML(sets, (set) => `<li>${logSet(e, set, true)}</li>`)}</ol>
    ${note ? `<small class="session-note">${esc(note)}</small>` : ''}</article>`;
}

function openSessionRecords() {
  const { recent } = exerciseSessions(selected);
  let previousMonth;
  const records = joinHTML(recent.reverse(), (w) => {
    const key = w.date.slice(0, 7);
    const heading = key === previousMonth ? '' : `<h3>${monthName(key)}</h3>`;
    previousMonth = key;
    return heading + sessionRecord(w, selected);
  });
  openEditor('Session records', `<div class="history-list session-list">${records}</div>`);
  const summary = document.createElement('small');
  summary.textContent = ex(selected).name + ' · ' + recent.length + ' sessions';
  dialog.querySelector('#editor-title').append(summary);
}

function exerciseProgress() {
  const e = progressSelection(progressExercises());
  if (!e) return '<p>Create an exercise in Settings to get started.</p>';
  const changed = selected !== e.id;
  selected = e.id;
  const { all, recent } = exerciseSessions(e.id);
  const body = e.kind === 'bodyweight';
  const timed = e.kind === 'timed';
  const labels = Object.fromEntries(
    (timed ? timedKeys : ['strength', 'weight', 'reps', 'total', 'volume', 'relative']).map((k) => [
      k,
      body && k === 'strength' ? '1RM (added kg)' : metricNames[k],
    ])
  );
  if (!Object.hasOwn(labels, metric)) metric = timed ? 'duration' : 'strength';
  const log = recordLog(all);
  const estimates = new Map(all.map((w) => [w, sessionStrength(rows(w, e.id), e, w.date)]));
  const available = [...estimates.values()].filter(Number.isFinite);
  if (changed && body && recent.length && metric === 'strength' &&
    !recent.some((w) => Number.isFinite(estimates.get(w)))) metric = 'total';
  const points = recent
    .map((w) => ({
      d: w.date,
      id: w.id,
      deload: w.deload,
      pr: log.get(w.id).some((r) => r.id === e.id && r.key === metric),
      v: metric === 'strength' ? estimates.get(w) : measures[metric](rows(w, e.id), e, w.date),
    }))
    .filter((p) => Number.isFinite(p.v));
  const visiblePoints = hideDeloads ? points.filter((p) => !p.deload) : points;
  const allSets = all.flatMap((w) => rows(w, e.id));
  const options = (list, value) =>
    joinHTML(list, ([v, n]) => `<option value="${v}" ${value === v ? 'selected' : ''}>${n}</option>`);
  return `<label>Exercise<button id="progress-choice" class="full between" aria-haspopup="dialog" onclick="pickProgressExercise()">
      <span>${progressName(e)}</span><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <circle cx="10" cy="10" r="7"/><path d="M15 15l6 6"/></svg></button></label>
    <div class="row">
      <label>Period<select onchange="period=this.value;render()">${options(
        [
          ['30', '30 days'],
          ['90', '90 days'],
          ['180', '6 months'],
          ['365', '1 year'],
          ['all', 'All time'],
        ],
        period
      )}</select></label>
      <div class="help-field">
        <div class="help-heading"><label for="stat-metric">Metric</label>${helpButton(metric, body ? bodyPercent(e) : 0)}</div>
        <select id="stat-metric" onchange="metric=this.value;render()">${options(Object.entries(labels), metric)}</select>
      </div>
    </div>
    ${e.deleted || timed ? '' : e.goal ? goalCard(e, allSets) : `<button class="full set-goal" aria-haspopup="dialog" onclick="goalEditor('${e.id}')">
      ${statIcon('goals')}Set training goal<span aria-hidden="true">+</span></button>`}
    ${coachEnabled() && !timed && exercisePlateau(all, e.id) ? '<p class="notice">Possible plateau · no new rep high in four sessions at the same weights.</p>' : ''}
    <section>
      ${points.some((p) => p.deload) ? `<label class="check"><input type="checkbox" ${hideDeloads ? 'checked' : ''} onchange="hideDeloads=this.checked;render()">Hide deloads on chart</label>` : ''}
      ${graph(visiblePoints, unit(metric), metric === 'weight' ? e.goal?.kg : metric === 'reps' ? e.goal?.reps : null)}
      ${recent.length > points.length && (metric === 'relative' || (body && ['strength', 'volume'].includes(metric)))
        ? bodyweightDetails('Why is data missing?', 'This metric excludes sessions without a bodyweight measurement.')
        : ''}
    </section>
    ${
      timed
        ? `<div class="tiles">${tile('Longest set', fmt(measures.duration(allSets)) + ' s')}${tile('Total time', fmt(measures.time(allSets)) + ' s')}</div>`
        : `
    <div class="tiles">
      ${tile('All-time heaviest', fmt(measures.weight(allSets)) + ' kg')}
      ${tile('All-time most reps', fmt(measures.reps(allSets)))}
      ${tile(labels.strength, available.length ? fmt(Math.max(...available)) + ' kg' : '—')}
      ${tile('Sessions', all.length)}
    </div>`
    }
    <div class="between history-latest"><h2>Session records</h2>
      ${recent.length > 3 ? '<button class="plain accent" aria-haspopup="dialog" onclick="openSessionRecords()">View all</button>' : ''}
    </div>
    ${recent.length
      ? `<section class="session-list">${joinHTML(recent.slice(-3).reverse(), (w) => sessionRecord(w, e.id))}</section>`
      : '<p class="muted">No sessions in this period.</p>'}`;
}

function bodySeries(key) {
  const entries = key === 'weight' ? db.body : (db.measurements || []).filter((b) => b.key === key);
  return entries.filter((b) => b.date <= day()).sort((a, b) => a.date.localeCompare(b.date));
}
function bodyProgress() {
  const series = bodySeries(bodyKey),
    suffix = bodyKey === 'weight' ? 'kg' : 'cm';
  return `<section><h2>Log measurements</h2><form id="measurement-form" onsubmit="saveBody(event)">
    <label class="date-picker">Date<input name="date" type="date" max="${day()}" value="${day()}" required></label>
    <label>Bodyweight (kg)<input inputmode="decimal" name="weight" placeholder="Enter your weight"></label>
    <details class="optional-fields">
      <summary>Other measurements <small>Optional</small></summary>
      <small>You can log these without bodyweight. Blank fields keep their saved values.</small>
      <div class="measurements">${joinHTML(
        Object.entries(bodyFields).filter(([key]) => key !== 'weight'),
        ([key, name]) => `<label>${name} (cm)<input inputmode="decimal" name="${key}"></label>`
      )}</div>
    </details>
    <button class="primary full">Save measurements</button></form></section>
    <section><label>Measurement<select onchange="bodyKey=this.value;render()">
      ${joinHTML(Object.entries(bodyFields), ([key, name]) => `<option value="${key}" ${key === bodyKey ? 'selected' : ''}>${name}</option>`)}</select></label>
      ${graph(
        series.map((b) => ({ d: b.date, v: b.v })),
        suffix
      )}
      ${joinHTML(
        series.reverse(),
        (b) => `<p class="between">${friendlyDate(b.date)} · ${fmt(b.v)} ${suffix}
        <button class="compact danger" onclick="removeBody('${b.date}')">Remove</button></p>`
      )}</section>`;
}
function saveBody(event) {
  event.preventDefault();
  const data = new FormData(event.target),
    date = data.get('date');
  if (!validDate(date) || date > day())
    return showNotice('Check date', 'Choose today or an earlier date.');
  const filled = Object.keys(bodyFields).filter((k) => data.get(k)?.trim());
  if (!filled.length) return showNotice('Check measurements', 'Enter a weight or measurement.');
  const values = filled.map((key) => ({ key, date, v: normalizeWeight(data.get(key)) }));
  if (
    values.some(
      (b) =>
        !isWeight(b.v) ||
        !Number.isFinite(+b.v) ||
        +b.v <= 0 ||
        +b.v > 1000 ||
        (b.key === 'weight' && +b.v < 1)
    )
  )
    return showNotice(
      'Check measurements',
      'Enter values up to 1000 and a bodyweight of at least 1 kg.'
    );
  for (const { key, v } of values) {
    if (key === 'weight') db.body = [...db.body.filter((b) => b.date !== date), { date, v: +v }];
    else
      db.measurements = [
        ...(db.measurements || []).filter((b) => b.date !== date || b.key !== key),
        { key, date, v: +v },
      ];
  }
  if (!filled.includes(bodyKey)) bodyKey = filled[0];
  save();
  if (dialog.contains(event.target)) dialog.close();
  render();
  notify('Measurements saved');
}
async function removeBody(date) {
  if (
    !(await showNotice(
      'Remove measurement?',
      `This removes the ${bodyFields[bodyKey].toLowerCase()} entry for ${friendlyDate(date)}.`,
      'Remove',
      true
    ))
  )
    return;
  if (bodyKey === 'weight') db.body = db.body.filter((b) => b.date !== date);
  else db.measurements = db.measurements.filter((b) => b.date !== date || b.key !== bodyKey);
  save();
  render();
}
