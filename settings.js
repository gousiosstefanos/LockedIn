'use strict';

let libraryQuery = '',
  libraryGroup = 'all';
const restTimerEnabled = () => db.restTimerEnabled !== false;
const coachEnabled = () => db.coachEnabled !== false;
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
      `<form onsubmit="event.preventDefault();saveDefaultRest(this.elements.seconds.valueAsNumber)">
      <label>Rest (seconds)<input name="seconds" type="number" inputmode="numeric" min="1" required value="${defaultRest()}"></label>
      <button class="primary full">Save duration</button></form>`
    );
  } else saveDefaultRest(+select.value);
}
function saveDefaultRest(seconds) {
  if (!integer(seconds))
    return showNotice('Check rest duration', 'Enter a positive whole number of seconds within the supported range.');
  db.defaultRest = seconds;
  dialog.close();
  save();
  render();
}

const settingsIcons = {
  rotation: 'M17 2l4 4-4 4M21 6H7a4 4 0 0 0-4 4v1M7 22l-4-4 4-4M3 18h14a4 4 0 0 0 4-4v-1',
  notifications: 'M6 9a6 6 0 0 1 12 0c0 5 2 6 3 8H3c1-2 3-3 3-8Zm4 11a2.5 2.5 0 0 0 4 0M12 3V2',
  routines: 'M8 5h13M8 12h13M8 19h13M3 5h.2M3 12h.2M3 19h.2',
  rest: 'M20 14a8 8 0 1 1-16 0 8 8 0 0 1 16 0ZM10 2h4M12 2v4M18 8l2-2M12 14l3-4',
  screen: 'M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2ZM11 18h2',
  sound: 'M3 9h4l5-4v14l-5-4H3ZM16 8a6 6 0 0 1 0 8M19 5a10 10 0 0 1 0 14',
  account: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2',
  backups: 'M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0ZM4 6v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0',
};
function settingsIcon(key) {
  if (key === 'coach') return coachLogo;
  return `<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${settingsIcons[key]}"/></svg>`;
}

function openAccountSettings() {
  changeTab('Settings');
  const account = document.querySelector('#settings-account');
  account.open = true;
  // Keep the conflict resolution buttons in view when the two copies differ.
  if (!document.querySelector('#keep-local')) account.scrollIntoView({ block: 'nearest' });
}

function settingSwitch(topic, attributes, icon = '', note = '') {
  const id = 'setting-' + topic;
  return `<div class="setting-switch">
    ${icon ? settingsIcon(icon) : ''}
    <div>${helpLabel(id, helpTopics[topic][0], topic)}
      ${note ? `<small id="${id}-note">${note}</small>` : ''}
    </div>
    <input id="${id}" role="switch" type="checkbox" ${note ? `aria-describedby="${id}-note"` : ''} ${attributes}>
  </div>`;
}

function backupAction(topic, action) {
  return `<div class="backup-action">
    <button class="full" onclick="${action}()">${helpTopics[topic][0]}</button>${helpButton(topic)}
  </div>`;
}

function setRotationEnabled(enabled) {
  if (enabled) db.rotation = rotationCandidates().map((r) => r.id);
  else delete db.rotation;
  save();
  render();
  document.querySelector('#setting-rotation')?.focus({ preventScroll: true });
}

function settings() {
  const keepOpen = (id) => (app.querySelector('#' + id)?.open ? 'open' : '');
  const durations = [...new Set([60, 90, 120, 150, 180, defaultRest()])].sort((a, b) => a - b);
  const candidates = rotationCandidates();
  const canRotate = candidates.length >= 2;
  const expanded = !!db.rotation && app.querySelector('#rotation-toggle')?.getAttribute('aria-expanded') === 'true';
  const library = db.exercises.filter((e) => !e.deleted);
  const routines = joinHTML(
    db.routines,
    (r, i) => `<button class="list-item" onclick="routineEditor(${i})">
    ${esc(r.name)}<small>${r.ids.length} ${r.ids.length === 1 ? 'exercise' : 'exercises'}</small></button>`
  );
  app.innerHTML = `<h1>Settings</h1>
    <h2 class="settings-title" id="training-title">Training</h2>
    <section class="settings-group" aria-labelledby="training-title">
      <details id="settings-library" ${keepOpen('settings-library')}>
        <summary>${navIcon(0)}Exercise library<small>${library.length}</small></summary>
        <button class="full" onclick="exerciseEditor()">+ Exercise</button>
        ${libraryFilters(library, 'library', libraryQuery, libraryGroup)}
        <div class="choices">${exerciseChoices(library, (e, i) =>
          `<button class="list-item" value="${i}" onclick="exerciseEditor(${db.exercises.indexOf(e)})">${esc(e.name)}</button>`
        )}
          <p hidden class="muted" role="status">No matching exercises.</p></div>
      </details>
      <details id="settings-routines" ${keepOpen('settings-routines')}>
        <summary>${settingsIcon('routines')}Routines<small>${db.routines.length}</small></summary>
        <button class="full" onclick="routineEditor()">+ Routine</button>
        ${starterButton()}
        ${routines}
      </details>
      <div class="setting-switch">
        <button class="plain" id="rotation-toggle" aria-expanded="${expanded}" aria-controls="rotation-options">
          ${settingsIcon('rotation')}Routine rotation
        </button>
        ${helpButton('rotation')}
        <input id="setting-rotation" type="checkbox" role="switch" aria-labelledby="rotation-toggle"
          ${db.rotation ? 'checked' : ''} ${canRotate ? '' : 'disabled'} onchange="setRotationEnabled(this.checked)">
      </div>
      <div id="rotation-options" class="rotation-editor" ${expanded ? '' : 'hidden'}>
        ${db.rotation ? rotationList(candidates) :
          `<div class="rotation-hint muted">${canRotate ? 'Turn on rotation to choose your routines.' : 'Add at least two routines with exercises to start.'}</div>`}
      </div>
      ${settingSwitch('coach', `${coachEnabled() ? 'checked' : ''} onchange="db.coachEnabled=this.checked;save()"`, 'coach')}
    </section>
    <h2 class="settings-title" id="preferences-title">During workouts</h2>
    <section class="settings-group" aria-labelledby="preferences-title">
      <details id="settings-rest" ${keepOpen('settings-rest')}>
        <summary>${settingsIcon('rest')}Rest timer<small>${restTimerEnabled() ? restLabel(defaultRest()) : 'Off'}</small></summary>
        <label class="setting-switch">Enable rest timer<input role="switch" type="checkbox" aria-controls="rest-options" ${restTimerEnabled() ? 'checked' : ''} onchange="setRestTimerEnabled(this.checked)"></label>
        <fieldset id="rest-options" aria-label="Rest timer options">
          <label class="rest-duration">Default rest duration<select onchange="changeDefaultRest(this)" aria-describedby="rest-hint" ${restTimerEnabled() ? '' : 'disabled'}>
            ${joinHTML(durations, (s) => `<option value="${s}" ${s === defaultRest() ? 'selected' : ''}>${restLabel(s)}</option>`)}
            <option value="custom">Custom…</option>
          </select></label>
          <small id="rest-hint">Exercises with a custom duration keep their own timer.</small>
          ${settingSwitch('restAlert', `${restTimerEnabled() ? (alertsEnabled() ? 'checked' : '') : 'disabled'} onchange="setAlerts(this.checked)"`)}
        </fieldset>
      </details>
      ${settingSwitch('awake', `${navigator.wakeLock ? '' : 'disabled'} ${localStorage.getItem('lockedin-awake') === 'on' ? 'checked' : ''}
        onchange="localStorage.setItem('lockedin-awake',this.checked?'on':'off');refreshScreenLock()"`,
        'screen', navigator.wakeLock ? '' : 'Unavailable on this browser.')}
      ${settingSwitch('completion', `${workoutSoundsEnabled() ? 'checked' : ''} onchange="setWorkoutSounds(this.checked)"`, 'sound')}
    </section>
    <h2 class="settings-title" id="general-title">General</h2>
    <section class="settings-group" aria-labelledby="general-title">
      ${
        window.lockedInCloud
          ? `<details id="settings-account" ${keepOpen('settings-account')}>
          <summary>${settingsIcon('account')}Account and sync<small id="account-state"></small></summary>
          <div id="account"></div>
        </details>`
          : ''
      }
      <details id="settings-notifications" ${keepOpen('settings-notifications')}>
        <summary>${settingsIcon('notifications')}Notifications</summary>
        <div id="rest-push">
          ${settingSwitch('background', 'aria-describedby="push-hint" onchange="restPush.toggle(this.checked)"')}
          <small id="push-hint" role="status"></small>
        </div>
        ${restPush.workoutSwitch(true)}
      </details>
      <details id="settings-backups" ${keepOpen('settings-backups')}>
        <summary>${settingsIcon('backups')}Data and backups</summary>
        ${backupAction('backup', 'exportJSON')}
        ${backupAction('spreadsheet', 'exportCSV')}
        ${backupAction('automatic', 'viewCopies')}
        <label>Restore from backup<small>Choose a LockedIn JSON file. Restoring replaces your data on this device and may replace the synced copy.</small><input type="file" accept=".json,application/json" onchange="importJSON(this)"></label>
      </details>
    </section>`;
  const toggle = app.querySelector('#rotation-toggle');
  const options = app.querySelector('#rotation-options');
  toggle.onclick = () => {
    options.querySelector('.rotation-warning')?.replaceChildren();
    options.hidden = !options.hidden;
    toggle.setAttribute('aria-expanded', String(!options.hidden));
  };
  if (db.rotation) bindRotationList(options.querySelector('.routine-list'));
  restPush.status();
  setupLibraryFilters(app.querySelector('#settings-library'), library, true);
  for (const summary of app.querySelectorAll('.settings-group summary')) {
    summary.onclick = () => {
      const details = summary.parentElement;
      if (!details.open) requestAnimationFrame(() => details.scrollIntoView({ block: 'nearest' }));
    };
  }
}
function setWorkoutSounds(enabled) {
  localStorage.setItem('lockedin-workout-sounds', enabled ? 'on' : 'off');
  if (enabled) playCompletionSound();
}
function setAlerts(enabled) {
  localStorage.setItem('lockedin-alerts', enabled ? 'on' : 'off');
  if (enabled) prepareSound();
}
const muscleOrder = ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Quads', 'Hamstrings', 'Glutes', 'Hip adductors', 'Calves', 'Abs'];
const exerciseSort = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
function exerciseGroups(items) {
  const groups = new Map();
  items.forEach((exercise, index) => {
    const muscle = exercise.muscle.trim() || 'Other';
    if (!groups.has(muscle)) groups.set(muscle, []);
    groups.get(muscle).push({ exercise, index });
  });
  for (const entries of groups.values()) {
    entries.sort((a, b) => exerciseSort.compare(a.exercise.name, b.exercise.name));
  }
  function rank(muscle) {
    const index = muscleOrder.indexOf(muscle);
    return index === -1 ? muscleOrder.length : index;
  }
  return [...groups].sort(([a], [b]) => rank(a) - rank(b) || exerciseSort.compare(a, b));
}
function exerciseChoices(items, renderChoice) {
  return joinHTML(exerciseGroups(items), ([muscle, entries]) =>
    `<div class="exercise-group" role="group" aria-label="${esc(muscle)}">
      <h3 class="muscle-heading">${esc(muscle)}</h3>
      ${joinHTML(entries, ({ exercise, index }) => renderChoice(exercise, index))}
    </div>`
  );
}
function exerciseSearch(text) {
  return text.toLowerCase().replace(/[\s_-]+/g, '');
}
function libraryFilters(items, id, query = '', group = 'all') {
  const muscles = new Set(items.map((e) => e.muscle.trim()).filter(Boolean));
  const filters = [
    ['all', 'All muscles'],
    ['upper', 'Upper body'],
    ['lower', 'Lower body'],
    ...[...muscles].sort((a, b) => a.localeCompare(b)).map((name) => ['muscle:' + name, name]),
  ];
  return `<div class="library-filters">
    <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
    <input type="search" aria-label="Search ${id}" placeholder="Search by name" value="${esc(query)}">
    <label for="${id}-muscle" hidden>${id === 'library' ? 'Filter by muscle' : 'Filter exercises by muscle'}</label>
    <select id="${id}-muscle">
      ${joinHTML(filters, ([value, label]) => `<option value="${esc(value)}" ${value === group ? 'selected' : ''}>${esc(label)}</option>`)}
    </select>
  </div>`;
}
// Body areas are search shortcuts only. Older backups may still contain a category.
function matchesMuscle(muscle, group) {
  const name = muscle.trim();
  if (group === 'all') return true;
  if (group.startsWith('muscle:')) return group === 'muscle:' + name;
  if (/^full body$/i.test(name)) return true;
  if (group === 'upper')
    return /^(back|lower back|chest|shoulders|delts|biceps|triceps|forearms|traps|lats|arms|pecs)$/i.test(name);
  return /^(quads|quadriceps|hamstrings|glutes|calves|legs|hip abductors|hip adductors|adductors|abductors)$/i.test(name);
}
function setupLibraryFilters(container, items, remember = false) {
  const search = container.querySelector('input[type=search]');
  const select = container.querySelector('.library-filters select');
  function filter() {
    const query = exerciseSearch(search.value);
    const group = select.value;
    if (remember) {
      libraryQuery = search.value;
      libraryGroup = group;
    }
    filterChoices(container, (button) => {
      const e = items[button.value];
      return exerciseSearch(e.name).includes(query) && matchesMuscle(e.muscle, group);
    });
  }
  search.oninput = select.onchange = filter;
  filter();
}
function filterList(input) {
  const query = exerciseSearch(input.value);
  filterChoices(input.parentElement, (button) =>
    exerciseSearch(button.textContent + ' ' + button.parentElement.getAttribute('aria-label')).includes(query)
  );
}
function filterChoices(container, matchesFilter) {
  const list = container.querySelector('.choices');
  let matches = 0;
  for (const button of list.querySelectorAll('.list-item')) {
    button.hidden = !matchesFilter(button);
    if (!button.hidden) matches++;
  }
  for (const group of list.querySelectorAll('.exercise-group')) {
    group.hidden = !group.querySelector('.list-item:not([hidden])');
  }
  list.querySelector('p').hidden = matches > 0;
  list.scrollTop = 0;
}

function routineEditor(i = -1, draft = null, note = '', applyDraft = null) {
  const r = draft || db.routines[i] || { name: '', ids: [] };
  openEditor(
    applyDraft ? 'Customize routine' : draft ? 'Save as routine' : i === -1 ? 'Review routine' : 'Edit routine',
    `<form class="routine-review" novalidate ${draft && !applyDraft ? 'data-from-workout' : ''}>
    <label>Routine name<input name="name" required maxlength="80" placeholder="Upper A" value="${esc(r.name)}"></label>
    ${note ? `<p class="notice">${esc(note)}</p>` : ''}
    <strong class="routine-total"></strong>
    ${i < 0 ? '<small class="form-hint">You can add, remove or reorder exercises later.</small>' : ''}
    <p class="muted routine-hint">Drag to reorder. Tap an exercise to customize.</p>
    <div class="routine-list"></div>
    <button class="full routine-add" type="button">+ Add exercises</button>
    <div class="dialog-actions"><button class="primary full">${applyDraft ? 'Apply changes' : 'Save routine'}</button>
      ${i >= 0 ? `<button type="button" class="danger delete-routine full" onclick="deleteRoutine(${i})">Delete routine</button>` : ''}
    </div></form>`
  );
  dialog.querySelector('.routine-review').onsubmit = (event) => saveRoutine(event, i, applyDraft);
  const list = dialog.querySelector('.routine-list');
  for (const e of routineExercises(r)) appendRoutineExercise(list, e, r.plans?.[e.id]);
  updateSupersetOptions(r.groups);
  setupExerciseDrag(list);
  const add = dialog.querySelector('.routine-add');
  add.onclick = () => chooseRoutineExercises(list);
  if (i === -1 && !draft) {
    const title = dialog.querySelector('#editor-title');
    title.insertAdjacentHTML('beforebegin', '<button class="plain routine-back" aria-label="Back to exercises">&#8249;</button>');
    title.previousElementSibling.onclick = add.onclick;
    chooseRoutineExercises(list, true);
  }
}

// Retain the actual form controls, selections and listeners while a nested editor is open.
function rememberEditor(trigger) {
  const previous = [...dialog.children];
  const scroll = dialog.scrollTop;
  const cancel = dialog.oncancel;
  return (event) => {
    event?.preventDefault();
    dialog.oncancel = cancel;
    dialog.replaceChildren(...previous);
    dialog.scrollTop = scroll;
    trigger.focus({ preventScroll: true });
  };
}
function chooseRoutineExercises(list, first = false) {
  const rows = new Map([...list.children].map((row) => [routineDrafts.get(row).exercise, row]));
  const selected = new Set(rows.keys());
  const name = list.closest('form').elements.name;
  const back = rememberEditor(dialog.querySelector('.routine-add'));

  function showChoices(title) {
    const available = db.exercises.filter((e) => !e.deleted);
    openEditor(
      first ? 'Create routine' : 'Choose exercises',
      `<div class="routine-chooser">
        <label>Routine name<input name="name" required maxlength="80" placeholder="Push Day" value="${esc(title)}"></label>
        ${libraryFilters(available, 'exercises')}
        <button class="plain accent create-exercise">+ Create exercise</button>
        <div class="choices">${exerciseChoices(available, (e, i) =>
          `<button class="list-item" value="${i}" aria-pressed="false">
            <span>${esc(e.name)}</span><span class="choice-number" aria-hidden="true"></span>
          </button>`
        )}
          <p hidden class="muted" role="status">No matching exercises.</p>
        </div>
        <div class="dialog-actions"><button class="primary full">Review routine</button></div>
      </div>`
    );
    const chooser = dialog.querySelector('.routine-chooser');
    setupLibraryFilters(chooser, available);
    const input = chooser.querySelector('[name=name]');
    const review = chooser.querySelector('.primary');
    if (!first) dialog.querySelector('[aria-label="Close"]').onclick = dialog.oncancel = back;
    const buttons = chooser.querySelectorAll('.choices button');
    function refresh() {
      const order = new Map([...selected].map((e, i) => [e, i + 1]));
      for (const button of buttons) {
        const position = order.get(available[button.value]);
        button.setAttribute('aria-pressed', String(!!position));
        if (position) button.setAttribute('aria-description', 'Exercise ' + position + ' of ' + selected.size);
        else button.removeAttribute('aria-description');
        button.querySelector('.choice-number').textContent = position || '';
      }
      review.disabled = !selected.size;
      review.textContent = selected.size ? 'Review routine (' + selected.size + ')' : 'Review routine';
    }
    refresh();
    chooser.querySelector('.choices').onclick = (event) => {
      const button = event.target.closest('button');
      if (!button) return;
      const exercise = available[button.value];
      if (!selected.delete(exercise)) selected.add(exercise);
      refresh();
    };
    review.onclick = () => {
      if (!input.value.trim()) input.value = '';
      if (!input.reportValidity()) return;
      name.value = input.value.trim();
      back();
      list.replaceChildren();
      for (const exercise of selected) {
        if (rows.has(exercise)) list.append(rows.get(exercise));
        else appendRoutineExercise(list, exercise);
      }
      updateSupersetOptions();
      dialog.scrollTop = 0;
      dialog.querySelector('#editor-title').focus({ preventScroll: true });
    };
    const create = chooser.querySelector('.create-exercise');
    create.onclick = () => {
      const returnToChooser = rememberEditor(create);
      exerciseEditor(-1, {
        name: chooser.querySelector('input[type=search]').value.trim().slice(0, 80),
        onCreate(exercise) {
          selected.add(exercise);
          showChoices(input.value);
        },
      });
      dialog.querySelector('[aria-label="Close"]').onclick = dialog.oncancel = returnToChooser;
    };
  }
  showChoices(name.value);
}
function saveRoutine(event, i, applyDraft) {
  event.preventDefault();
  const data = new FormData(event.target),
    name = data.get('name').trim(),
    ids = data.getAll('exercise');
  if (!name || !ids.length)
    return showNotice('Check your routine', 'Give the routine a name and choose at least one exercise.');
  const firstInvalid = event.target.querySelector(':invalid:not(fieldset)');
  if (firstInvalid) {
    firstInvalid.reportValidity();
    return;
  }
  const config = collectPlans(event.target);
  if (!config) return;
  if (applyDraft) return applyDraft({ name, ids, ...config });
  if (i === -1) db.routines.push({ id: uid(), name, ids, ...config });
  else Object.assign(db.routines[i], { name, ids, ...config });
  dialog.close();
  save();
  if (event.target.hasAttribute('data-from-workout')) {
    const button = app.querySelector('.save-as-routine');
    button.textContent = 'Routine saved';
    button.disabled = true;
    notify('Routine saved to Workout');
    return;
  }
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
  archiveCopy(db, 'Before deleting a routine');
  db.routines.splice(i, 1);
  pruneRotation();
  dialog.close();
  save();
  render();
}

function muscleOptions(current) {
  const groups = new Set([
    ...seed.map((e) => e.muscle),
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

function exerciseEditor(i = -1, options = {}) {
  const memberships = options.onCreate ? [] : db.routines;
  const e = db.exercises[i] || {
    name: options.name || '',
    muscle: '',
    kind: 'weight',
    sets: 3,
    min: 8,
    max: 12,
    rest: 120,
    increment: 2.5,
  };
  openEditor(
    i === -1 ? 'Create exercise' : 'Edit exercise',
    `<form>
    <label>Exercise name<input name="name" placeholder="e.g. Bench press" value="${esc(e.name)}" required maxlength="100"></label>
    <label>Primary muscle<select name="muscle" required>
      <option value="" disabled ${e.muscle ? '' : 'selected'}>Select muscle group</option>
      ${muscleOptions(e.muscle)}
    </select></label>
    ${
      i < 0
        ? `<label>Exercise type<select name="kind" onchange="changeExerciseType(this)"><option value="weight">Weighted</option>
      <option value="bodyweight">Bodyweight</option><option value="timed">Timed exercise</option></select></label><small class="form-hint">Exercise type is fixed once saved.</small>`
        : ''
    }
    <div class="row"><label>Sets<input name="sets" type="number" min="1" max="30" required value="${e.sets}"></label>
      <label><span class="min-label">${e.kind === 'timed' ? 'Min seconds' : 'Min reps'}</span><input name="min" type="number" min="1" required value="${e.min}"></label>
      <label><span class="max-label">${e.kind === 'timed' ? 'Max seconds' : 'Max reps'}</span><input name="max" type="number" min="1" required value="${e.max}"></label></div>
    ${i < 0 ? '<small class="form-hint">You can adjust these sets and targets later.</small>' : ''}
    <details class="exercise-options">
      <summary>Advanced options <small>Optional</small></summary>
      <div class="secondary-muscles">
        ${helpLabel('add-secondary', 'Secondary muscles', 'secondary', true)}
        <div class="muscle-tags"></div>
        <select id="add-secondary" aria-describedby="secondary-hint">
          <option value="" disabled selected>Add a muscle</option>${muscleOptions()}
        </select>
        <small id="secondary-hint">Choose up to 3 other muscles.</small>
      </div>
      <div class="help-field">
        ${helpLabel('equipment-notes', 'Equipment notes', 'equipment', true)}
        <input id="equipment-notes" name="machine" placeholder="e.g. Seat 4, wide grip" maxlength="160" value="${esc(e.machine)}">
      </div>
      <div ${restTimerEnabled() ? '' : 'hidden'}>
        <label>Rest duration<select name="restMode" onchange="this.form.elements.rest.disabled=this.form.elements.rest.parentElement.hidden=this.value==='default'">
          <option value="default">Default (${restLabel(defaultRest())})</option>
          <option value="custom" ${e.customRest ? 'selected' : ''}>Custom</option>
        </select></label>
        <label ${e.customRest ? '' : 'hidden'}>Rest (seconds)<input name="rest" type="number" inputmode="numeric" min="1" required
          ${e.customRest ? '' : 'disabled'} value="${restSeconds(e)}"></label>
      </div>
      <div class="help-field" ${e.kind === 'timed' ? 'hidden' : ''}>
        ${helpLabel('weight-step', 'Weight step (kg)', 'step')}
        <input id="weight-step" name="increment" inputmode="decimal" placeholder="${e.increment}" value="${e.increment}" ${e.kind === 'timed' ? 'disabled' : ''}>
      </div>
      <div class="help-field" ${e.kind === 'bodyweight' ? '' : 'hidden'}>
        ${helpLabel('body-percent', 'Bodyweight lifted (%)', 'percent')}
        <input id="body-percent" name="bodyPercent" type="number" min="1" max="100" step="any" placeholder="${bodyPercent(e)}" value="${bodyPercent(e)}" aria-describedby="percent-hint" ${e.kind === 'bodyweight' ? '' : 'disabled'}>
        <small id="percent-hint">This affects volume and strength estimates for all sessions.</small>
      </div>
    </details>
    ${memberships.length ? '<p class="between routine-inclusion">Include in routines <small>Optional</small></p>' : ''}
    ${joinHTML(
      memberships,
      (r) => `<label class="check"><input type="checkbox" name="routine" value="${r.id}"
      ${r.ids.includes(e.id) ? 'checked' : ''}>${esc(r.name)}</label>`
    )}
    <div class="dialog-actions"><button class="primary full">${i < 0 ? 'Create' : 'Save'} exercise</button>
      ${i < 0 ? '' : `<button type="button" class="danger full plain" onclick="deleteExercise(${i})">Delete exercise</button>`}</div>
    </form>`
  );
  const form = dialog.querySelector('form');
  form.onsubmit = (event) => saveExercise(event, i, options);
  const advanced = form.querySelector('.exercise-options');
  advanced.addEventListener('invalid', () => {
    advanced.open = true;
  }, true);
  setupSecondaryMuscles(e.secondary || []);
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
function changeExerciseType(input) {
  const f = input.form,
    timed = input.value === 'timed';
  f.elements.bodyPercent.disabled = f.elements.bodyPercent.parentElement.hidden =
    input.value !== 'bodyweight';
  f.elements.increment.disabled = f.elements.increment.parentElement.hidden = timed;
  f.querySelector('.min-label').textContent = timed ? 'Min seconds' : 'Min reps';
  f.querySelector('.max-label').textContent = timed ? 'Max seconds' : 'Max reps';
  f.elements.min.value = timed ? 30 : 8;
  f.elements.max.value = timed ? 60 : 12;
}
function saveExercise(event, i, { addToSession, onCreate }) {
  event.preventDefault();
  const f = new FormData(event.target);
  const name = f.get('name').trim(),
    muscle = (f.get('muscle') || '').trim(),
    inc = normalizeWeight(f.get('increment')?.trim() || String(db.exercises[i]?.increment ?? 2.5));
  if (!name || !muscle)
    return showNotice('Check exercise details', 'Enter a name and select a primary muscle.');
  if (!isWeight(inc) || !Number.isFinite(+inc) || +inc <= 0) {
    event.target.querySelector('.exercise-options').open = true;
    return showNotice('Check weight step', 'Enter a weight step greater than zero.');
  }
  const plan = {
    increment: +inc,
    sets: +f.get('sets'),
    min: +f.get('min'),
    max: +f.get('max'),
    customRest: f.get('restMode') === 'custom',
    rest: f.has('rest') ? +f.get('rest') : defaultRest(),
  };
  if (plan.min > plan.max)
    return showNotice('Check exercise details', 'The minimum cannot be higher than the maximum.');
  const e = db.exercises[i] || { id: uid(), kind: f.get('kind') };
  if (!validPlan({ ...e, ...plan })) {
    if (!integer(plan.rest)) event.target.querySelector('.exercise-options').open = true;
    return showNotice('Check exercise details', 'Use 1–30 sets and positive whole numbers for the range and rest duration.');
  }
  const secondary = f
    .getAll('secondary')
    .filter(Boolean)
    // Keep the percentage field for compatibility with existing backups and clients.
    .map((name) => ({ name, share: secondarySetCredit * 100 }));
  if (new Set([muscle, ...secondary.map((s) => s.name)]).size !== secondary.length + 1)
    return showNotice('Check muscles', 'Choose each muscle only once.');
  e.secondary = secondary;
  e.machine = f.get('machine').trim();
  if (e.kind === 'bodyweight') e.bodyPercent = +(f.get('bodyPercent') || bodyPercent(e));
  Object.assign(e, { name, muscle, ...plan });
  if (i < 0) {
    db.exercises.push(e);
    if (onCreate) {
      save();
      render();
      return onCreate(e);
    }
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
  pruneRotation();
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
  // Preserve the plans, supersets and rotation before pruning any references.
  const form = dialog.querySelector('form');
  const backedUp = await archiveCopy(db, 'Before deleting an exercise');
  if (!dialog.open || !form?.isConnected || db.exercises[i] !== exercise) return;
  if (
    !backedUp &&
    !(await showNotice(
      'Delete without a backup?',
      'The automatic backup failed. Cancel to download a backup in Settings before deleting this exercise.',
      'Delete anyway',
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
  pruneRotation();
  save();
  render();
}
