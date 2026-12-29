'use strict';

// Version 1 backups have no warmup or RIR fields. Only explicit warm-ups are excluded.
const normalizeWeight = (value) => String(value).trim().replace(',', '.');
const isWeight = (value) => /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value);
const valid = (s) =>
  s.done &&
  (s.seconds != null
    ? Number.isSafeInteger(+s.seconds) && +s.seconds > 0
    : isWeight(s.kg) &&
      Number.isFinite(+s.kg) &&
      +s.kg >= 0 &&
      Number.isSafeInteger(+s.reps) &&
      +s.reps > 0);
const working = (s) => valid(s) && !s.warmup;
const rows = (w, id) => w?.items.find((x) => x.id === id)?.sets.filter(working) || [];
const totalReps = (sets) => sets.reduce((n, s) => n + +s.reps, 0);
const totalLoad = (sets) => sets.reduce((n, s) => n + s.kg * s.reps, 0);
const count = (w) => w.items.reduce((n, x) => n + x.sets.filter(working).length, 0);
const best = (sets, fn) => (sets.length ? Math.max(...sets.map(fn)) : NaN);
const bodyPercent = (e) => (e.bodyPercent > 0 && e.bodyPercent <= 100 ? +e.bodyPercent : 100);
function bodyLoad(e, date) {
  if (e.kind !== 'bodyweight') return 0;
  let latest;
  for (const entry of db.body) {
    if (entry.date <= date && (!latest || entry.date > latest.date)) latest = entry;
  }
  return latest ? (latest.v * bodyPercent(e)) / 100 : NaN;
}
// Only complete values are comparable for records and trends.
function sessionVolume(sets, e, date) {
  return totalLoad(sets) + bodyLoad(e, date) * totalReps(sets);
}
function volumeTotals(workouts) {
  let kg = 0,
    seconds = 0,
    incomplete = false;
  for (const w of workouts)
    for (const item of w.items) {
      const sets = item.sets.filter(working);
      if (!sets.length) continue;
      if (sets[0].seconds != null) {
        seconds += measures.time(sets);
        continue;
      }
      const value = sessionVolume(sets, ex(item.id), w.date);
      if (Number.isFinite(value)) kg += value;
      else {
        kg += totalLoad(sets);
        incomplete = true;
      }
    }
  return { kg, incomplete, seconds };
}
function volumeLabel(total) {
  const load = fmt(total.kg) + ' kg' + (total.incomplete ? ' (incomplete)' : '');
  if (!total.seconds) return load;
  const time = fmt(total.seconds) + ' s';
  return total.kg || total.incomplete ? load + ' · ' + time : time;
}
// A missing measurement affects volume, but the work itself is still known.
function workoutHeadline(workout, total) {
  if (!total.incomplete && total.kg > 0)
    return { value: volumeLabel(total), label: 'Training volume' };
  const sets = workout.items.flatMap((item) => item.sets);
  const reps = totalReps(sets.filter((s) => working(s) && s.seconds == null));
  const time = total.seconds ? fmt(total.seconds) + ' s' : '';
  if (reps) {
    const value = fmt(reps) + (reps === 1 ? ' rep' : ' reps');
    return { value: time ? value + ' · ' + time : value, label: time ? 'Reps and time' : 'Total reps' };
  }
  if (time) return { value: time, label: 'Total time' };
  const n = sets.filter((s) => valid(s) && s.warmup).length;
  return { value: n + (n === 1 ? ' warm-up set' : ' warm-up sets'), label: 'Warm-up complete' };
}
function sessionStrength(sets, e, date) {
  const base = bodyLoad(e, date);
  if (!Number.isFinite(base) || e.kind === 'timed') return NaN;
  // Epley on the combined load, expressed as extra kg above the body load.
  return best(sets, (s) => (+s.reps === 1 ? +s.kg : (+s.kg + base) * (1 + s.reps / 30) - base));
}
const measures = {
  strength: sessionStrength,
  duration: (s) => best(s, (x) => +x.seconds),
  time: (s) => s.reduce((n, x) => n + (+x.seconds || 0), 0),
  relative: (s, e, date) => {
    const mass = bodyLoad({ kind: 'bodyweight' }, date);
    return (sessionStrength(s, e, date) + bodyLoad(e, date)) / mass;
  },
  weight: (s) => best(s, (x) => +x.kg),
  reps: (s) => best(s, (x) => +x.reps),
  total: totalReps,
  volume: sessionVolume,
};
const metricNames = {
  relative: '1RM / bodyweight',
  duration: 'Longest set',
  time: 'Total time',
  strength: 'Estimated 1RM',
  weight: 'Max weight',
  reps: 'Max reps',
  total: 'Total reps',
  volume: 'Volume',
};
const unit = (key) =>
  key === 'relative'
    ? '× BW'
    : ['time', 'duration'].includes(key)
      ? 's'
      : ['reps', 'total'].includes(key)
        ? 'reps'
        : 'kg';
const fmt = (n) => (Number.isFinite(n) ? Number(n.toFixed(2)).toLocaleString() : '—');
const signed = (n) => (n > 0 ? '+' : '') + fmt(n);
const percentage = (n, base) => (base > 0 ? signed((100 * (n - base)) / base) + '%' : '—');
const goalMet = (goal, sets) => !!goal && sets.some((s) => +s.kg >= goal.kg && +s.reps >= goal.reps);
// Each comparison holds one target fixed. Never combine separate sets into a lift.
function goalProgress(goal, sets) {
  const reps = measures.reps(sets.filter((s) => +s.kg >= goal.kg));
  const kg = measures.weight(sets.filter((s) => +s.reps >= goal.reps));
  return { reps, kg, reached: goalMet(goal, sets) };
}
const goalLabel = (goal) => `${goal.kg ? fmt(goal.kg) + ' kg' : 'Bodyweight'} × ${goal.reps}`;

function before(w, current) {
  return (
    w.id !== current.id &&
    (w.date < current.date || (w.date === current.date && w.started < current.started))
  );
}

const timedKeys = ['duration', 'time'];
const recordKeys = ['weight', 'reps', 'volume', 'strength'];
// Read sessions in date order. Ties keep the first date a best was achieved.
function recordHistory(workouts) {
  const highs = new Map(),
    log = new Map();
  for (const w of workouts) {
    const records = [];
    for (const item of w.items) {
      const sets = item.sets.filter(working);
      if (!sets.length) continue;
      const e = ex(item.id),
        bests = highs.get(item.id) || {};
      for (const key of e.kind === 'timed' ? timedKeys : recordKeys) {
        const value = measures[key](sets, e, w.date);
        const prior = bests[key];
        if (!Number.isFinite(value) || (prior && value <= prior.value + 1e-8)) continue;
        bests[key] = { value, date: w.date, improved: !!prior };
        if (prior) records.push({ id: item.id, key, value, previous: prior.value });
      }
      highs.set(item.id, bests);
    }
    log.set(w.id, records);
  }
  return { log, highs };
}
const recordLog = (workouts) => recordHistory(workouts).log;

function recordText(record) {
  const added = record.key === 'strength' && ex(record.id).kind === 'bodyweight';
  return `${metricNames[record.key]} · ${fmt(record.value)} ${added ? 'kg added' : unit(record.key)}`;
}

const sameLoads = (a, b) => a.length === b.length && a.every((s, i) => +s.kg === +b[i].kg);

// A changed loading scheme isn't directly comparable by rep count or tonnage.
function compareSets(now, old) {
  if (!old.length) return { status: 'New', text: 'First working session' };
  if (now[0]?.seconds != null) {
    const change = measures.time(now) - measures.time(old);
    return {
      status: change > 0 ? 'Improved' : change < 0 ? 'Decreased' : 'Maintained',
      text: signed(change) + ' s total time',
    };
  }
  if (sameLoads(now, old)) {
    const delta = totalReps(now) - totalReps(old);
    const label = Math.abs(delta) === 1 ? 'rep' : 'reps';
    return {
      status: delta > 0 ? 'Improved' : delta < 0 ? 'Decreased' : 'Maintained',
      text: delta
        ? `${signed(delta)} ${label} at the same weight`
        : 'Same total reps at the same weight',
    };
  }
  const sameReps = now.length === old.length && now.every((s, i) => +s.reps === +old[i].reps);
  if (
    sameReps &&
    (now.every((s, i) => +s.kg >= +old[i].kg) || now.every((s, i) => +s.kg <= +old[i].kg))
  ) {
    const heavier = totalLoad(now) > totalLoad(old);
    return {
      status: heavier ? 'Improved' : 'Decreased',
      text: (heavier ? 'Heavier' : 'Lighter') + ' at the same reps',
    };
  }
  return { status: 'Changed', text: 'Different loads, reps or set count' };
}

function plateau(sessions) {
  const last = sessions.slice(-4);
  return (
    last.length === 4 &&
    last.slice(1).every((s) => sameLoads(last[0], s) && totalReps(s) <= totalReps(last[0]))
  );
}

function suggestion(e, old) {
  if (
    e.kind === 'timed' ||
    old.length < e.sets ||
    !old.every((s) => +s.kg === +old[0].kg && +s.reps >= e.max)
  )
    return '';
  const next = fmt(+old[0].kg + e.increment);
  return `Set 1 · ${fmt(+old[0].kg)} → ${next} kg${e.kind === 'bodyweight' ? ' added' : ''} · target reached last time`;
}

/** @typedef {{text:string, index?:number, kg?:number, reps?:number}} Challenge */
/** @returns {Challenge} A single optional change for a comparable working set. */
function challenge(e, old) {
  const none = { text: '' };
  if (
    !old.length ||
    e.kind === 'timed' ||
    old.some((s) => s.tag === 'drop') ||
    !old.every((s) => +s.kg === +old[0].kg)
  )
    return none;
  const planned = e.types ? e.types.filter((t) => t !== 'warmup').length : e.sets;
  if (!planned || old.length !== planned) return none;
  const weight = suggestion({ ...e, sets: planned }, old);
  if (weight) return { text: weight, index: 0, kg: +(+old[0].kg + e.increment).toFixed(6) };
  const kg = +old[0].kg;
  const load = e.kind === 'bodyweight' ? (kg ? signed(kg) + ' kg' : 'bodyweight') : fmt(kg) + ' kg';
  const n = totalReps(old),
    index = old.findIndex((s) => +s.reps < e.max);
  if (n < planned * e.max && index >= 0) {
    const reps = +old[index].reps + 1;
    return {
      text: `Set ${index + 1} · ${+old[index].reps} → ${reps} reps at ${load} · ${n + 1} total reps`,
      index,
      reps,
    };
  }
  return { text: `Repeat ${load} · aim for ${e.max} reps on every set` };
}
const nextTarget = (e, old) => challenge(e, old).text;
