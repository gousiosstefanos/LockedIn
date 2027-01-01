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
function pruneRoutineGroups(groups) {
  const counts = new Map();
  for (const group of Object.values(groups)) counts.set(group, (counts.get(group) || 0) + 1);
  for (const id of Object.keys(groups)) {
    if (counts.get(groups[id]) < 2) delete groups[id];
  }
}
function pruneWorkoutGroups(items) {
  const groups = Object.fromEntries(
    items.filter((x) => x.group && x.sets.length).map((x) => [x.id, x.group])
  );
  pruneRoutineGroups(groups);
  for (const item of items) {
    if (item.group && !Object.hasOwn(groups, item.id)) delete item.group;
  }
}
// Apply the same upgrade before comparing local, remote and last-synced copies.
function upgradeLog(log) {
  if (!Array.isArray(log?.exercises)) return;
  // Former equipment profiles already have their own IDs, settings and workout history.
  for (const exercise of log.exercises) delete exercise?.profileOf;
  if (!validBackup(log)) return;
  if (log.active) pruneWorkoutGroups(log.active.items);
  for (const routine of log.routines) if (routine.groups) pruneRoutineGroups(routine.groups);
  if ((log.libraryVersion ?? 1) >= libraryVersion) return;
  // Include deleted entries in both checks. Never recreate the original 20.
  const ids = new Set(log.exercises.map((e) => e.id));
  const names = new Set(log.exercises.map((e) => exerciseKey(e.name)));
  const additions = additionalPresets.filter((e) => !ids.has(e.id) && !names.has(exerciseKey(e.name)));
  log.exercises.push(...structuredClone(additions));
  log.libraryVersion = libraryVersion;
}
// A clock correction could produce a negative duration in older releases.
// Only repair that specific defect. The rest of the log must pass normal validation.
function repairDurations(log) {
  if (!Array.isArray(log?.workouts)) return false;
  const affected = [...log.workouts, log.active].filter(
    (w) => Number.isFinite(w?.duration) && w.duration < 0
  );
  if (!affected.length) return false;
  const original = affected.map((w) => w.duration);
  for (const w of affected) w.duration = 0;
  if (validBackup(log)) return true;
  affected.forEach((w, i) => (w.duration = original[i]));
  return false;
}

const syncPrefix =
  'lockedin-cloud-v1:' + String(globalThis.LOCKEDIN_CONFIG?.url || '').replace(/\/$/, '') + ':';
const metaKey = syncPrefix + 'meta',
  ownerKey = syncPrefix + 'owner',
  recoveryKey = syncPrefix + 'recovery';
const revisionKey = KEY + ':revision';
let db = initial(),
  storageProblem = '',
  logStore,
  storageRevision,
  committedRevision,
  pendingSave,
  saveFailed = false,
  replacingLog = false;

function openLogStore() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(KEY, 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore('records');
      store.createIndex('current', 'current', { unique: true });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function readRecords(...keys) {
  return new Promise((resolve, reject) => {
    const tx = logStore.transaction('records');
    const requests = keys.map((key) => tx.objectStore('records').get(key));
    tx.oncomplete = () => resolve(requests.map((request) => request.result));
    tx.onabort = () => reject(tx.error);
  });
}

// Only the revision marker has an indexed "current" property. Deleting a stale
// marker leaves the real one in place, so the unique index aborts the whole
// write. This lets us commit immediately, even if a tap is followed by reload.
function writeRecords(records) {
  return new Promise((resolve, reject) => {
    const tx = logStore.transaction('records', 'readwrite');
    const store = tx.objectStore('records');
    const revision = uid();
    try {
      if (storageRevision) store.delete('head:' + storageRevision);
      store.add({ current: 1 }, 'head:' + revision);
      for (const [key, value] of Object.entries(records)) store.put(value, key);
      store.put(revision, revisionKey);
      tx.commit?.();
    } catch (error) {
      tx.abort();
      reject(error);
      return;
    }
    storageRevision = revision;
    tx.onabort = () => {
      if (storageRevision === revision) storageRevision = committedRevision;
      reject(tx.error || Error('Could not commit local changes.'));
    };
    tx.oncomplete = () => {
      committedRevision = revision;
      try {
        localStorage.setItem(revisionKey, revision);
      } catch {
        // The transactional revision check still protects concurrent writes.
      }
      resolve();
    };
  });
}

// A damaged baseline must never be treated as a first sync. Keep the account
// binding, but discard both the stamp and base until the two logs are compared.
function readSyncMetadata(raw, owner) {
  if (raw === undefined && owner === undefined) return null;
  let meta;
  try {
    meta = JSON.parse(raw);
    if (
      safeId(meta?.owner) &&
      (owner === undefined || owner === meta.owner) &&
      typeof meta.stamp === 'string' &&
      Number.isFinite(Date.parse(meta.stamp)) &&
      (repairDurations(meta.base) || validBackup(meta.base))
    ) {
      upgradeLog(meta.base);
      return { owner: meta.owner, stamp: meta.stamp, base: meta.base };
    }
  } catch {
    // The device log is stored separately and may still be fully usable.
  }
  return { damaged: true, owner: safeId(owner) ? owner : safeId(meta?.owner) ? meta.owner : null };
}

async function loadStorage() {
  logStore = await openLogStore();
  const keys = [KEY, metaKey, recoveryKey];
  let [revision, raw, metadata, owner] = await readRecords(revisionKey, KEY, metaKey, ownerKey);
  storageRevision = committedRevision = revision;
  if (!revision) {
    const legacy = Object.fromEntries(
      keys.map((k) => [k, localStorage.getItem(k)]).filter(([, value]) => value !== null)
    );
    if (Object.keys(legacy).length) {
      // Copy the original JSON verbatim, including an unreadable log for recovery.
      // Never discard the old copy before the entire transaction commits.
      await writeRecords(legacy);
      raw = legacy[KEY];
      metadata = legacy[metaKey];
      for (const key of Object.keys(legacy)) {
        if (localStorage.getItem(key) === legacy[key]) localStorage.removeItem(key);
      }
    }
  }
  const meta = readSyncMetadata(metadata, owner);
  if (meta && !meta.owner) {
    // Older installs kept the owner only in the sync record and signed-in session.
    try {
      const id = JSON.parse(localStorage.getItem(syncPrefix + 'session'))?.user?.id;
      if (safeId(id)) meta.owner = id;
    } catch {
      // Sign-in will need to verify the account against the cloud copy.
    }
  }
  if (meta?.owner && !owner) {
    // Backfill older installs. A full disk must not prevent opening a healthy log.
    await writeRecords({ [ownerKey]: meta.owner }).catch(() => {});
  }
  if (raw == null) {
    storageProblem = localStorage.getItem(revisionKey) && !meta ? 'unreadable' : 'missing';
  } else {
    let restored, repaired;
    try {
      restored = JSON.parse(raw);
      repaired = repairDurations(restored);
      if (!validBackup(restored)) throw Error('Invalid local log');
      upgradeLog(restored);
    } catch {
      storageProblem = 'unreadable';
      return meta;
    }
    if (repaired) await writeRecords({ [KEY]: JSON.stringify(restored) });
    db = restored;
  }
  return meta;
}

function setSaveFailure(failed) {
  if (failed && !saveFailed) notify('Could not save. Open Settings to retry or download a backup.');
  saveFailed = failed;
  document.querySelector('#save-warning').hidden = !failed;
  window.lockedInCloud?.refresh();
}

// Imports, setup and cloud downloads only become visible once committed.
async function replaceLocalLog(next, records = {}) {
  if (replacingLog) throw Error('A log replacement is in progress.');
  replacingLog = true;
  document.body.inert = true;
  try {
    await writeRecords({ ...records, [KEY]: JSON.stringify(next) });
    db = next;
    storageProblem = '';
    if (saveFailed) setSaveFailure(false);
  } finally {
    document.body.inert = false;
    replacingLog = false;
  }
}

function save() {
  if (storageProblem === 'unreadable' || replacingLog) return;
  const task = writeRecords({ [KEY]: JSON.stringify(db) }).then(
    () => {
      storageProblem = '';
      if (task === pendingSave && saveFailed) setSaveFailure(false);
    },
    () => {
      if (task === pendingSave) setSaveFailure(true);
    }
  );
  pendingSave = task;
  window.lockedInCloud?.changed();
  return task;
}

async function waitForSave() {
  let task;
  do {
    task = pendingSave;
    await task;
  } while (task !== pendingSave);
  if (saveFailed || replacingLog) throw Error('Save the current log on this device first.');
}
