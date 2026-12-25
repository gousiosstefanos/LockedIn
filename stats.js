'use strict';

let statsPage = 'Overview',
  bodyKey = 'weight';
const bodyFields = { weight: 'Bodyweight', arm: 'Arm', chest: 'Chest', waist: 'Waist', thigh: 'Thigh' };
function openSummary(id) {
  summaryId = id;
  tab = 'Workout';
  document.querySelector('#toast').hidden = true;
  render();
  window.scrollTo(0, 0);
}
const bodyweightHint =
  'In <strong>Statistics → Body</strong>, log your weight for the workout date or an earlier date.';
const volumeNotice = `<p class="notice"><strong>Volume is incomplete.</strong> Without your bodyweight, we can only count the extra weight you lifted.<br>${bodyweightHint}</p>`;
function summary() {
  const w = db.workouts.find((x) => x.id === summaryId);
  const past = ordered().filter((x) => before(x, w));
  const records = recordLog([...past, w]).get(w.id);
  const prior = past
    .slice()
    .reverse()
    .find(
      (x) =>
        x.routineId === w.routineId &&
        x.items.length === w.items.length &&
        w.items.every((item) => rows(x, item.id).length === item.sets.filter(working).length)
    );
  const total = volumeTotals([w]),
    last = prior && volumeTotals([prior]);
  const comparisons = w.items
    .filter((x) => x.sets.some(working))
    .map((x) => {
      const e = ex(x.id),
        sets = x.sets.filter(working),
        p = previous(x.id, w),
        old = rows(p, x.id);
      const change = compareSets(sets, old);
      const nowKg = sessionVolume(sets, e, w.date),
        oldKg = p && sessionVolume(old, e, p.date);
      const delta = oldKg > 0 && Number.isFinite(nowKg) ? percentage(nowKg, oldKg) : '';
      return { e, sets, p, old, delta, ...change };
    });
  const targets = comparisons.filter(
    ({ e, sets }) => goalMet(e.goal, sets) && !past.some((x) => goalMet(e.goal, rows(x, e.id)))
  );
  const statuses = ['Improved', 'Maintained', 'Decreased', 'Changed', 'New'];
  app.innerHTML = `<section class="summary">
    <strong class="eyebrow">Workout complete</strong><h1>${esc(w.name)}</h1>
    <p>${friendlyDate(w.date)} · ${Math.round(w.duration / 60)} min · ${setCount(count(w), true)}</p>
    <div class="metric">${volumeLabel(total)}</div><small>Training volume</small>
    ${total.incomplete ? volumeNotice : ''}
    ${last && !last.incomplete && !total.incomplete && last.kg > 0 ? `<p>${percentage(total.kg, last.kg)} vs matching session · ${friendlyDate(prior.date)}</p>` : ''}
    <div class="badges">${joinHTML(statuses, (status) => {
      const n = comparisons.filter((x) => x.status === status).length;
      return n ? `<span>${n} ${status.toLowerCase()}</span>` : '';
    })}</div></section>
    ${targets.length ? `<section><h2 class="accent">Goals reached</h2>${joinHTML(targets, ({ e }) => `<p>${esc(e.name)} · ${goalLabel(e.goal)}</p>`)}</section>` : ''}
    ${
      records.length
        ? `<section><h2 class="accent">${records.length} personal record${records.length === 1 ? '' : 's'}</h2>
      ${joinHTML(records, (r) => `<p><strong>${esc(ex(r.id).name)}</strong><br>${recordText(r)} <small>from ${fmt(r.previous)}</small></p>`)}</section>`
        : ''
    }
    <h2>Exercise comparison</h2>
    ${
      joinHTML(
        comparisons,
        ({ e, sets, p, old, delta, status, text }) => `<section>
      <div class="between"><strong>${esc(e.name)}</strong><small class="${status === 'Improved' ? 'accent' : ''}">${status}</small></div>
      <p>${text}</p>
      <small>${e.kind === 'timed' ? measures.time(sets) + ' s' : totalReps(sets) + ' total reps'}${p ? ' · vs ' + friendlyDate(p.date) : ''}${delta ? ' · Volume ' + delta : ''}</small>
      ${effortDelta(sets, old)}<details><summary>Sets</summary>${labelSets(sets)}${old.length ? '<p class="muted">Previous</p>' + labelSets(old) : ''}</details>
    </section>`
      ) || '<p class="muted">Warm-ups saved. No working sets to compare.</p>'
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
  return `<section class="personal-bests"><h2>${showAllBests ? 'All-time personal bests' : 'Latest personal bests'}</h2>
    ${
      joinHTML(exercises, (e) => {
        const bests = highs.get(e.id);
        const labels =
          e.kind === 'bodyweight'
            ? { ...metricNames, weight: 'Max added weight', strength: 'Est. 1RM (added)' }
            : metricNames;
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
function goalCard(e, sets, showName = false) {
  const goal = e.goal,
    body = e.kind === 'bodyweight';
  const { reps, kg, reached } = goalProgress(goal, sets);
  const weight = (n) => (n === 0 ? 'Bodyweight' : fmt(n) + (body ? ' kg added' : ' kg'));
  const repText = (n) => n + (n === 1 ? ' rep' : ' reps');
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
function overview() {
  const all = ordered().filter((w) => w.date <= day());
  const since = cutoff(7),
    week = all.filter((w) => w.date >= since);
  const weekly = volumeTotals(week);
  const { log, highs } = recordHistory(all);
  const recentCount = week.reduce((n, w) => n + log.get(w.id).length, 0);
  const weeks = new Set(
    all.map((w) => {
      const d = new Date(w.date + 'T12:00:00');
      d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
      return day(d);
    })
  );
  const d = new Date();
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  let streak = 0;
  if (!weeks.has(day(d))) d.setDate(d.getDate() - 7);
  while (weeks.has(day(d))) {
    streak++;
    d.setDate(d.getDate() - 7);
  }
  const active = db.exercises.filter((e) => !e.deleted);
  const goals = active.filter((e) => e.goal);
  const stalled = active.filter(
    (e) => e.kind !== 'timed' && plateau(all.map((w) => rows(w, e.id)).filter((s) => s.length))
  );
  return `<p class="muted">Last 7 days · Working sets only</p>
    <div class="tiles">
      ${tile('Workouts', week.length)}
      ${tile('Training volume', volumeLabel(weekly))}
      ${tile('New records', recentCount)}
      ${tile('Weekly training streak', streak + ' wk')}
      ${tile('Training time', Math.round(week.reduce((n, w) => n + w.duration, 0) / 60) + ' min')}
      ${tile(
        'Working sets',
        week.reduce((n, w) => n + count(w), 0)
      )}
    </div>
    ${weekly.incomplete ? volumeNotice : ''}

    <section><div class="between"><h2>Training goals</h2><button class="compact" onclick="goalEditor()">+ Goal</button></div>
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
    ${
      week.some((w) => log.get(w.id).length)
        ? '<section><h2>Recent records</h2>' +
          joinHTML(
            week
              .slice()
              .reverse()
              .flatMap((w) => log.get(w.id))
              .slice(0, 4),
            (p) => '<p>' + esc(ex(p.id).name) + '<br><small>' + recordText(p) + '</small></p>'
          ) +
          '</section>'
        : ''
    }
    ${musclePanel(all)}
    ${
      stalled.length
        ? `<section><h2>Possible plateaus</h2>
      <p class="muted">No new rep high across the last four sessions with matching weights and set counts.</p>
      ${joinHTML(stalled, (e) => `<button class="list-item" onclick="selected='${e.id}';statsPage='Exercise';render()">${esc(e.name)} ›</button>`)}
    </section>`
        : ''
    }
    ${coach(all)}
    <div class="between"><h2>Records</h2><button class="compact" onclick="showAllBests=!showAllBests;render()">${showAllBests ? 'Show recent' : 'View all records'}</button></div>
    ${personalBests(showAllBests ? highs : new Map([...highs].sort((a, b) => latestBest(b) - latestBest(a)).slice(0, 3)), since)}
    ${weeklyEffort(all)}${activity(all)}${monthlyReport(all, log)}${timeline(all, log)}`;
}

function goalEditor(id) {
  const options = db.exercises.filter((e) => !e.deleted && e.kind !== 'timed');
  const e = options.find((e) => e.id === id) || options.find((e) => !e.goal) || options[0];
  if (!e) return showNotice('No exercises yet', 'Create an exercise in Settings first.');
  openEditor(
    'Training goal',
    `<form onsubmit="saveGoal(event)">
    <label>Exercise<select name="exercise" onchange="goalEditor(this.value)">
      ${joinHTML(options, (x) => `<option value="${x.id}" ${x === e ? 'selected' : ''}>${esc(x.name)}</option>`)}</select></label>
    <div class="row"><label>${e.kind === 'bodyweight' ? 'Added kg' : 'Weight (kg)'}
      <input name="kg" inputmode="decimal" required value="${e.goal?.kg ?? (e.kind === 'bodyweight' ? 0 : '')}"></label>
      <label>Reps<input name="reps" type="number" min="1" step="1" required value="${e.goal?.reps ?? e.max}"></label></div>
    <p class="muted">Reached when one logged working set meets both targets. One goal per exercise.</p>
    <button class="primary full">Save goal</button></form>
    ${e.goal ? `<button class="danger plain full" onclick="removeGoal('${e.id}')">Remove goal</button>` : ''}`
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
  if (e.goal && (e.goal.kg !== +kg || e.goal.reps !== reps)) archiveGoal(e);
  e.goal = { kg: +kg, reps };
  dialog.close();
  save();
  render();
}

function progressName(e) {
  return esc(e.name) + (e.deleted ? ' (deleted)' : '');
}
function pickProgressExercise() {
  openEditor(
    'Choose exercise',
    `
    <input type="search" autofocus placeholder="Search name or muscle" aria-label="Search exercises" oninput="filterList(this)">
    <div class="choices">${joinHTML(
      progressExercises(),
      (e) => `<button class="list-item" value="${esc(e.id)}"
      aria-current="${e.id === selected}" onclick="selected=this.value;dialog.close();render();document.getElementById('progress-choice').focus()">
      <span>${progressName(e)}${e.id === selected ? ' ✓' : ''}</span><small>${esc(e.muscle)}</small></button>`
    )}
      <p class="muted" role="status" hidden>No matching exercises.</p></div>`
  );
}
function exerciseProgress() {
  const choices = progressExercises(),
    e = choices.find((x) => x.id === selected) || choices[0];
  if (!e) return '<p>Create an exercise in Settings to get started.</p>';
  selected = e.id;
  const all = completedLog().filter((w) => rows(w, e.id).length);
  const recent = all.filter((w) => period === 'all' || w.date >= cutoff(+period));
  const body = e.kind === 'bodyweight';
  const timed = e.kind === 'timed';
  const labels = Object.fromEntries(
    (timed
      ? [...timedKeys, 'sets']
      : ['strength', 'weight', 'reps', 'total', 'volume', 'sets', 'relative']
    ).map((k) => [k, body && k === 'strength' ? '1RM (added kg)' : metricNames[k]])
  );
  if (!Object.hasOwn(labels, metric)) metric = timed ? 'duration' : 'strength';
  const log = recordLog(all);
  const estimates = new Map(all.map((w) => [w, sessionStrength(rows(w, e.id), e, w.date)]));
  const available = [...estimates.values()].filter(Number.isFinite);
  const points = recent
    .map((w) => ({
      d: w.date,
      id: w.id,
      pr: log.get(w.id).some((r) => r.id === e.id && r.key === metric),
      v: metric === 'strength' ? estimates.get(w) : measures[metric](rows(w, e.id), e, w.date),
    }))
    .filter((p) => Number.isFinite(p.v));
  const change = points.length > 1 ? percentage(points.at(-1).v, points[0].v) : '—';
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
      <label>Metric<select onchange="metric=this.value;render()">${options(Object.entries(labels), metric)}</select></label>
    </div>
    ${e.deleted || timed ? '' : e.goal ? goalCard(e, allSets) : `<button class="list-item" onclick="goalEditor('${e.id}')">+ Set training goal<small>›</small></button>`}
    ${!timed && plateau(all.map((w) => rows(w, e.id))) ? '<p class="notice">Possible plateau · no new rep high in four sessions at the same weights.</p>' : ''}
    ${body && available.length < all.length ? `<p class="notice"><strong>Some workouts are missing your bodyweight.</strong> They don’t count toward volume or 1RM charts and records.<br>${bodyweightHint}</p>` : ''}
    <section><small>Change from first to latest available session in period</small><div class="metric">${change}</div>${graph(points, unit(metric), metric === 'weight' ? e.goal?.kg : metric === 'reps' ? e.goal?.reps : null)}</section>
    ${metric === 'relative' ? '<p class="muted">Estimated total 1RM divided by bodyweight on that date. Log bodyweight to include a session.</p>' : ''}
    ${
      timed
        ? `<div class="tiles">${tile('Longest set', fmt(measures.duration(allSets)) + ' s')}${tile('Total time', fmt(measures.time(allSets)) + ' s')}</div>`
        : `
    <div class="tiles">
      ${tile('All-time heaviest', fmt(measures.weight(allSets)) + ' kg')}
      ${tile('All-time most reps', fmt(measures.reps(allSets)))}
      ${tile(labels.strength, available.length ? fmt(Math.max(...available)) + ' kg' : '—')}
      ${tile('Sessions', all.length)}
    </div>
    <p class="muted">Working sets only. Max weight and reps can come from different sets. Estimated 1RM uses Epley.${body ? ' Volume and 1RM use ' + bodyPercent(e) + '% of your latest bodyweight on or before each workout plus added weight. The 1RM shows only the extra kg.' : ''}</p>
    <section><h2>Effort in period</h2>${effortPanel(recent.flatMap((w) => rows(w, e.id)))}</section>`
    }
    <h2>Session records</h2>${joinHTML(
      recent.reverse(),
      (w) => `<section>
      <div class="between"><strong>${friendlyDate(w.date)}</strong><small>${esc(w.name)}</small></div>
      ${labelSets(rows(w, e.id))}<small>${esc(w.items.find((x) => x.id === e.id).note)}</small></section>`
    )}`;
}

function bodySeries(key) {
  const entries = key === 'weight' ? db.body : (db.measurements || []).filter((b) => b.key === key);
  return entries.filter((b) => b.date <= day()).sort((a, b) => a.date.localeCompare(b.date));
}
function bodyProgress() {
  const series = bodySeries(bodyKey),
    suffix = bodyKey === 'weight' ? 'kg' : 'cm';
  return `<section><h2>Log measurements</h2><form onsubmit="saveBody(event)">
    <label class="date-picker">Date<input name="date" type="date" max="${day()}" value="${day()}" required></label>
    <div class="measurements">${joinHTML(
      Object.entries(bodyFields),
      ([key, name]) => `<label>${name} (${key === 'weight' ? 'kg' : 'cm'})
      <input inputmode="decimal" name="${key}" placeholder="—"></label>`
    )}</div>
    <p class="muted">Fill in any fields. Only those entries will be updated for that date.</p>
    <button class="primary full">Save measurements</button></form></section>
    <section><label>Measurement<select onchange="bodyKey=this.value;render()">
      ${joinHTML(Object.entries(bodyFields), ([key, name]) => `<option value="${key}" ${key === bodyKey ? 'selected' : ''}>${name}</option>`)}</select></label>
      <div class="metric">${series.length ? fmt(series.at(-1).v) + ' ' + suffix : '—'}</div>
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
  const filled = Object.keys(bodyFields).filter((k) => data.get(k).trim());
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
