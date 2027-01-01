'use strict';
function download(name, data, type) {
  const u = URL.createObjectURL(new Blob([data], { type })),
    a = document.createElement('a');
  a.href = u;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 10000);
}
function exportJSON() {
  download('LockedIn-' + day() + '.json', JSON.stringify(db, null, 2), 'application/json');
}
function exportCSV() {
  const cells = [
    [
      'Date',
      'Workout',
      'Exercise',
      'Muscle',
      'Set',
      'Weight kg',
      'Reps',
      'Notes',
      'Duration seconds',
      'Set type',
      'RIR',
      'Timed seconds',
      'Deload',
    ],
  ];
  for (const w of ordered())
    for (const x of w.items)
      x.sets
        .filter(valid)
        .forEach((s, i) =>
          cells.push([
            w.date,
            w.name,
            ex(x.id).name,
            ex(x.id).muscle,
            i + 1,
            s.seconds == null ? s.kg : '',
            s.reps,
            x.note,
            w.duration,
            setType(s) === 'normal' ? 'Working' : setTypes[setType(s)].name,
            s.rir ?? '',
            s.seconds ?? '',
            w.deload ? 'Yes' : 'No',
          ])
        );
  const quote = (x) =>
    '"' +
    String(x ?? '')
      .replace(/^[=+@-]/, "'$&")
      .replace(/"/g, '""') +
    '"';
  download(
    'LockedIn-' + day() + '.csv',
    '\ufeff' + cells.map((r) => r.map(quote).join(',')).join('\r\n'),
    'text/csv;charset=utf-8'
  );
}

async function importJSON(input) {
  try {
    const d = JSON.parse(await input.files[0].text());
    repairDurations(d);
    if (!validBackup(d)) throw Error('Invalid backup');
    upgradeLog(d);
    if (
      [...d.workouts, ...d.body, ...(d.measurements || []), ...(d.active ? [d.active] : [])].some(
        (item) => item.date > day()
      )
    )
      return showNotice(
        'Check backup dates',
        'This file contains future entries. Check the dates and your device clock before restoring.'
      );
    if (
      !(await showNotice(
        'Restore backup?',
        backupPreview(d) + ' This replaces this device’s log and can replace the cloud copy.',
        'Restore backup',
        true
      ))
    )
      return;
    if (!storageProblem) await archiveCopy(db, 'Before restore');
    if (!(await persistRestored(d))) return;
    window.lockedInCloud?.changed();
    resetView();
  } catch {
    showNotice('Could not restore backup', 'Choose a valid LockedIn JSON backup file.');
  }
}

function backupPreview(d) {
  return (
    d.workouts.length +
    ' workouts, ' +
    d.exercises.length +
    ' exercises, ' +
    d.routines.length +
    ' routines and ' +
    (d.body.length + (d.measurements?.length || 0)) +
    ' measurements. Current log: ' +
    db.workouts.length +
    ' workouts.' +
    (d.workouts.length < db.workouts.length ? ' This backup has fewer workouts.' : '')
  );
}
async function persistRestored(d) {
  const restored = structuredClone(d);
  restored.timer = null;
  for (const item of restored.active?.items || []) for (const s of item.sets) delete s.clock;
  try {
    await replaceLocalLog(restored);
  } catch {
    showNotice('Storage unavailable', 'Export your data and free space before restoring.');
    return false;
  }
  return true;
}
// Keep independent checkpoints out of localStorage's small synchronous quota.
const archiveOwner = () => KEY + ':' + (window.lockedInCloud?.owner() || 'local');
async function copiesFor(owner, entry) {
  return (await import('./archive-store.js')).copiesFor(owner, entry);
}
async function archiveCopy(data, reason) {
  if (!validBackup(data)) return false;
  const owner = archiveOwner(),
    time = Date.now();
  try {
    await copiesFor(owner, {
      key: owner + ':' + time + '-' + uid(),
      time,
      reason,
      data: structuredClone(data),
    });
    return true;
  } catch {
    notify('Automatic backup failed. Download a backup in Settings.');
    return false;
  }
}
async function viewCopies() {
  let list;
  try {
    list = await copiesFor(archiveOwner());
  } catch {
    return showNotice('Backups unavailable', 'Browser storage is unavailable.');
  }
  openEditor(
    'Automatic backups',
    '<p class="muted">Up to six backups are saved on this device. Download one, then choose Restore from backup.</p>' +
      (joinHTML(
        list,
        (c) =>
          '<button class="list-item">' +
          esc(c.reason) +
          ' · ' +
          c.data.workouts.length +
          ' sessions<small>' +
          new Date(c.time).toLocaleString() +
          ' ↓</small></button>'
      ) || '<p>No automatic backups yet.</p>')
  );
  dialog
    .querySelectorAll('.list-item')
    .forEach(
      (el, i) =>
        (el.onclick = () =>
          download(
            'LockedIn-backup-' + list[i].time + '.json',
            JSON.stringify(list[i].data),
            'application/json'
          ))
    );
}
