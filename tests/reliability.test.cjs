'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const src = ['training', 'validation', 'storage', 'insights']
  .map((file) => fs.readFileSync(path.resolve(__dirname, '..', file + '.js'), 'utf8'))
  .join('\n');
const model = vm.runInNewContext(
  src +
    '\n({initial,upgradeLog,repairDurations,readSyncMetadata,validBackup,validDate,volumeTotals,recordHistory,sessionStrength,measures,nextTarget,rows,averageDuration,db,weekStart,muscleCounts,goalStreak,setWeeklyTarget})',
  {
    structuredClone,
    localStorage: { getItem: () => null },
    ex: (id) => model.db.exercises.find((e) => e.id === id),
  }
);
const set = (kg, reps, rir) => ({ kg, reps, rir, done: true });
function log() {
  const d = model.initial();
  d.routines.push({ id: 'my-plan', name: 'Upper', ids: ['e1'] });
  d.workouts.push({
    id: 'day1',
    name: 'Upper',
    date: '2024-02-29',
    started: 1,
    duration: 600,
    items: [{ id: 'e1', sets: [set(50, 8, 2)] }],
  });
  return d;
}
test('new accounts have an exercise library and no routines or training history', () => {
  const d = model.initial();
  assert.equal(d.exercises.length, 44);
  assert.equal(new Set(d.exercises.map((e) => e.name)).size, 44);
  assert.deepEqual(
    d.exercises.filter((e) => e.kind === 'bodyweight').map((e) => e.name),
    ['Pull-ups', 'Push-ups', 'Dips', 'Hanging Leg Raises']
  );
  assert.deepEqual(
    d.exercises.filter((e) => e.kind === 'timed').map((e) => e.name),
    ['Plank']
  );
  for (const e of d.exercises) {
    assert.ok(!Object.hasOwn(e, 'category'));
    assert.ok(e.secondary.length <= 3);
    assert.ok(e.secondary.every((s) => s.name !== e.muscle && s.share === 50));
    assert.ok(e.max > e.min);
  }
  assert.equal(d.routines.length, 0);
  assert.equal(d.workouts.length, 0);
  assert.equal(d.body.length, 0);
  assert.equal(d.active, null);
  assert.ok(model.validBackup(d));
});
test('upgrading a library respects existing IDs, custom plans, names, deletions and history', () => {
  const d = structuredClone(log());
  delete d.libraryVersion;
  d.exercises = structuredClone(require('./legacy-exercises.cjs'));
  d.exercises.pop();
  d.exercises[0].deleted = true;
  Object.assign(d.exercises[1], { name: 'My rows', min: 3, goal: { kg: 55, reps: 6 } });
  d.active = { ...structuredClone(d.workouts[0]), id: 'active' };
  d.exercises.push(
    { ...d.exercises[2], id: 'mine', name: '  DB bench press ' },
    { ...d.exercises[2], id: 'old', name: 'Push ups', deleted: true },
    { ...d.exercises[2], id: 'e23', name: 'Custom' }
  );
  assert.ok(model.validBackup(d));
  const before = structuredClone(d);
  model.upgradeLog(d);
  assert.ok(model.validBackup(d));
  assert.equal(d.exercises.length, before.exercises.length + 21);
  assert.deepEqual(d.exercises.slice(0, before.exercises.length), before.exercises);
  assert.ok(!d.exercises.some((e) => ['e19', 'e20', 'e24'].includes(e.id)));
  for (const key of ['routines', 'workouts', 'active']) assert.deepEqual(d[key], before[key]);
  d.exercises.find((e) => e.id === 'mine').name = 'Renamed press';
  d.exercises.find((e) => e.id === 'e25').secondary[0].name = 'Custom';
  const upgraded = JSON.stringify(d);
  model.upgradeLog(d);
  assert.equal(JSON.stringify(d), upgraded);
  assert.equal(model.initial().exercises.find((e) => e.id === 'e25').secondary[0].name, 'Biceps');
});
test('upgrading a library cannot repair a broken exercise reference in an invalid backup', () => {
  const d = log();
  delete d.libraryVersion;
  d.exercises = structuredClone(require('./legacy-exercises.cjs'));
  d.workouts[0].items[0].id = 'e23';
  model.upgradeLog(d);
  assert.ok(!model.validBackup(d));
  assert.equal(d.exercises.length, 20);
});
test('backup validation accepts old logs but rejects bad dates, IDs, timer and numeric data', () => {
  assert.ok(model.validBackup(log()));
  for (const breakLog of [
    (d) => (d.workouts[0].date = '2026-02-29'),
    (d) => d.workouts.push(d.workouts[0]),
    (d) => d.routines.push(d.routines[0]),
    (d) => (d.workouts[0].duration = -1),
    (d) => (d.workouts[0].items[0].sets[0].reps = 1.5),
    (d) => (d.workouts[0].items[0].sets[0].kg = -5),
    (d) => (d.exercises[0].kind = 'unknown'),
    (d) => (d.timer = { end: 'invalid' }),
    (d) => d.body.push({ date: '2024-02-29', v: 0 }),
    (d) => (d.version = 9),
    (d) => (d.rotation = ['my-plan', 'my-plan']),
    (d) => (d.rotation = ['my-plan', 'missing']),
    (d) => (d.libraryVersion = 'unknown'),
    (d) => (d.setupComplete = 'false'),
  ]) {
    const d = log();
    breakLog(d);
    assert.equal(model.validBackup(d), false, String(breakLog));
  }
});
test('damaged sync records keep the account binding without trusting a stale version', () => {
  const owner = 'tester';
  const meta = { owner, stamp: '2025-01-01T00:00:00Z', base: JSON.parse(JSON.stringify(log())) };
  assert.equal(model.readSyncMetadata(undefined, undefined), null);
  assert.deepEqual(structuredClone(model.readSyncMetadata(JSON.stringify(meta))), meta);
  for (const raw of [
    undefined, '', 'null', '{broken',
    JSON.stringify({ ...meta, owner: 'other' }),
    JSON.stringify({ ...meta, stamp: 'invalid' }),
    JSON.stringify({ ...meta, base: { exercises: [null] } }),
  ]) {
    assert.deepEqual(structuredClone(model.readSyncMetadata(raw, owner)), { damaged: true, owner });
  }
  assert.equal(model.readSyncMetadata(JSON.stringify({ owner })).owner, owner);
});
test('clock recovery only repairs negative durations in otherwise valid logs', () => {
  const d = log();
  d.workouts[0].duration = -90;
  assert.ok(model.repairDurations(d));
  assert.equal(d.workouts[0].duration, 0);
  assert.ok(model.validBackup(d));
  d.workouts[0].duration = -90;
  d.workouts[0].items[0].sets[0].reps = -1;
  assert.equal(model.repairDurations(d), false);
  assert.equal(d.workouts[0].duration, -90);
  assert.equal(model.validBackup(d), false);
});
test('opening an old log removes orphaned links and preserves groups with partners', () => {
  const d = log();
  d.routines[0].groups = { e1: 'single' };
  d.active = { ...structuredClone(d.workouts[0]), id: 'active' };
  d.active.items[0].group = 'single';
  d.active.items.push({ id: 'e0', group: 'single', sets: [] });
  for (const id of ['e2', 'e3']) d.active.items.push({ id, group: 'pair', sets: [set(10, 8)] });
  model.upgradeLog(d);
  assert.deepEqual(d.routines[0].groups, {});
  assert.deepEqual(d.active.items.map((item) => item.group), [undefined, undefined, 'pair', 'pair']);
  assert.ok(model.validBackup(d));
});
test('timed sessions have seconds records and no lifting volume', () => {
  const e = model.db.exercises[2];
  e.kind = 'timed';
  const w = { id: 'a', items: [{ id: e.id, sets: [{ kg: 0, reps: '', seconds: 42, done: true }] }] };
  assert.equal(model.volumeTotals([w]).kg, 0);
  const records = model.recordHistory([w]).highs.get(e.id);
  assert.equal(records.duration.value, 42);
  assert.equal(records.strength, undefined);
});
test('relative load uses dated measurements and suggestions ignore old RIR targets', () => {
  const e = { kind: 'weight', max: 8, sets: 2, increment: 2.5, rir: 2 };
  const sets = [set(60, 8, 2), set(60, 7, 2)];
  assert.equal(model.nextTarget(e, [sets]).title, 'Try 8 reps at 60 kg on set 2');
  sets[1].reps = 8;
  assert.match(model.nextTarget(e, [sets]).title, /Try 62[.,]5 kg on set 1/);
  sets[1].rir = 0;
  assert.match(model.nextTarget(e, [sets]).title, /62[.,]5/);
  model.db.body = [{ date: '2026-01-02', v: 80 }];
  assert.equal(model.measures.relative([set(100, 1)], e, '2026-01-02'), 1.25);
  assert.ok(Number.isNaN(model.measures.relative(sets, e, '2026-01-01')));
  assert.ok(Number.isNaN(model.sessionStrength([set(20, 1)], { kind: 'bodyweight' }, '2026-01-01')));
  assert.equal(model.weekStart('2026-01-01'), '2025-12-29');
});

test('routine estimates average timed workouts, ignore zero durations and round only once', () => {
  const minutes = (...seconds) => model.averageDuration(seconds.map((duration) => ({ duration })));
  assert.equal(minutes(), 0);
  assert.equal(minutes(0, 0), 0);
  assert.equal(minutes(0, 600), 10);
  assert.equal(minutes(2700, 0, 3300), 50);
  assert.equal(minutes(600, 631), 10);
});

test('previous working sets retain explicit failure tags without inferring them from zero RIR', () => {
  const d = log();
  const w = d.workouts[0];
  w.items[0].sets = [
    { ...set(20, 5), warmup: true },
    set(50, 8, 0),
    { ...set(50, 7, 0), tag: 'failure' },
  ];
  assert.ok(model.validBackup(d));
  const previous = model.rows(w, 'e1');
  assert.equal(previous.length, 2);
  assert.equal(previous[0].tag, undefined);
  assert.equal(previous[1].tag, 'failure');
});

test('secondary muscles each get half credit even for legacy percentages', () => {
  const d = log();
  const e = d.exercises.find((x) => x.id === 'e1');
  e.secondary = [
    { name: 'Biceps', share: 30 },
    { name: 'Forearms', share: 80 },
  ];
  d.workouts[0].items[0].sets.push(set(50, 7), set(50, 6), { ...set(20, 8), warmup: true });
  assert.ok(model.validBackup(d));
  const previous = model.db.exercises;
  try {
    model.db.exercises = d.exercises;
    assert.deepEqual(Object.fromEntries(model.muscleCounts(d.workouts)), { Back: 3 });
    assert.deepEqual(Object.fromEntries(model.muscleCounts(d.workouts, true)), {
      Back: 3,
      Biceps: 1.5,
      Forearms: 1.5,
    });
  } finally {
    model.db.exercises = previous;
  }
});

const trainingDay = (date) => ({ date, items: [{ id: 'e1', sets: [set(50, 8)] }] });

test('streaks ignore warm-ups and unfinished sets but count timed work and mixed sessions once', () => {
  const d = model.initial();
  d.weekTarget = 1;
  const w = trainingDay('2026-01-05');
  const at = (date) => model.goalStreak(d, date, date);
  w.items[0].sets = [{ ...set(20, 8), warmup: true }, { ...set(50, 8), done: false }];
  d.workouts.push(w);
  assert.equal(at(w.date).workouts, 0);
  assert.equal(at(w.date).best, 0);
  w.items.push({ id: 'e43', sets: [{ seconds: 30, done: true }] });
  assert.equal(at(w.date).current, 1);
  w.items[0].sets[1].done = true;
  assert.equal(at(w.date).workouts, 1);
  d.workouts.push({ date: '2026-01-12', items: [{ sets: [{ ...set(20, 8), warmup: true }] }] });
  assert.equal(at('2026-01-18').current, 1);
  assert.equal(at('2026-01-19').current, 0);
  assert.equal(at('2026-01-19').best, 1);
});

test('goal streak counts qualifying weeks once, carries through Sunday and resets on Monday', () => {
  const d = model.initial();
  d.weekTarget = 2;
  d.workouts = ['2026-01-04', '2025-12-28', '2025-12-22', '2025-12-29', '2026-01-04',
    '2026-01-05', '2026-01-19', '2026-01-20'].map(trainingDay);
  const at = (date) => model.goalStreak(d, date, date);
  assert.equal(at('2025-12-22').current, 0);
  assert.equal(at('2025-12-28').current, 1);
  assert.equal(at('2026-01-04').current, 2);
  assert.equal(at('2026-01-11').current, 2);
  assert.equal(at('2026-01-12').current, 0);
  assert.equal(model.goalStreak(d, '2026-01-11', '2026-01-12').current, 0);
  assert.equal(at('2026-01-20').current, 1);
  assert.equal(at('2026-01-20').best, 2);
  d.workouts.push(trainingDay('2026-01-10'));
  assert.equal(at('2026-01-20').current, 1);
  assert.equal(at('2026-01-20').best, 3);
});
test('target changes preserve prior weeks across edits and backups', () => {
  const d = log();
  d.weekTarget = 1;
  model.setWeeklyTarget(d, 3, '2024-03-04');
  model.setWeeklyTarget(d, 2, '2024-03-06');
  model.setWeeklyTarget(d, 4, '2024-03-11');
  assert.equal(d.weekTargetHistory.length, 2);
  assert.ok(model.validBackup(JSON.parse(JSON.stringify(d))));
  d.workouts.push(trainingDay('2024-03-05'), trainingDay('2024-03-06'));
  assert.equal(model.goalStreak(d, '2024-03-12', '2024-03-12').current, 2);
  d.weekTargetHistory[0].target = 0;
  assert.equal(model.validBackup(d), false);
});
