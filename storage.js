'use strict';
// All persisted records live in one versioned object. IDs are stable across renames.
const KEY = 'lockedin-v1';
const uid = () =>
  globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);
const day = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const seed = [
  ['Pull ups', 'Back', 2, 6, 'bodyweight'],
  ['Seated rows', 'Back', 3, 8],
  ['Incline machine bench press', 'Chest', 2, 6],
  ['Pec fly', 'Chest', 3, 8],
  ['Lateral raises', 'Shoulders', 3, 10],
  ['Single arm overhead DB tricep extension', 'Triceps', 3, 8],
  ['Seated bicep curls', 'Biceps', 3, 8],
  ['Machine leg press', 'Quads', 3, 8],
  ['Leg extensions', 'Quads', 3, 8],
  ['Seated leg curls', 'Hamstrings', 3, 8],
  ['Hip abductors', 'Glutes', 3, 8],
  ['Calf raises', 'Calves', 3, 8],
  ['Abdominal crunch', 'Abs', 3, 8],
  ['Barbell bench press', 'Chest', 3, 8],
  ['Lat pulldown', 'Back', 3, 8],
  ['Romanian deadlift', 'Hamstrings', 3, 8],
  ['Squat', 'Quads', 3, 8],
  ['Shoulder press', 'Shoulders', 3, 8],
  ['Hammer curls', 'Biceps', 3, 10],
  ['Triceps pushdown', 'Triceps', 3, 10],
];
const initial = () => ({
  version: 1,
  exercises: seed.map(([name, muscle, sets, reps, kind], i) => ({
    id: 'e' + i,
    name,
    muscle,
    kind: kind || 'weight',
    rest: 120,
    min: reps,
    max: reps,
    increment: 2.5,
    sets,
  })),
  routines: [
    { id: 'upper', name: 'Upper body', ids: seed.slice(0, 7).map((_, i) => 'e' + i) },
    { id: 'lower', name: 'Lower body', ids: seed.slice(7, 13).map((_, i) => 'e' + (i + 7)) },
  ],
  workouts: [],
  body: [],
  active: null,
  timer: null,
});
// Former equipment profiles already have their own IDs, settings and workout history.
function removeLegacyProfileLinks(log) {
  if (!Array.isArray(log?.exercises)) return;
  for (const exercise of log.exercises) delete exercise?.profileOf;
}
let storageProblem = '',
  db;
try {
  const raw = localStorage.getItem(KEY);
  if (raw === null) storageProblem = 'missing';
  else {
    db = JSON.parse(raw);
    if (!validBackup(db)) throw Error('Invalid local log');
    removeLegacyProfileLinks(db);
  }
} catch {
  storageProblem = 'unreadable';
}
if (storageProblem) db = initial();
function save() {
  if (storageProblem === 'unreadable') return;
  try {
    storageProblem = '';
    localStorage.setItem(KEY, JSON.stringify(db));
    window.lockedInCloud?.changed();
  } catch (e) {
    showNotice('Could not save data', 'Export a backup immediately to keep your changes.');
  }
}
