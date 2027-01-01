'use strict';
const safeId = (x) => typeof x === 'string' && /^[a-zA-Z0-9_-]+$/.test(x);
function validDate(x) {
  if (typeof x !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(x) || x.startsWith('0000')) return false;
  const d = new Date(x);
  return Number.isFinite(+d) && d.toISOString().slice(0, 10) === x;
}
const integer = (x, min = 1, max = Number.MAX_SAFE_INTEGER) =>
  Number.isSafeInteger(x) && x >= min && x <= max;
const optional = (value, test) => value == null || test(value);
const uniqueIds = (a) =>
  Array.isArray(a) && a.every((x) => safeId(x?.id)) && new Set(a.map((x) => x.id)).size === a.length;
const positive = (x) => Number.isFinite(x) && x > 0;
const validGoal = (g) => g && Number.isFinite(g.kg) && g.kg >= 0 && integer(g.reps);
function validPlan(p) {
  return (
    p &&
    integer(p.sets, 1, 30) &&
    integer(p.min) &&
    integer(p.max, p.min) &&
    integer(p.rest) &&
    positive(p.increment) &&
    optional(p.rir, (x) => integer(x, 0, 10)) &&
    optional(
      p.types,
      (a) =>
        Array.isArray(a) &&
        a.length === p.sets &&
        a.every((k) => ['normal', 'drop', 'failure', 'warmup'].includes(k))
    ) &&
    optional(p.customRest, (x) => typeof x === 'boolean')
  );
}
function validBackup(d) {
  try {
    if (
      d?.version !== 1 ||
      !optional(d.libraryVersion, (x) => integer(x)) ||
      !uniqueIds(d.exercises) ||
      !d.exercises.length ||
      !uniqueIds(d.workouts) ||
      !uniqueIds(d.routines)
    )
      return false;
    const ids = new Map(d.exercises.map((e) => [e.id, e]));
    const checkSet = (s, e, active) => {
      if (!s || typeof s.done !== 'boolean' || (!active && !s.done)) return false;
      if (
        !optional(s.warmup, (x) => typeof x === 'boolean') ||
        !optional(s.tag, (x) => !s.warmup && (x === 'drop' || (x === 'failure' && s.rir === 0)))
      )
        return false;
      if (
        s.rir != null &&
        s.rir !== '' &&
        (!['number', 'string'].includes(typeof s.rir) || !integer(+s.rir, 0, 10))
      )
        return false;
      if (!optional(s.clock, (t) => active && e.kind === 'timed' && !s.done && positive(t)))
        return false;
      if (
        !optional(s.sid, safeId) ||
        !optional(s.coachIndex, (n) => integer(n, 0)) ||
        !['kg', 'reps'].every((k) => ['number', 'string'].includes(typeof s[k]))
      )
        return false;
      if ((e.kind === 'timed') !== (s.seconds != null)) return false;
      if (s.done && s.seconds == null && !integer(+s.reps)) return false;
      return (
        (!s.done || valid(s)) && (s.seconds == null || ['number', 'string'].includes(typeof s.seconds))
      );
    };
    function workoutValid(w, active = false) {
      return (
        optional(w.editing, (x) => typeof x === 'boolean') &&
        optional(w.deload, (x) => typeof x === 'boolean') &&
        optional(w.past, (x) => typeof x === 'boolean') &&
        optional(w.supersetNext, safeId) &&
        safeId(w.id) &&
        validDate(w.date) &&
        typeof w.name === 'string' &&
        Number.isFinite(w.started) &&
        w.started >= 0 &&
        Number.isFinite(w.duration) &&
        w.duration >= 0 &&
        optional(w.routineId, safeId) &&
        (active || w.items.length > 0) &&
        uniqueIds(w.items) &&
        w.items.every(
          (x) =>
            ids.has(x.id) &&
            optional(x.note, (n) => typeof n === 'string') &&
            optional(x.group, safeId) &&
            optional(x.plan, validPlan) &&
            Array.isArray(x.sets) &&
            (active || x.sets.length > 0) &&
            x.sets.every((s) => checkSet(s, ids.get(x.id), active))
        )
      );
    }
    return (
      d.exercises.every(
        (e) =>
          typeof e.name === 'string' &&
          typeof e.muscle === 'string' &&
          validPlan(e) &&
          optional(e.kind, (k) => ['weight', 'bodyweight', 'timed'].includes(k)) &&
          optional(e.goal, validGoal) &&
          optional(e.bodyPercent, (n) => positive(n) && n <= 100) &&
          optional(e.machine, (x) => typeof x === 'string') &&
          optional(
            e.secondary,
            (list) =>
              Array.isArray(list) &&
              list.every((s) => typeof s.name === 'string' && positive(s.share) && s.share <= 100)
          )
      ) &&
      d.routines.every(
        (r) =>
          typeof r.name === 'string' &&
          Array.isArray(r.ids) &&
          new Set(r.ids).size === r.ids.length &&
          r.ids.every((id) => ids.has(id)) &&
          optional(r.plans, (p) =>
            Object.entries(p).every(([id, v]) => r.ids.includes(id) && validPlan(v))
          ) &&
          optional(r.groups, (g) =>
            Object.entries(g).every(([id, v]) => r.ids.includes(id) && safeId(v))
          )
      ) &&
      optional(d.rotation, (ids) =>
        Array.isArray(ids) && ids.length >= 2 && new Set(ids).size === ids.length &&
        ids.every((id) => d.routines.some((r) => r.id === id && r.ids.length))
      ) &&
      d.workouts.every((w) => workoutValid(w)) &&
      optional(
        d.active,
        (w) => workoutValid(w, true) && d.workouts.some((x) => x.id === w.id) === !!w.editing
      ) &&
      optional(
        d.timer,
        (t) =>
          !!d.active &&
          positive(t.end) &&
          optional(t.started, (x) => positive(x) && x <= t.end) &&
          optional(
            t.sid,
            (id) => safeId(id) && d.active.items.some((x) => x.sets.some((s) => s.sid === id && s.done))
          )
      ) &&
      optional(d.defaultRest, (x) => integer(x)) &&
      optional(d.restTimerEnabled, (x) => typeof x === 'boolean') &&
      optional(d.coachEnabled, (x) => typeof x === 'boolean') &&
      Array.isArray(d.body) &&
      d.body.every((b) => validDate(b.date) && positive(b.v) && b.v >= 1 && b.v <= 1000) &&
      optional(
        d.measurements,
        (a) =>
          Array.isArray(a) &&
          a.every(
            (b) =>
              validDate(b.date) &&
              ['arm', 'chest', 'waist', 'thigh'].includes(b.key) &&
              positive(b.v) &&
              b.v <= 1000
          )
      ) &&
      optional(d.deloadWeek, validDate) &&
      optional(d.weekTarget, (x) => integer(x, 1, 99)) &&
      optional(d.weekTargetHistory, (entries) =>
        Array.isArray(entries) && entries.every((entry, i) =>
          validDate(entry.before) && new Date(entry.before).getUTCDay() === 1 &&
          integer(entry.target, 1, 99) && (!i || entry.before > entries[i - 1].before)
        )
      ) &&
      optional(d.setupComplete, (x) => typeof x === 'boolean') &&
      optional(d.muscleTargets, (m) => Object.values(m).every((x) => integer(x, 1, 999))) &&
      optional(
        d.goalHistory,
        (a) =>
          Array.isArray(a) &&
          a.every(
            (g) => ids.has(g.id) && validGoal(g) && validDate(g.date) && optional(g.reached, validDate)
          )
      )
    );
  } catch {
    return false;
  }
}
