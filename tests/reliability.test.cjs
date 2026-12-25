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
    '\n({initial,validBackup,validDate,volumeTotals,recordHistory,sessionStrength,measures,nextTarget,failureStats,averageDuration,db,weekStart})',
  { localStorage: { getItem: () => null }, ex: (id) => model.db.exercises.find((e) => e.id === id) }
);
const set = (kg, reps, rir) => ({ kg, reps, rir, done: true });
function log() {
  const d = model.initial();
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
  assert.match(model.nextTarget(e, sets), /16 total reps/);
  sets[1].reps = 8;
  assert.match(model.nextTarget(e, sets), /62[.,]5/);
  sets[1].rir = 0;
  assert.match(model.nextTarget(e, sets), /62[.,]5/);
  model.db.body = [{ date: '2026-01-02', v: 80 }];
  assert.equal(model.measures.relative([set(100, 1)], e, '2026-01-02'), 1.25);
  assert.ok(Number.isNaN(model.measures.relative(sets, e, '2026-01-01')));
  assert.ok(Number.isNaN(model.sessionStrength([set(20, 1)], { kind: 'bodyweight' }, '2026-01-01')));
  assert.equal(model.averageDuration([{ duration: 0 }, { duration: 600 }]), 10);
  assert.equal(model.weekStart('2026-01-01'), '2025-12-29');
});

test('failure rates only count tagged working sets, including per exercise', () => {
  const failure = { ...set(50, 8, 0), tag: 'failure' };
  const entries = [
    {
      items: [
        {
          id: 'e1',
          sets: [failure, set(50, 8, 0), { ...failure, done: false }, { ...set(20, 5), warmup: true }],
        },
        { id: 'e2', sets: [{ ...set(20, 5), tag: 'drop' }, set(30, 8, 3)] },
      ],
    },
  ];
  const stats = model.failureStats(entries);
  assert.equal(stats.total, 4);
  assert.equal(stats.failed, 1);
  assert.equal(stats.rate, 25);
  assert.equal(stats.muscles.get('Back'), 1);
  assert.equal(model.failureStats(entries, 'e1').rate, 50);
  assert.equal(model.failureStats(entries, 'e2').rate, 0);
  assert.equal(model.failureStats([]).rate, null);
});
