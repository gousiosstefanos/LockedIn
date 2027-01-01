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
// Leave an in-progress form intact across background sync and connectivity changes.
function showFirstRun(visible, finishSetup) {
  const existing = document.querySelector('#first-run');
  if (!visible) {
    existing?.remove();
    return;
  }
  if (existing) return;
  const screen = document.createElement('main');
  screen.id = 'first-run';
  screen.innerHTML = `
  <div class="intro-inner">
    <img alt="" src="icon.png" width="64" height="64">
    <h1 tabindex="-1">Welcome to Locked<span class="accent">In</span></h1>
    <p class="lead">Set a goal for your week, then build a routine or jump straight into a workout.</p>
    <form id="intro-form" novalidate>
      <section class="week-card">
        <label for="weekly-count">Workouts per week</label>
        <div class="weekly-adjust">
          <button type="button" aria-label="Decrease weekly goal" id="fewer">−</button>
          <input type="text" inputmode="numeric" id="weekly-count" autocomplete="off" required maxlength="2" value="3" aria-describedby="weekly-help">
          <button type="button" aria-label="Increase weekly goal" id="more">+</button>
        </div>
        <small id="weekly-help">You can change this anytime from Home.</small>
      </section>
      <section class="starting-weight">
        <div class="help-heading"><label for="first-weight">Bodyweight</label>${helpButton('body')}<small id="weight-optional">Optional</small></div>
        <div class="number-entry">
          <input type="text" id="first-weight" inputmode="decimal" aria-describedby="weight-units weight-optional weight-info" placeholder="Enter your weight" autocomplete="off">
          <span id="weight-units">kg</span>
        </div>
        <small id="weight-info">Add or update it later in Statistics&nbsp;→&nbsp;Body.</small>
      </section>
      <p class="cloud-error" aria-live="polite" id="setup-error" hidden></p>
      <button class="primary full" id="enter-app">Continue <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" width="19" height="19" aria-hidden="true"><path d="M4 12h16m-7-7 7 7-7 7"/></svg></button>
    </form>
  </div>`;
  app.after(screen);
  const weekly = screen.querySelector('#weekly-count');
  const weight = screen.querySelector('#first-weight');
  const error = screen.querySelector('#setup-error');
  const fewer = screen.querySelector('#fewer');
  const more = screen.querySelector('#more');
  function refreshSetup() {
    error.hidden = true;
    weekly.removeAttribute('aria-invalid');
    weight.removeAttribute('aria-invalid');
    fewer.disabled = +weekly.value === 1;
    more.disabled = +weekly.value === 99;
  }
  function step(n) {
    const current = /^\d+$/.test(weekly.value) ? +weekly.value : 3;
    weekly.value = Math.max(1, Math.min(99, current + n));
    refreshSetup();
  }
  function invalid(input, msg) {
    error.textContent = msg;
    error.hidden = false;
    input.setAttribute('aria-invalid', 'true');
    input.focus();
  }
  fewer.onclick = () => step(-1);
  more.onclick = () => step(1);
  weekly.oninput = weight.oninput = refreshSetup;
  screen.querySelector('form').onsubmit = (event) => {
    event.preventDefault();
    const text = normalizeWeight(weight.value);
    if (!/^\d+$/.test(weekly.value) || !integer(+weekly.value, 1, 99))
      return invalid(weekly, 'Enter a weekly goal between 1 and 99 workouts.');
    if (text && (!isWeight(text) || +text < 1 || +text > 1000))
      return invalid(weight, 'Enter a weight between 1 and 1000 kg or leave it blank.');
    finishSetup(+weekly.value, text ? +text : null);
  };
  window.scrollTo(0, 0);
  screen.querySelector('h1').focus({ preventScroll: true });
}

function routineHeading() {
  const create = (style) =>
    `<button class="${style}" aria-haspopup="dialog" onclick="routineEditor()">+ Create routine</button>`;
  const title = '<h1>Your routines</h1>';
  if (db.routines.length)
    return `<div class="between routine-heading">${title}${create('plain compact accent')}</div>`;
  const librarySize = db.exercises.filter((e) => !e.deleted).length;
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
      <p>${librarySize > 1 ? 'Choose from ' + librarySize + ' exercises or add your own.' : 'Save your exercises, sets and reps for your next workout.'}</p>
      ${create('primary full')}
      ${starterButton()}
    </section>`;
}
const streakFlame = `<svg class="streak-flame" width="20" height="22" viewBox="0 0 24 26" aria-hidden="true" fill="currentColor">
  <path fill-rule="evenodd" d="M12 1C13 7 6 8 7 14c-2-1-2-3-2-4C-1 18 5 25 12 25c7 0 12-7 8-15-1 3-2 4-3 4C19 9 16 4 12 1Zm0 22c-4 0-5-4-2-7 0 1 1 2 1 2s2-2 2-5c5 6 3 10-1 10Z"/>
</svg>`;
function celebrateWeeklyGoal() {
  const today = day();
  const { current, workouts } = goalStreak(db, today);
  if (workouts !== (db.weekTarget || 3)) return;
  const milestone = [4, 8, 12, 26, 52].includes(current);
  const title = milestone ? `${current}-week milestone!` : 'Weekly goal reached!';
  const detail = milestone ? 'Weekly goal reached ' + current + ' weeks in a row' : current === 1 ? 'Your streak starts today' : current + ' weeks in a row';
  app.querySelector('.summary h1').insertAdjacentHTML('afterend',
    `<div class="streak-reward${milestone ? ' milestone' : ''}" role="status">${streakFlame}
      <div><strong>${title}</strong><small>${detail}</small></div>
    </div>`);
}
// The first ID is always next. Calendar gaps and edits to history leave this queue alone.
function rotationCandidates() {
  return db.routines.filter((r) => routineExercises(r).length);
}

function pruneRotation() {
  if (!db.rotation) return;
  const available = new Set(rotationCandidates().map((r) => r.id));
  db.rotation = db.rotation.filter((id) => available.has(id));
  if (db.rotation.length < 2) delete db.rotation;
}

function advanceRotation(id) {
  const index = db.rotation?.indexOf(id) ?? -1;
  if (index < 0) return;
  db.rotation = db.rotation.slice(index + 1).concat(db.rotation.slice(0, index + 1));
}

function skipRoutine() {
  advanceRotation(db.rotation[0]);
  save();
  render();
}

function rotationList(candidates) {
  const order = db.rotation || candidates.map((r) => r.id);
  const routines = order.map((id) => candidates.find((r) => r.id === id)).filter(Boolean);
  routines.push(...candidates.filter((r) => !order.includes(r.id)));
  return `<div class="routine-list">${joinHTML(routines, (r) => `
        <div class="routine-order">
          ${reorderGrip(r.name)}
          <label class="check"><span>${esc(r.name)}</span>
            <input type="checkbox" value="${esc(r.id)}" ${order.includes(r.id) ? 'checked' : ''}>
          </label>
        </div>`)}</div><small class="rotation-warning" role="alert"></small>`;
}

function bindRotationList(list) {
  const warning = list.nextElementSibling;
  const selected = () => [...list.querySelectorAll('input:checked')].map((input) => input.value);
  function refresh() {
    const ids = selected();
    for (const input of list.querySelectorAll('input')) {
      const index = ids.indexOf(input.value);
      input.closest('label').dataset.position = index < 0 ? '\u2013' : index + 1;
    }
    return ids;
  }
  function changed() {
    warning.textContent = '';
    db.rotation = refresh();
    save();
  }
  setupExerciseDrag(list, null, changed);
  list.onchange = (event) => {
    if (selected().length < 2) {
      event.target.checked = true;
      warning.textContent = 'Keep at least two routines checked.';
      return;
    }
    changed();
  };
  refresh();
}

function editRotation() {
  const candidates = rotationCandidates();
  if (candidates.length < 2)
    return showNotice('Routine rotation', 'Create at least two routines with exercises to start a rotation.');
  openEditor('Routine rotation', `
    <div class="rotation-editor">
      ${rotationList(candidates)}
      <small class="form-hint">“Up next” starts with the routine marked 1. Finish a routine with at least one working set to advance to the next. After the last one, the order repeats.</small>
      <div class="dialog-actions">
        <button class="primary full" onclick="dialog.close()">Done</button>
      </div>
    </div>`);
  bindRotationList(dialog.querySelector('.routine-list'));
  const original = db.rotation;
  dialog.addEventListener('close', () => {
    if (db.rotation !== original && tab === 'Workout') render();
  }, { once: true });
}

function homeScreen() {
  const all = completedLog(),
    start = weekStart(day()),
    week = all.filter((w) => w.date >= start),
    log = recordLog(all);
  const days = new Set(week.filter(hasWorkingSet).map((w) => w.date));
  const target = db.weekTarget || 3;
  const { current, workouts } = goalStreak(db, day());
  const progress = `${workouts} / ${target} workout${target === 1 ? '' : 's'}`;
  const reached = workouts >= target;
  const records = sumBy(week, (w) => log.get(w.id).length);
  const next = db.rotation?.[0];
  const cards = db.routines.map((r, i) => ({ r, i }));
  if (next) cards.sort((a, b) => Number(b.r.id === next) - Number(a.r.id === next));
  return `<section class="week-card week-summary"><div class="between"><strong>${db.deloadWeek === start ? '<span class="deload">Deload week</span>' : 'This week'}</strong>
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
 ${all.length ? `<div class="between week-streak">
   <span class="${current ? 'accent' : 'muted'}">${streakFlame}${current ? current + '-week streak' : 'Start a streak'}</span>
   <small class="${reached ? 'accent' : ''}">${reached ? 'Goal reached ✓' : (target - workouts) + ' to go'}</small>
 </div>` : ''}
 <div class="between week-totals">
   <small><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h10v6a5 5 0 0 1-10 0zM7 5H3v2a5 5 0 0 0 5 5m9-7h4v2a5 5 0 0 1-5 5m-4 2v6m-4 1h8"/></svg>${records} new record${records === 1 ? '' : 's'}</small>
   <small><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="14" r="8"/><path d="M10 2h4m-2 0v4m6 2 2-2m-8 8v-4"/></svg>${Math.round(sumBy(week, (w) => w.duration) / 60)} min</small>
 </div></section>
 ${routineHeading()}
 ${joinHTML(cards, ({ r, i }) => {
   const { summary, last } = routineOverview(r, all);
   return `<section class="routine${r.id === next ? ' rotation-next' : ''}">
     ${r.id === next ? `<div class="between rotation-actions">
       <button class="plain compact accent" aria-label="Up next: edit routine rotation" aria-haspopup="dialog" onclick="editRotation()">${settingsIcon('rotation')}Up next</button>
       <button class="plain compact" aria-label="Skip ${esc(r.name)}" onclick="skipRoutine()">Skip ›</button>
     </div>` : ''}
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
