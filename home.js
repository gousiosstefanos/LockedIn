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
function homeScreen() {
  const all = completedLog(),
    start = weekStart(day()),
    week = all.filter((w) => w.date >= start),
    log = recordLog(all);
  const days = new Set(week.map((w) => w.date));
  const date = new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());
  return `<p class="eyebrow">${date}</p><h1>Ready to train?</h1>
 <section class="week-card"><div class="between"><strong>This week</strong><small>${week.length} / ${db.weekTarget || 3} workouts</small></div>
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
 <div class="between"><h2>Your routines</h2><button class="plain compact accent" onclick="changeTab('Settings');routineEditor()">+ Create routine</button></div>
 ${joinHTML(db.routines, (r, i) => {
   const items = r.ids.map(ex).filter((e) => e && !e.deleted && allowed(e, r.id)),
     history = all.filter((x) => x.routineId === r.id),
     last = history.at(-1),
     avg = averageDuration(history);
   return `<section class="routine"><div class="between"><h2>${esc(r.name)}</h2><div class="between">
 <a href="#preview" onclick="event.preventDefault();routinePreview(${i})">Preview</a>
 <a href="#edit" aria-label="Edit ${esc(r.name)}" onclick="event.preventDefault();routineEditor(${i})">Edit</a></div></div>
 <p>${items.length} exercises · ${setCount(
   sumBy(items, (e) => {
     const p = r.plans?.[e.id];
     return p?.types ? p.types.filter((x) => x !== 'warmup').length : (p?.sets ?? e.sets);
   }),
   true
 )}${avg ? ' · ~' + avg + ' min' : ''}</p>
 ${last ? '<small>Last · ' + friendlyDate(last.date) + '</small>' : ''}
 <button class="primary full" onclick="start('${r.id}')">Start workout</button></section>`;
 })}
 <button class="full" onclick="start('custom')">+ Empty workout</button>`;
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
