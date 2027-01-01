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
function matchingSession(a, b) {
  if (a.routineId !== b.routineId || a.items.length !== b.items.length || !count(a)) return false;
  return a.items.every((item) => {
    const other = b.items.find((x) => x.id === item.id);
    return other && other.sets.filter(working).length === item.sets.filter(working).length;
  });
}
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

// Only recognize a staggered increase when earlier sessions show each step.
// A top set followed by lighter sets on its own is not evidence of progression.
function progressionStage(history, e) {
  const last = history.at(-1);
  const base = +last.at(-1).kg;
  const raised = +(base + e.increment).toFixed(6);
  const stage = (sets) => {
    if (sets.length !== last.length) return -1;
    const split = sets.findIndex((s) => +s.kg === base);
    if (split < 0 || !sets.every((s, i) => +s.kg === (i < split ? raised : base))) return -1;
    return split;
  };
  const current = stage(last);
  if (current <= 0) return current;
  let step = current;
  for (let i = history.length - 2; i >= 0; i--) {
    const prior = stage(history[i]);
    if (prior === step) continue;
    if (prior !== step - 1 || history[i].some((s) => +s.reps < e.max)) return -1;
    if (--step === 0) return current;
  }
  return -1;
}

const regularSet = (s) => !s.warmup && s.tag !== 'drop';
const coachSets = (sets) => sets.filter((s) => working(s) && regularSet(s));

// Keep the original regular-set position only where dropping unfinished rows
// would change it. Old logs and fully completed sessions use array order.
function completedSets(sets) {
  let position = 0, saved = 0;
  const result = [];
  for (const set of sets) {
    const { coachIndex, ...copy } = set;
    const regular = regularSet(set) && set.seconds == null;
    if (regular) position = Math.max(position, coachIndex ?? 0);
    if (valid(set)) {
      if (regular && position !== saved) copy.coachIndex = position;
      if (regular) saved++;
      result.push(copy);
    }
    if (regular) position++;
  }
  return result;
}

function coachLoad(e, kg) {
  if (e.kind === 'bodyweight') return kg ? signed(kg) + ' kg' : 'bodyweight';
  return fmt(kg) + ' kg';
}

// A drop set advances the displayed working-set number but has no Coach target.
function coachSetNumbers(types) {
  return types.filter((type) => type !== 'warmup').flatMap((type, i) => type === 'drop' ? [] : [i + 1]);
}

// Inputs are chronological. Targets describe an optional goal, never a set edit.
function nextTarget(e, sessions, liveTypes) {
  if (e.kind === 'timed' || !sessions.length) return null;
  const history = sessions.map(coachSets).filter((sets) => sets.length);
  const last = history.at(-1);
  const planNumbers = e.types && coachSetNumbers(e.types);
  const planned = planNumbers?.length ?? e.sets;
  if (!last || last.length !== planned) return null;
  const stage = progressionStage(history, e);
  if (stage < 0) return null;
  const numbers = liveTypes ? coachSetNumbers(liveTypes) : planNumbers;
  const setNumber = (i) => numbers?.[i] ?? i + 1;
  const load = (i) => coachLoad(e, +last[i].kg);
  const index = last.findIndex((s) => +s.reps < e.max);
  const min = e.min || 1;
  if (index < 0) {
    const kg = +(+last[stage].kg + e.increment).toFixed(6);
    const failed = last.every((s) => s.tag === 'failure');
    return {
      index: stage, kg, reps: min,
      title: 'Try ' + coachLoad(e, kg) + ' on set ' + setNumber(stage) + ' for ' + min + '+ reps',
      detail: failed
        ? 'Every set reached failure. Repeating the same weights is an option.'
        : 'You hit ' + e.max + ' reps or more ' + (planned === 1 ? 'last time.' : 'on all ' + planned + ' sets.'),
    };
  }
  const short = last.findIndex((s) => +s.reps < min);
  const previous = history.at(-2);
  if (short >= 0 && previous?.length === planned && +previous[short].kg < +last[short].kg) {
    return {
      index: short, kg: +last[short].kg, reps: min,
      title: 'Retry ' + load(short) + ' on set ' + setNumber(short),
      detail: 'Below your ' + min + '-rep minimum last time. You can also return to ' +
        coachLoad(e, +previous[short].kg) + '.',
    };
  }

  const total = totalReps(last);
  const recent = history.slice(-4);
  const matched = recent.every((sets) => sameLoads(sets, last));
  const baseline = recent.slice(0, -1);
  const average = matched && baseline.length >= 2
    ? Math.round(baseline.reduce((sum, sets) => sum + totalReps(sets), 0) / baseline.length)
    : 0;
  const stalled = plateau(recent);
  const high = stalled ? totalReps(recent[0]) : 0;
  const recovery = average > total + 1;
  const goal = recovery ? average : high + 1;
  if ((recovery || stalled) && goal <= planned * e.max) {
    return {
      loads: last.map((s) => +s.kg), total: goal,
      title: (recovery ? 'Get back to ' : 'Aim for ') + goal + ' total reps' +
        (stage ? ' at the same weights' : ' at ' + load(0)),
      detail: recovery
        ? 'You averaged ' + average + ' reps before last session’s ' + total + '.'
        : 'Possible plateau. Your best over 4 sessions was ' + high + ' reps.',
    };
  }
  const reps = +last[index].reps + 1;
  return {
    index, kg: +last[index].kg, reps,
    title: 'Try ' + reps + ' reps at ' + load(index) + ' on set ' + setNumber(index),
    detail: 'Last time you did ' + last[index].reps + ' on this set and ' + total + ' in total.',
  };
}

function coachReached(target, sets) {
  const regular = sets.filter(regularSet);
  if (target.loads) {
    const expected = regular.slice(0, target.loads.length);
    return expected.length === target.loads.length &&
      expected.every((s, i) => (s.coachIndex ?? i) === i && working(s) && +s.kg === target.loads[i]) &&
      totalReps(expected) >= target.total;
  }
  const set = regular.find((s, i) => (s.coachIndex ?? i) === target.index);
  return !!set && working(set) && +set.kg === target.kg && +set.reps >= target.reps;
}
