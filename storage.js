'use strict';
// All persisted records live in one versioned object. IDs are stable across renames.
const KEY = 'lockedin-v1';
const uid = () =>
  globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);
const day = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// IDs are independent of picker order. Existing entries keep their names and settings.
const libraryVersion = 2;
function preset(id, name, muscle, min, max, increment, secondary = [], options = {}) {
  return {
    id,
    name,
    muscle,
    kind: 'weight',
    rest: 120,
    sets: 3,
    min,
    max,
    increment,
    secondary: secondary.map((name) => ({ name, share: 50 })),
    ...options,
  };
}
const originalPresets = [
  preset('e0', 'Pull-ups', 'Back', 6, 10, 2.5, ['Biceps'], {
    kind: 'bodyweight',
    bodyPercent: 100,
  }),
  preset('e1', 'Seated Cable Row', 'Back', 8, 12, 2.5, ['Biceps', 'Shoulders']),
  preset('e2', 'Incline Machine Press', 'Chest', 8, 12, 2.5, ['Shoulders', 'Triceps']),
  preset('e3', 'Pec Deck Fly', 'Chest', 10, 15, 2.5),
  preset('e4', 'Lateral Raises', 'Shoulders', 12, 15, 1),
  preset('e5', 'Overhead Triceps Extension', 'Triceps', 10, 15, 2.5),
  preset('e6', 'Dumbbell Bicep Curls', 'Biceps', 8, 12, 1, ['Forearms']),
  preset('e7', 'Leg Press', 'Quads', 8, 12, 5, ['Glutes']),
  preset('e8', 'Leg Extensions', 'Quads', 10, 15, 2.5),
  preset('e9', 'Seated Leg Curls', 'Hamstrings', 10, 15, 2.5),
  preset('e10', 'Hip Abduction', 'Glutes', 12, 15, 2.5),
  preset('e11', 'Calf Raises', 'Calves', 12, 20, 2.5),
  preset('e12', 'Machine Crunch', 'Abs', 10, 15, 2.5),
  preset('e13', 'Barbell Bench Press', 'Chest', 6, 10, 2.5, ['Shoulders', 'Triceps']),
  preset('e14', 'Lat Pulldown', 'Back', 8, 12, 2.5, ['Biceps']),
  preset('e15', 'Romanian Deadlift', 'Hamstrings', 8, 12, 2.5, ['Glutes', 'Lower back']),
  preset('e16', 'Barbell Squat', 'Quads', 6, 10, 2.5, ['Glutes', 'Lower back']),
  preset('e17', 'Shoulder Press', 'Shoulders', 8, 12, 2.5, ['Triceps']),
  preset('e18', 'Hammer Curls', 'Biceps', 10, 15, 1, ['Forearms']),
  preset('e19', 'Triceps Pushdown', 'Triceps', 10, 15, 2.5),
];
const additionalPresets = [
  preset('e20', 'Dumbbell Bench Press', 'Chest', 8, 12, 1, ['Shoulders', 'Triceps']),
  preset('e21', 'Incline Dumbbell Press', 'Chest', 8, 12, 1, ['Shoulders', 'Triceps']),
  preset('e22', 'Machine Chest Press', 'Chest', 8, 12, 2.5, ['Shoulders', 'Triceps']),
  preset('e23', 'Cable Fly', 'Chest', 10, 15, 2.5),
  preset('e24', 'Push-ups', 'Chest', 8, 15, 2.5, ['Shoulders', 'Triceps'], {
    kind: 'bodyweight',
    bodyPercent: 70,
  }),
  preset('e25', 'Barbell Row', 'Back', 6, 10, 2.5, ['Biceps', 'Shoulders']),
  preset('e26', 'Dumbbell Row', 'Back', 8, 12, 1, ['Biceps', 'Shoulders']),
  preset('e27', 'Chest-Supported Row', 'Back', 8, 12, 2.5, ['Biceps', 'Shoulders']),
  preset('e28', 'Deadlift', 'Back', 5, 8, 5, ['Hamstrings', 'Glutes', 'Quads']),
  preset('e29', 'Dumbbell Shoulder Press', 'Shoulders', 8, 12, 1, ['Triceps']),
  preset('e30', 'Cable Lateral Raises', 'Shoulders', 12, 15, 1),
  preset('e31', 'Reverse Pec Deck', 'Shoulders', 12, 15, 2.5, ['Back']),
  preset('e32', 'Face Pulls', 'Shoulders', 12, 15, 2.5, ['Back']),
  preset('e33', 'Preacher Curls', 'Biceps', 8, 12, 2.5),
  preset('e34', 'Cable Curls', 'Biceps', 10, 15, 2.5),
  preset('e35', 'Skull Crushers', 'Triceps', 8, 12, 2.5),
  preset('e36', 'Dips', 'Triceps', 6, 12, 2.5, ['Chest', 'Shoulders'], {
    kind: 'bodyweight',
    bodyPercent: 100,
  }),
  preset('e37', 'Bulgarian Split Squat', 'Quads', 8, 12, 1, ['Glutes']),
  preset('e38', 'Hack Squat', 'Quads', 8, 12, 5, ['Glutes']),
  preset('e39', 'Hip Thrust', 'Glutes', 8, 12, 5, ['Hamstrings']),
  preset('e40', 'Hip Adduction', 'Hip adductors', 12, 15, 2.5),
  preset('e41', 'Cable Crunch', 'Abs', 10, 15, 2.5),
  preset('e42', 'Hanging Leg Raises', 'Abs', 8, 15, 1, [], {
    kind: 'bodyweight',
    bodyPercent: 30,
  }),
  preset('e43', 'Plank', 'Abs', 30, 60, 1, [], { kind: 'timed' }),
];
const seed = [...originalPresets, ...additionalPresets];
const initial = () => ({
  version: 1,
  libraryVersion,
  exercises: structuredClone(seed),
  routines: [],
  workouts: [],
  body: [],
  active: null,
  timer: null,
});
function exerciseKey(name) {
  return name
    .trim()
    .toLowerCase()
    .replace(/\bdb\b/g, 'dumbbell')
    .replace(/[\s_-]+/g, '')
    .replace(/([^s])s$/, '$1');
}
// Apply the same upgrade before comparing local, remote and last-synced copies.
function upgradeLog(log) {
  if (!Array.isArray(log?.exercises)) return;
  // Former equipment profiles already have their own IDs, settings and workout history.
  for (const exercise of log.exercises) delete exercise?.profileOf;
  if ((log.libraryVersion ?? 1) >= libraryVersion || !validBackup(log)) return;
  // Include deleted entries in both checks. Never recreate the original 20.
  const ids = new Set(log.exercises.map((e) => e.id));
  const names = new Set(log.exercises.map((e) => exerciseKey(e.name)));
  const additions = additionalPresets.filter((e) => !ids.has(e.id) && !names.has(exerciseKey(e.name)));
  log.exercises.push(...structuredClone(additions));
  log.libraryVersion = libraryVersion;
}
let storageProblem = '',
  db;
try {
  const raw = localStorage.getItem(KEY);
  if (raw === null) storageProblem = 'missing';
  else {
    db = JSON.parse(raw);
    if (!validBackup(db)) throw Error('Invalid local log');
    upgradeLog(db);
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
