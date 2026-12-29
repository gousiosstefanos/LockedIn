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
    '\n({initial,validBackup,validDate,volumeTotals,recordHistory,sessionStrength,measures,nextTarget,rows,averageDuration,db,weekStart,muscleCounts})',
  { localStorage: { getItem: () => null }, ex: (id) => model.db.exercises.find((e) => e.id === id) }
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
  assert.equal(d.exercises.length, 20);
  assert.equal(d.routines.length, 0);
  assert.equal(d.workouts.length, 0);
  assert.equal(d.body.length, 0);
  assert.equal(d.active, null);
  assert.ok(model.validBackup(d));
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
  ]) {
    const d = log();
    breakLog(d);
    assert.equal(model.validBackup(d), false, String(breakLog));
  }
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
  assert.equal(model.nextTarget(e, sets), 'Set 2 · 7 → 8 reps at 60 kg · 16 total reps');
  sets[1].reps = 8;
  assert.match(model.nextTarget(e, sets), /Set 1 · 60 → 62[.,]5 kg/);
  sets[1].rir = 0;
  assert.match(model.nextTarget(e, sets), /62[.,]5/);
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
  w.items[0].sets = [{ ...set(20, 5), warmup: true }, set(50, 8, 0), { ...set(50, 7, 0), tag: 'failure' }];
  assert.ok(model.validBackup(d));
  const previous = model.rows(w, 'e1');
  assert.equal(previous.length, 2);
  assert.equal(previous[0].tag, undefined);
  assert.equal(previous[1].tag, 'failure');
});

test('secondary muscles each get half credit even for legacy percentages', () => {
  const d = log();
  const e = d.exercises.find((x) => x.id === 'e1');
  e.secondary = [{ name: 'Biceps', share: 30 }, { name: 'Forearms', share: 80 }];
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
