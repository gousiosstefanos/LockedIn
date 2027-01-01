'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'training.js'), 'utf8');
const model = vm.runInNewContext(
  source +
    '\n({rows,volumeTotals,volumeLabel,workoutHeadline,sessionVolume,count,compareSets,recordLog,recordHistory,goalMet,goalProgress,plateau,percentage,normalizeWeight,isWeight,nextTarget,coachReached,sessionStrength,matchingSession,completedSets})',
  {
    db: {
      body: [
        { date: '2026-03-01', v: 90 },
        { date: '2026-01-01', v: 80 },
      ],
    },
    ex: (id) => ({ kind: id === 'pullup' ? 'bodyweight' : 'weight' }),
  }
);
const set = (kg, reps, warmup = false) => ({ kg, reps, warmup, done: true });
const workout = (id, sets, exercise = 'row') => ({ id, items: [{ id: exercise, sets }] });
const at60 = (...values) => values.map((n) => set(60, n));

test('volume comparisons require the same exercises and working sets, including warm-up-only rows', () => {
  const warmup = workout(1, [set(20, 6, true)], 'squat');
  const bench = workout(2, at60(8), 'bench');
  assert.equal(model.matchingSession(warmup, bench), false);
  assert.equal(model.matchingSession(warmup, warmup), false);
  const mixed = { ...bench, items: [...bench.items, ...warmup.items] };
  assert.equal(model.matchingSession(mixed, { ...mixed, items: [...mixed.items].reverse() }), true);
  assert.equal(model.matchingSession(mixed, { ...mixed, items: [...bench.items, ...workout(3, at60(8)).items] }), false);
  assert.equal(model.matchingSession(bench, { ...bench, routineId: 'other' }), false);
  assert.equal(model.matchingSession(bench, workout(3, at60(8, 8), 'bench')), false);
});

test('Coach scores the same sets before and after an incomplete workout is saved and edited', () => {
  const skipped = { ...set(60, 8), done: false };
  const live = [set(10, 4, true), skipped, { ...set(30, 5), tag: 'drop' }, ...at60(10, 9)];
  const saved = model.completedSets(live);
  assert.equal(saved.length, 4);
  assert.deepEqual(model.completedSets(saved), saved);
  for (const sets of [live, saved]) {
    assert.equal(model.coachReached({ index: 0, kg: 60, reps: 10 }, sets), false);
    assert.equal(model.coachReached({ index: 1, kg: 60, reps: 10 }, sets), true);
    assert.equal(model.coachReached({ loads: [60, 60], total: 19 }, sets), false);
  }
  assert.ok(model.completedSets(at60(9, 8)).every((s) => !('coachIndex' in s)));
});

test('drop-only sessions do not replace regular Coach history or break a plateau', () => {
  const drop = [{ ...set(40, 12), tag: 'drop' }];
  const prior = at60(10, 10, 10);
  const flat = at60(8, 8, 8);
  assert.equal(model.nextTarget(bench, [drop]), null);
  assert.deepEqual(model.nextTarget(bench, [prior, drop]), model.nextTarget(bench, [prior]));
  assert.equal(model.nextTarget(bench, [flat, flat, drop, flat, flat]).total, 25);
  assert.equal(model.count(workout(1, drop)), 1);
});

test('all-time bests keep first dates on ties and only improvements count as new', () => {
  const sessions = [at60(10, 10), [set(70, 8)], [set(70, 8), set(90, 20, true)]].map((sets, i) => ({
    ...workout(i, sets),
    date: '2026-03-0' + (i + 1),
  }));
  const { log, highs } = model.recordHistory(sessions);
  const bests = highs.get('row');
  assert.equal(bests.weight.value, 70);
  assert.equal(bests.weight.date, '2026-03-02');
  assert.equal(bests.weight.improved, true);
  assert.equal(bests.strength.date, '2026-03-02');
  assert.equal(bests.reps.date, '2026-03-01');
  assert.equal(bests.volume.value, 1200);
  assert.equal(bests.volume.improved, false);
  assert.deepEqual(
    Array.from(log.values(), (records) => records.length),
    [0, 2, 0]
  );
});
test('unweighted sets keep zero added kg and reps when bodyweight is missing', () => {
  const w = { ...workout(1, [set(0, 8)], 'pullup'), date: '2025-01-01' };
  const bests = model.recordHistory([w]).highs.get('pullup');
  assert.equal(bests.weight.value, 0);
  assert.equal(bests.reps.value, 8);
  assert.equal(bests.volume, undefined);
  assert.equal(bests.strength, undefined);
});

test('workout headlines count working reps when bodyweight is unknown and keep volume accurate', () => {
  const headline = (w) => model.workoutHeadline(w, model.volumeTotals([w])).value;
  const w = { ...workout(1, [set(0, 3, true), set(0, 6), set(0, 6)], 'pullup'), date: '2025-01-01' };
  assert.equal(headline(w), '12 reps');
  assert.equal(headline({ ...w, date: '2026-01-02' }), '960 kg');
  w.items.push({ id: 'row', sets: [set(10, 4)] });
  assert.equal(headline(w), '16 reps');
  assert.equal(model.volumeTotals([w]).kg, 40);
  assert.ok(model.volumeTotals([w]).incomplete);
  const plank = { id: 'plank', sets: [{ seconds: 45, kg: 0, reps: '', done: true }] };
  w.items.push(plank);
  assert.equal(headline(w), '16 reps · 45 s');
  assert.equal(headline({ items: [plank] }), '45 s');
  assert.equal(headline(workout(1, [set(5, 6, true)])), '1 warm-up set');
  assert.equal(headline(workout(1, [set(60, 8)])), '480 kg');
});

test('legacy sets count, warm-ups and incomplete sets stay out of working data', () => {
  const w = workout('1', [
    set(100, 30, true),
    { kg: '7.5', reps: '8', done: true },
    { kg: 25, reps: 9, done: false },
  ]);
  assert.equal(model.volumeTotals([w]).kg, 60);
  assert.equal(model.count(w), 1);
  assert.equal(model.rows(w, 'row').length, 1);
  assert.equal(model.goalMet({ kg: 80, reps: 5 }, model.rows(w, 'row')), false);
  assert.equal(model.normalizeWeight('7,5'), '7.5');
  for (const s of ['7,5,0', 'Infinity', '-1', '1e2'])
    assert.equal(model.isWeight(model.normalizeWeight(s)), false);
});
test('more total reps is progress even when max load, reps and strength are unchanged', () => {
  const old = at60(8, 8, 6),
    now = at60(8, 8, 8);
  const a = workout('a', old),
    b = workout('b', now);
  const changes = model.compareSets(now, old);
  assert.equal(changes.status, 'Improved');
  assert.match(changes.text, /\+2 reps/);
  assert.equal(
    model.percentage(model.volumeTotals([b]).kg, model.volumeTotals([a]).kg),
    '+' + Number(9.09).toLocaleString() + '%'
  );
  const log = model.recordLog([a, b]);
  assert.equal(log.get('a').length, 0);
  assert.equal(log.get('b').length, 1);
  assert.equal(log.get('b')[0].key, 'volume');
  assert.equal(model.compareSets(now, at60(8, 8)).status, 'Changed');
  assert.equal(model.compareSets(old, now).status, 'Decreased');
  assert.equal(model.compareSets(now, now).status, 'Maintained');
  assert.equal(model.compareSets([set(62, 8)], at60(8)).status, 'Improved');
  assert.equal(model.compareSets(now, []).status, 'New');
});
test('records use working sets and distinguish rep, weight, volume and estimated strength', () => {
  const log = model.recordLog([
    workout(1, [set(20, 6), set(100, 12, true)]),
    workout(2, [set(22.5, 8)]),
    workout(3, [set(0, 5)], 'pullup'),
    workout(4, [set(0, 6)], 'pullup'),
  ]);
  assert.deepEqual(
    Array.from(log.get(2), (r) => r.key),
    ['weight', 'reps', 'volume', 'strength']
  );
  assert.deepEqual(
    Array.from(log.get(4), (r) => r.key),
    ['reps']
  );
});
test('goal progress keeps qualifying reps and weight separate', () => {
  const goal = { kg: 100, reps: 5 };
  const sets = model.rows(
    workout(1, [set(95, 8), set(100, 4), set(110, 6, true), set(105, 2), set(80, 10)]),
    'row'
  );
  const progress = model.goalProgress(goal, sets);
  assert.equal(progress.reps, 4);
  assert.equal(progress.kg, 95);
  assert.equal(progress.reached, false);
  assert.equal(model.goalProgress(goal, [...sets, set(100, 5)]).reached, true);
  assert.equal(model.goalProgress({ kg: 0, reps: 10 }, [set(0, 7)]).reps, 7);
  assert.equal(model.goalProgress({ kg: 5, reps: 5 }, [set(0, 7)]).kg, 0);
  assert.ok(Number.isNaN(model.goalProgress(goal, []).reps));
});
test('both goal thresholds must be reached in the same working set', () => {
  const goal = { kg: 60, reps: 8 };
  assert.equal(model.goalMet(goal, [set(62, 7), set(55, 9)]), false);
  assert.equal(model.goalMet(goal, at60(8)), true);
  assert.equal(model.goalMet({ kg: 0, reps: 8 }, [set(0, 9)]), true);
});
test('plateaus require four matched sessions without a new total-rep high', () => {
  const s = at60(8, 7);
  assert.equal(model.plateau([s, s, s]), false);
  assert.equal(model.plateau([s, s, at60(7, 7), s]), true);
  assert.equal(model.plateau([s, s, s, at60(8, 8)]), false);
  assert.equal(model.plateau([s, s, at60(8), s]), false);
  assert.equal(model.plateau([s, s, s, [set(65, 7), set(65, 7)]]), false);
});
test('progression prompts only appear when the full target has been met', () => {
  const e = { max: 8, increment: 1.25, sets: 3 };
  assert.equal(model.nextTarget(e, [at60(8, 7, 8)]).kg, 60);
  assert.equal(model.nextTarget(e, [at60(8, 8)]), null);
  assert.match(model.nextTarget(e, [at60(8, 8, 8)]).title, /61[.,]25 kg/);
  e.kind = 'bodyweight';
  assert.match(model.nextTarget(e, [[set(0, 8), set(0, 8), set(0, 8)]]).title, /\+1[.,]25 kg on set 1/);
  assert.equal(model.nextTarget(e, [[set(0, 8), set(0, 8), set(5, 8)]]), null);
});
const bench = { min: 6, max: 10, increment: 2.5, sets: 3 };
test('Coach names the displayed working set but only scores eligible sets', () => {
  const plan = { ...bench, sets: 4, types: ['warmup', 'normal', 'drop', 'normal'] };
  const drop = { ...set(60, 10), tag: 'drop' };
  const target = model.nextTarget(plan, [[set(20, 5, true), set(60, 10), drop, set(60, 9)]]);
  assert.match(target.title, /on set 3$/);
  assert.equal(target.index, 1);
  assert.equal(model.coachReached(target, [set(60, 10), drop, set(60, 9)]), false);
  assert.equal(model.coachReached(target, [set(60, 10), drop, set(60, 10)]), true);
  const increase = model.nextTarget(plan, [at60(10, 10), [set(62.5, 10), set(60, 10)]]);
  assert.match(increase.title, /on set 3 for 6\+ reps/);
  const retry = model.nextTarget(plan, [at60(10, 10), [set(62.5, 4), set(60, 10)]], ['drop', 'normal', 'normal']);
  assert.match(retry.title, /^Retry .* on set 2$/);
});
test('Coach follows earned increases across sets and leaves other mixed loads alone', () => {
  const history = [at60(10, 10, 10)];
  const target = () => model.nextTarget(bench, history);
  const raised = (n) => set(62.5, n);
  assert.equal(target().kg, 62.5);
  assert.equal(model.coachReached(target(), [raised(5)]), false);
  for (const n of [8, 9, 10]) {
    history.push([raised(n), ...at60(10, 10)]);
    assert.equal(target().index, n === 10 ? 1 : 0);
    assert.equal(target().reps, n === 10 ? 6 : n + 1);
  }
  history.push([raised(10), raised(8), set(60, 10)]);
  assert.equal(target().index, 1);
  assert.equal(target().reps, 9);
  assert.equal(model.nextTarget(bench, history.slice(1)), null);
  history.push([raised(10), raised(10), set(60, 10)]);
  assert.equal(target().index, 2);
  history.push([raised(10), raised(10), raised(10)]);
  assert.equal(target().kg, 65);
});
test('Coach recovers from a dip and only credits matched completed sets', () => {
  const target = model.nextTarget(bench, [at60(8,8,8), at60(9,9,8), at60(10,9,9), at60(8,8,7)]);
  assert.equal(target.total, 26);
  assert.equal(model.coachReached(target, at60(9,9,8)), true);
  assert.equal(model.coachReached(target, [set(55,10), ...at60(10,10)]), false);
  const flat = at60(8,8,8);
  const plateau = model.nextTarget(bench, [flat,flat,flat,flat]);
  assert.equal(plateau.total, 25);
  assert.match(plateau.detail, /plateau/);
});
test('Coach respects explicit failure, drops, warm-ups and missed minimums', () => {
  const failed = at60(10,10,10).map(s => ({ ...s, tag: 'failure' }));
  const drop = { ...set(40,12), tag: 'drop' };
  const target = model.nextTarget(bench, [[set(20,5,true), ...failed, drop]]);
  assert.match(target.detail, /Repeating/);
  assert.equal(model.coachReached(target, [set(62.5,10,true), drop, ...failed]), false);
  assert.equal(model.coachReached(target, [set(20,5,true), set(62.5,6)]), true);
  const retry = model.nextTarget(bench, [failed, [set(62.5,4), ...at60(10,10)]]);
  assert.match(retry.detail, /return to 60 kg/);
  assert.equal(retry.reps, 6);
});
test('added 1RM uses only the latest measurement through the session date', () => {
  const e = { kind: 'bodyweight' };
  const estimate = (date, kg = 10, reps = 10) => model.sessionStrength([set(kg, reps)], e, date);
  assert.ok(Number.isNaN(estimate('2025-12-31')));
  assert.equal(estimate('2026-01-01'), 40);
  assert.equal(estimate('2026-02-01'), 40);
  assert.equal(estimate('2026-03-01', 0), 30);
  assert.equal(estimate('2026-03-01', 10, 1), 10);
  e.bodyPercent = 75;
  assert.equal(estimate('2026-02-01', 0), 20);
});
test('first measured workout establishes the strength baseline', () => {
  const sessions = ['2025-12-31', '2026-01-02', '2026-03-01'].map((date, i) => ({
    ...workout(i, [set(0, 6), set(30, 10, true)], 'pullup'),
    date,
  }));
  const log = model.recordLog(sessions);
  assert.equal(log.get(1).length, 0);
  assert.deepEqual(
    Array.from(log.get(2), (r) => [r.key, r.previous, r.value]),
    [
      ['volume', 480, 540],
      ['strength', 16, 18],
    ]
  );
});
test('volume combines dated body load and added kg while squats stay external', () => {
  const mixed = {
    date: '2026-02-01',
    items: [
      {
        id: 'pullup',
        sets: [set(0, 10), set('10', 10), set(20, 5, true), { kg: 10, reps: 5, done: false }],
      },
      { id: 'squat', sets: [set(100, 10)] },
    ],
  };
  const later = { ...workout(2, [set(0, 10)], 'pullup'), date: '2026-03-01' };
  assert.equal(model.volumeTotals([mixed]).kg, 2700);
  assert.equal(model.volumeTotals([mixed, later]).kg, 3600);
  assert.equal(model.volumeTotals([mixed, later]).incomplete, false);
  assert.equal(
    model.sessionVolume([set(5, 10)], { kind: 'bodyweight', bodyPercent: 75 }, mixed.date),
    650
  );
});
test('missing measurements preserve known kg and flag only incomplete working volume', () => {
  const w = { ...workout(1, [set(10, 8)], 'pullup'), date: '2025-12-01' };
  assert.equal(model.volumeLabel(model.volumeTotals([w])), '80 kg (incomplete)');
  w.items[0].sets[0].warmup = true;
  assert.equal(model.volumeTotals([w]).incomplete, false);
});
