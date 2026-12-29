'use strict';
const navIcons = [
  'M3 9v6m4-9v12m10-12v12m4-9v6M7 12h10M3 12h4m10 0h4',
  'M4 20V4m0 16h16M8 15l4-5 3 2 5-7',
  'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16M8 14h2m4 0h2m-8 3h2',
  'M9 5l1-3h4l1 3 3 1 3 3-2 3 2 3-3 3-3 1-1 3h-4l-1-3-3-1-3-3 2-3-2-3 3-3zM15 12a3 3 0 1 0-6 0 3 3 0 1 0 6 0',
];
function navIcon(i) {
  return (
    '<svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="' +
    navIcons[i] +
    '"/></svg>'
  );
}
function routineHeading() {
  const create = (style) =>
    `<button class="${style}" aria-haspopup="dialog" onclick="routineEditor()">+ Create routine</button>`;
  const title = '<h1>Your routines</h1>';
  if (db.routines.length)
    return `<div class="between routine-heading">${title}${create('plain compact accent')}</div>`;
  return `<div class="routine-heading">${title}</div>
    <section class="first-routine">
      <svg aria-hidden="true" width="64" height="64" viewBox="0 0 64 64" fill="none" stroke="currentColor">
        <circle cx="32" cy="32" r="31" fill="currentColor" fill-opacity=".08" stroke-opacity=".22"/>
        <g transform="rotate(-35 32 32)" stroke-width="2.5" stroke-linecap="round">
          <rect x="17" y="21" width="6" height="22" rx="2"/>
          <rect x="41" y="21" width="6" height="22" rx="2"/>
          <path d="M12 26v12m40-12v12M23 32h18m-29 0h5m30 0h5"/>
        </g>
      </svg>
      <h2>Create your first routine</h2>
      <p>Save your exercises, sets and reps for your next workout.</p>
      ${create('primary full')}
    </section>`;
}
function homeScreen() {
  const all = completedLog(),
    start = weekStart(day()),
    week = all.filter((w) => w.date >= start),
    log = recordLog(all);
  const days = new Set(week.map((w) => w.date));
  const progress = `${week.length} / ${db.weekTarget || 3} workouts`;
  return `<section class="week-card"><div class="between"><strong>This week</strong>
   <button class="plain week-target" aria-label="Edit weekly targets, ${progress}" aria-haspopup="dialog" onclick="editTargets()">${progress}${editIcon}</button>
 </div>
 <div class="calendar week-strip">${joinHTML([...'MTWTFSS'], (name, i) => {
   const d = shiftDate(start, i);
   return (
     '<span class="' +
     (days.has(d) ? 'trained ' : '') +
     (d === day() ? 'today' : '') +
     '" aria-label="' +
     d +
     (days.has(d) ? ' trained' : '') +
     '">' +
     name +
     '</span>'
   );
 })}</div>
 <div class="between"><small>${setCount(sumBy(week, count), true)}</small><small>${sumBy(week, (w) => log.get(w.id).length)} new records</small><small>${Math.round(sumBy(week, (w) => w.duration) / 60)} min</small></div></section>
 ${routineHeading()}
 ${joinHTML(db.routines, (r, i) => {
   const { summary, last } = routineOverview(r, all);
   return `<section class="routine">
     <div class="between">
       <div><h2>${esc(r.name)}</h2>
       ${last ? '<small>Last trained ' + friendlyDate(last.date).replace(/^(Today|Yesterday)$/, (s) => s.toLowerCase()) + '</small>' : ''}</div>
       <button class="plain routine-edit" aria-label="Edit ${esc(r.name)}" aria-haspopup="dialog" onclick="routineEditor(${i})">${editIcon}</button>
     </div>
     <p>${summary}</p>
     <div class="routine-actions">
       <button aria-haspopup="dialog" onclick="routinePreview(${i})">
         <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2 12s3.7-7 10-7 10 7 10 7-3.7 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>Preview
       </button>
       <button class="primary" onclick="start('${r.id}')">Start workout</button>
     </div>
   </section>`;
 })}
 <button class="full empty-workout" onclick="start('custom')">+ Empty workout</button>`;
}
let screenLock,
  requestingLock = false;
function wantsLock() {
  return !!(
    navigator.wakeLock &&
    db.active &&
    !db.active.past &&
    !editing &&
    !document.hidden &&
    !document.body.classList.contains('cloud-locked') &&
    localStorage.getItem('lockedin-awake') === 'on'
  );
}
async function refreshScreenLock() {
  if (!wantsLock()) {
    await screenLock?.release().catch(() => {});
    screenLock = null;
    return;
  }
  if (screenLock || requestingLock) return;
  requestingLock = true;
  try {
    const lock = await navigator.wakeLock.request('screen');
    if (!wantsLock()) return await lock.release();
    screenLock = lock;
    lock.onrelease = () => {
      if (screenLock === lock) screenLock = null;
    };
  } catch {
    notify('Screen lock unavailable. Check your device settings.');
  } finally {
    requestingLock = false;
  }
}
document.addEventListener('visibilitychange', refreshScreenLock);
