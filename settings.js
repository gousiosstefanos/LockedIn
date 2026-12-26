'use strict';

let libraryQuery = '',
  libraryGroup = 'all';
const restTimerEnabled = () => db.restTimerEnabled !== false;
function setRestTimerEnabled(enabled) {
  db.restTimerEnabled = enabled;
  if (!enabled) db.timer = null;
  save();
  render();
}
const defaultRest = () => db.defaultRest ?? 120;
const restSeconds = (e) => (e.customRest ? e.rest : defaultRest());
const restLabel = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

function changeDefaultRest(select) {
  if (select.value === 'custom') {
    select.value = String(defaultRest());
    openEditor(
      'Default rest duration',
      `<form onsubmit="event.preventDefault();saveDefaultRest(this.elements.seconds.valueAsNumber);dialog.close()">
      <label>Rest (seconds)<input name="seconds" type="number" inputmode="numeric" min="1" required value="${defaultRest()}"></label>
      <button class="primary full">Save duration</button></form>`
    );
  } else saveDefaultRest(+select.value);
}
function saveDefaultRest(seconds) {
  db.defaultRest = seconds;
  save();
  render();
}

function settings() {
  const keepOpen = (id) => (app.querySelector('#' + id)?.open ? 'open' : '');
  const durations = [...new Set([60, 90, 120, 150, 180, defaultRest()])].sort((a, b) => a - b);
  const library = db.exercises.filter((e) => !e.deleted);
  const muscles = new Set(library.map((e) => e.muscle.trim()).filter(Boolean));
  const filters = [
    ['all', 'All muscles'],
    ['upper', 'Upper body'],
    ['lower', 'Lower body'],
    ...[...muscles].sort((a, b) => a.localeCompare(b)).map((name) => ['muscle:' + name, name]),
  ];
  if (!filters.some(([value]) => value === libraryGroup)) libraryGroup = 'all';
  const routines = joinHTML(
    db.routines,
    (r, i) => `<button class="list-item" onclick="routineEditor(${i})">
    ${esc(r.name)}<small>${r.ids.length} exercises ›</small></button>`
  );
  app.innerHTML = `<h1>Settings</h1>
    ${
      window.lockedInCloud
        ? `<section class="settings-group">
      <details id="settings-account" ${keepOpen('settings-account')}>
        <summary><h2>Account and sync</h2></summary>
        <div id="account"></div>
      </details>
    </section>`
        : ''
    }
    <section><h2>Rest timer</h2>
      <label class="check"><input type="checkbox" aria-controls="rest-options" ${restTimerEnabled() ? 'checked' : ''} onchange="setRestTimerEnabled(this.checked)"><strong>Enable rest timer</strong></label>
      <fieldset id="rest-options" aria-label="Rest timer options" ${restTimerEnabled() ? '' : 'disabled'}>
        <label>Default rest duration<select onchange="changeDefaultRest(this)">
          ${joinHTML(durations, (s) => `<option value="${s}" ${s === defaultRest() ? 'selected' : ''}>${restLabel(s)}</option>`)}
          <option value="custom">Custom…</option>
        </select></label>
        <small>Applies to all exercises unless you choose a custom duration in the exercise library.</small>
        <label class="check"><input type="checkbox" ${restTimerEnabled() && alertsEnabled() ? 'checked' : ''} onchange="setAlerts(this.checked)">Rest completion alert</label>
        <small>Play a sound and vibrate while LockedIn is open.</small>
        <div id="rest-push">
          <label class="check"><input type="checkbox" onchange="restPush.toggle(this.checked)">Rest notifications on this device</label>
          <small role="status"></small>
        </div>
      </fieldset>
    </section>
    <section><h2>Display</h2><label class="check"><input type="checkbox" ${navigator.wakeLock ? '' : 'disabled'} ${localStorage.getItem('lockedin-awake') === 'on' ? 'checked' : ''} onchange="localStorage.setItem('lockedin-awake',this.checked?'on':'off');refreshScreenLock()">Keep screen awake during workouts</label>
    ${navigator.wakeLock ? '' : '<small>Unavailable on this browser.</small>'}</section>
    <section><h2>Workout sounds</h2>
      <label class="check"><input type="checkbox" ${workoutSoundsEnabled() ? 'checked' : ''} onchange="setWorkoutSounds(this.checked)">Completion sounds</label>
      <small>Play a chime when you finish an exercise or workout.</small>
    </section>
    <section class="settings-group"><details id="settings-routines" ${keepOpen('settings-routines')}>
      <summary><h2>Routines</h2><small>${db.routines.length}</small></summary>
      <button class="full" onclick="routineEditor()">+ Routine</button>
      ${routines}
    </details></section>
    <section class="settings-group"><details id="settings-library" ${keepOpen('settings-library')}>
      <summary><h2>Exercise library</h2><small>${library.length}</small></summary>
      <button class="full" onclick="exerciseEditor()">+ Exercise</button>
      <div class="library-filters">
        <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
        <input type="search" aria-label="Search library" placeholder="Search by name" value="${esc(libraryQuery)}"
          oninput="libraryQuery=this.value;filterLibrary()">
        <label for="library-muscle" hidden>Filter by muscle</label>
        <select id="library-muscle" onchange="libraryGroup=this.value;filterLibrary()">
          ${joinHTML(filters, ([value, label]) => `<option value="${esc(value)}" ${value === libraryGroup ? 'selected' : ''}>${esc(label)}</option>`)}
        </select>
      </div>
      <div class="choices">${joinHTML(db.exercises, (e, i) =>
        e.deleted
          ? ''
          : `
        <button class="list-item" value="${i}" onclick="exerciseEditor(${i})">
          ${esc(e.name)}<small>${esc(e.muscle)} ›</small></button>`
      )}
        <p hidden class="muted" role="status">No matching exercises.</p></div>
    </details></section>
    <section class="settings-group"><details id="settings-backups" ${keepOpen('settings-backups')}>
      <summary><h2>Data and backups</h2></summary>
      <p class="muted">Data is stored on this device and synchronised when signed in and online. Export backups regularly.</p>
      <button class="full" onclick="viewCopies()">Automatic recovery copies</button><button class="full" onclick="exportJSON()">Export full backup (JSON)</button>
      <button class="full" onclick="exportCSV()">Export workouts (Excel-compatible CSV)</button>
      <label>Restore backup (replaces local data)<input type="file" accept=".json,application/json" onchange="importJSON(this)"></label>
    </details></section>`;
  restPush.status();
  filterLibrary();
}
function setWorkoutSounds(enabled) {
  localStorage.setItem('lockedin-workout-sounds', enabled ? 'on' : 'off');
  if (enabled) playCompletionSound();
}
function setAlerts(enabled) {
  localStorage.setItem('lockedin-alerts', enabled ? 'on' : 'off');
  if (enabled) prepareSound();
}
function filterLibrary() {
  const query = libraryQuery.trim().toLowerCase();
  filterChoices(app.querySelector('#settings-library'), (button) => {
    const e = db.exercises[button.value];
    return (
      e.name.toLowerCase().includes(query) &&
      (libraryGroup.startsWith('muscle:')
        ? libraryGroup === 'muscle:' + e.muscle.trim()
        : allowed(e, libraryGroup))
    );
  });
}
function filterList(input) {
  const query = input.value.trim().toLowerCase();
  filterChoices(input.parentElement, (button) => button.textContent.toLowerCase().includes(query));
}
function filterChoices(container, matchesFilter) {
  const list = container.querySelector('.choices');
  let matches = 0;
  for (const button of list.querySelectorAll('.list-item')) {
    button.hidden = !matchesFilter(button);
    if (!button.hidden) matches++;
  }
  list.querySelector('p').hidden = matches > 0;
}

function routineEditor(i = -1) {
  const r = db.routines[i] || { name: '', ids: [] };
  const fixed = ['upper', 'lower'].includes(r.id);
  const items = [...r.ids.map(ex), ...db.exercises.filter((e) => !r.ids.includes(e.id))].filter(
    (e) => e && !e.deleted && allowed(e, r.id)
  );
  openEditor(
    i === -1 ? 'Create routine' : 'Edit routine',
    `<form novalidate onsubmit="saveRoutine(event,${i})">
    <label>Name<input name="name" required maxlength="80" placeholder="Upper A" value="${esc(r.name)}"></label>
    <p class="muted">Check exercises to include. Use the arrows to set their order.</p>
    <div class="routine-list">${
      joinHTML(
        items,
        (
          e
        ) => `<div class="between routine-order" data-types="${esc(JSON.stringify(r.plans?.[e.id]?.types || []))}">
      <label class="check"><input type="checkbox" name="exercise" value="${e.id}" ${r.ids.includes(e.id) ? 'checked' : ''}
        onchange="selectRoutineItem(this)">${esc(e.name)}</label>
      <div class="order-controls">
        <button type="button" aria-label="Move up" onclick="reorderRoutine(this,-1)">↑</button>
        <button type="button" aria-label="Move down" onclick="reorderRoutine(this,1)">↓</button>
      </div>${routinePlanFields(e, r)}</div>`
      ) || '<p>Create an exercise in the library first.</p>'
    }
    </div>
    <div class="dialog-actions"><button class="primary full">Save routine</button>
      ${i >= 0 && !fixed ? `<button type="button" class="danger plain full" onclick="deleteRoutine(${i})">Delete routine</button>` : ''}
    </div></form>`
  );
  setupPlans();
}
function selectRoutineItem(input) {
  const row = input.closest('.routine-order'),
    list = row.parentElement;
  row.querySelector('fieldset').disabled =
    !input.checked || !row.querySelector('[name=override]').checked;
  const firstUnchecked = [...list.children].find((x) => x !== row && !x.querySelector('input').checked);
  list.insertBefore(row, firstUnchecked || null);
}
function reorderRoutine(button, direction) {
  const row = button.closest('.routine-order');
  if (direction < 0) row.previousElementSibling?.before(row);
  else if (row.nextElementSibling?.querySelector('input').checked) row.nextElementSibling.after(row);
  row.scrollIntoView({ block: 'nearest' });
}
function saveRoutine(event, i) {
  event.preventDefault();
  const data = new FormData(event.target),
    name = data.get('name').trim(),
    ids = data.getAll('exercise');
  if (!name || !ids.length)
    return showNotice('Check your routine', 'Give the routine a name and choose at least one exercise.');
  const firstInvalid = event.target.querySelector(':invalid:not(fieldset)');
  if (firstInvalid) {
    const details = firstInvalid.closest('details');
    if (details) details.open = true;
    firstInvalid.reportValidity();
    return;
  }
  const config = collectPlans(event.target);
  if (!config) return;
  if (i === -1) db.routines.push({ id: uid(), name, ids, ...config });
  else Object.assign(db.routines[i], { name, ids, ...config });
  dialog.close();
  save();
  render();
}
async function deleteRoutine(i) {
  if (
    !(await showNotice(
      'Delete routine?',
      'Saved workouts and your current session will stay intact.',
      'Delete routine',
      true
    ))
  )
    return;
  db.routines.splice(i, 1);
  dialog.close();
  save();
  render();
}

function muscleOptions(current) {
  const groups = new Set([
    ...seed.map(([, muscle]) => muscle),
    'Core',
    'Forearms',
    'Hip abductors',
    'Hip adductors',
    'Lats',
    'Lower back',
    'Obliques',
    'Traps',
    'Full body',
  ]);
  for (const e of db.exercises) {
    if (!e.deleted && e.muscle.trim()) groups.add(e.muscle);
  }
  return joinHTML(
    [...groups].sort((a, b) => a.localeCompare(b)),
    (muscle) =>
      `<option value="${esc(muscle)}" ${muscle === current ? 'selected' : ''}>${esc(muscle)}</option>`
  );
}

function exerciseEditor(i = -1, addToSession = false) {
  const e = db.exercises[i] || {
    name: '',
    muscle: '',
    kind: 'weight',
    category: 'both',
    sets: 3,
    min: 8,
    max: 12,
    rest: 120,
    increment: 2.5,
  };
  openEditor(
    i === -1 ? 'Create exercise' : 'Edit exercise',
    `<form onsubmit="saveExercise(event,${i},${addToSession})">
    <label>Name<input name="name" value="${esc(e.name)}" required maxlength="100"></label>
    <label>Primary muscle<select name="muscle" required>
      <option value="" disabled ${e.muscle ? '' : 'selected'}>Select muscle group</option>
      ${muscleOptions(e.muscle)}
    </select></label>
    <div class="secondary-muscles">
      <label for="add-secondary">Secondary muscles <small>Optional</small></label>
      <div class="muscle-tags"></div>
      <select id="add-secondary" aria-describedby="secondary-hint">
        <option value="" disabled selected>Add a muscle</option>${muscleOptions()}
      </select>
      <small id="secondary-hint">Choose up to 3. Each counts as half a set when estimates are enabled.</small>
    </div>
    ${
      i < 0
        ? `<label>Load type<select name="kind" onchange="changeLoadType(this)"><option value="weight">External weight</option>
      <option value="bodyweight">Bodyweight + added kg</option><option value="timed">Timed exercise</option></select></label>`
        : ''
    }
    <label ${e.kind === 'bodyweight' ? '' : 'hidden'}>Bodyweight lifted (%) for volume and 1RM
      <input name="bodyPercent" type="number" min="1" max="100" step="any" required value="${bodyPercent(e)}" ${e.kind === 'bodyweight' ? '' : 'disabled'}>
      <small>Use 100 for pull-ups. For push-ups, enter the share you lift. Applies to all sessions.</small></label>
    <label>Machine settings<input name="machine" placeholder="Gym, seat, pin or handle" maxlength="160" value="${esc(e.machine)}"></label>
 <label>Workout category<select name="category" onchange="updateMemberships(this)">${categoryOptions(category(e))}</select></label>
    <div class="row"><label>Sets<input name="sets" type="number" min="1" max="30" required value="${e.sets}"></label>
      <label><span class="min-label">${e.kind === 'timed' ? 'Min seconds' : 'Min reps'}</span><input name="min" type="number" min="1" required value="${e.min}"></label>
      <label><span class="max-label">${e.kind === 'timed' ? 'Max seconds' : 'Max reps'}</span><input name="max" type="number" min="1" required value="${e.max}"></label></div>
    <div ${restTimerEnabled() ? '' : 'hidden'}>
    <label>Rest duration<select name="restMode" onchange="this.form.elements.rest.disabled=this.form.elements.rest.parentElement.hidden=this.value==='default'">
      <option value="default">Use global default (${restLabel(defaultRest())})</option>
      <option value="custom" ${e.customRest ? 'selected' : ''}>Custom</option>
    </select></label>
    <label ${e.customRest ? '' : 'hidden'}>Rest (seconds)<input name="rest" type="number" inputmode="numeric" min="1" required
      ${e.customRest ? '' : 'disabled'} value="${restSeconds(e)}"></label>
    </div>
    <label ${e.kind === 'timed' ? 'hidden' : ''}>Increment (kg)<input name="increment" inputmode="decimal" required value="${e.increment}"></label>
    <p>Include in routines</p>
    ${joinHTML(
      db.routines,
      (r) => `<label class="check"><input type="checkbox" name="routine" value="${r.id}"
      ${r.ids.includes(e.id) ? 'checked' : ''}>${esc(r.name)}</label>`
    )}
    <div class="dialog-actions"><button class="primary full">${i < 0 ? 'Create' : 'Save'} exercise</button>
      ${i < 0 ? '' : `<button type="button" class="danger full plain" onclick="deleteExercise(${i})">Delete exercise</button>`}</div>
    </form>`
  );
  setupSecondaryMuscles(e.secondary || []);
  updateMemberships(dialog.querySelector('[name=category]'));
}
function setupSecondaryMuscles(saved) {
  const primary = dialog.querySelector('[name=muscle]');
  const picker = dialog.querySelector('#add-secondary');
  const addButton = pickerButtons.get(picker);
  const tags = dialog.querySelector('.muscle-tags');
  const selected = new Set(saved.map((s) => s.name));
  function refresh() {
    tags.innerHTML = joinHTML(
      [...selected],
      (name) =>
        `<input type="hidden" name="secondary" value="${esc(name)}">
       <button type="button" value="${esc(name)}" aria-label="Remove ${esc(name)}">${esc(name)} <span aria-hidden="true">&times;</span></button>`
    );
    for (const option of picker.options) {
      option.disabled = !option.value || option.value === primary.value || selected.has(option.value);
    }
    picker.value = '';
    addButton.hidden = selected.size >= 3;
  }
  primary.onchange = () => {
    selected.delete(primary.value);
    refresh();
  };
  picker.onchange = () => {
    if (!picker.value) return;
    selected.add(picker.value);
    refresh();
    if (addButton.hidden) tags.querySelector('button:last-child').focus({ preventScroll: true });
  };
  tags.onclick = (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    selected.delete(button.value);
    refresh();
    if (event.detail === 0) {
      (tags.querySelector('button') || addButton).focus({ preventScroll: true });
    }
  };
  refresh();
}
function updateMemberships(select) {
  for (const input of dialog.querySelectorAll('[name=routine]')) {
    input.disabled =
      ['upper', 'lower'].includes(input.value) && ![input.value, 'both'].includes(select.value);
  }
}
function changeLoadType(input) {
  const f = input.form,
    timed = input.value === 'timed';
  f.elements.bodyPercent.disabled = f.elements.bodyPercent.parentElement.hidden =
    input.value !== 'bodyweight';
  f.elements.increment.parentElement.hidden = timed;
  f.querySelector('.min-label').textContent = timed ? 'Min seconds' : 'Min reps';
  f.querySelector('.max-label').textContent = timed ? 'Max seconds' : 'Max reps';
  f.elements.min.value = timed ? 30 : 8;
  f.elements.max.value = timed ? 60 : 12;
}
function saveExercise(event, i, addToSession = false) {
  event.preventDefault();
  const f = new FormData(event.target);
  const name = f.get('name').trim(),
    muscle = (f.get('muscle') || '').trim(),
    inc = normalizeWeight(f.get('increment'));
  if (!name || !muscle)
    return showNotice('Check exercise details', 'Enter a name and select a primary muscle.');
  if (!isWeight(inc) || !Number.isFinite(+inc) || +inc <= 0)
    return showNotice('Check exercise details', 'Enter a positive increment.');
  if (+f.get('min') > +f.get('max'))
    return showNotice('Check exercise details', 'Minimum reps cannot exceed maximum reps.');
  const e = db.exercises[i] || { id: uid(), kind: f.get('kind') };
  if (
    addToSession &&
    !allowed({ id: e.id, category: f.get('category'), muscle }, workoutType(db.active))
  )
    return showNotice(
      'Workout category',
      'Select a category that fits this workout or choose Both workouts.'
    );
  const secondary = f
    .getAll('secondary')
    .filter(Boolean)
    // Keep the percentage field for compatibility with existing backups and clients.
    .map((name) => ({ name, share: secondarySetCredit * 100 }));
  if (new Set([muscle, ...secondary.map((s) => s.name)]).size !== secondary.length + 1)
    return showNotice('Check muscles', 'Choose each muscle only once.');
  e.secondary = secondary;
  e.machine = f.get('machine').trim();
  if (e.kind === 'bodyweight') e.bodyPercent = +f.get('bodyPercent');
  Object.assign(e, {
    name,
    muscle,
    category: f.get('category'),
    increment: +inc,
    sets: +f.get('sets'),
    min: +f.get('min'),
    max: +f.get('max'),
    customRest: f.get('restMode') === 'custom',
    rest: f.has('rest') ? +f.get('rest') : defaultRest(),
  });
  if (i < 0) {
    db.exercises.push(e);
    libraryGroup = 'all';
    libraryQuery = '';
  }
  const include = f.getAll('routine');
  for (const r of db.routines) {
    if (!include.includes(r.id)) {
      r.ids = r.ids.filter((id) => id !== e.id);
      prunePlan(r, e.id);
    } else if (!r.ids.includes(e.id)) r.ids.push(e.id);
  }
  if (addToSession) return chooseExercise(e.id, -1);
  dialog.close();
  save();
  render();
}
async function deleteExercise(i) {
  const exercise = db.exercises[i];
  if (!exercise || exercise.deleted) return;
  if (
    !(await showNotice(
      'Delete exercise?',
      `Remove ${exercise.name} from the library and all routines? Past and current workouts will be kept.`,
      'Delete exercise',
      true
    ))
  )
    return;
  // Workouts reference exercise IDs for names, load types and analytics.
  dialog.close();
  exercise.deleted = true;
  for (const routine of db.routines) {
    routine.ids = routine.ids.filter((id) => id !== exercise.id);
    prunePlan(routine, exercise.id);
  }
  save();
  render();
}
