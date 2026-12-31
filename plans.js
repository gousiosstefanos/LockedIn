'use strict';
function prescribed(e, plan) {
  if (!plan) return e;
  const { sets, min, max, rest, increment, customRest, types } = plan;
  return { ...e, sets, min, max, rest, increment, customRest, types };
}
const currentExercise = (item) => prescribed(ex(item.id), item.plan);
const editIcon = `<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m15 5 4 4M4 20l5-1L21 7a2.8 2.8 0 0 0-4-4L5 15z"/></svg>`;
function routineExercises(r) {
  return r.ids.map(ex).filter((e) => e && !e.deleted);
}
function routineOverview(r, all) {
  const items = routineExercises(r).map((e) => prescribed(e, r.plans?.[e.id]));
  const history = all.filter((w) => w.routineId === r.id);
  const avg = averageDuration(history);
  const sets = sumBy(items, (e) => e.sets - (e.types?.filter((t) => t === 'warmup').length || 0));
  const summary = `${items.length} ${items.length === 1 ? 'exercise' : 'exercises'} · ${setCount(sets, true)}${avg ? ' · ~' + avg + ' min' : ''}`;
  return { items, summary, last: history.at(-1) };
}
function routinePreview(i) {
  const r = db.routines[i];
  const { items, summary } = routineOverview(r, completedLog());
  const timed = items.some((e) => e.kind === 'timed');
  openEditor(
    r.name,
    `<small class="preview-summary">${summary}</small>
    <div class="between preview-heading"><span>Exercise</span><span>Sets × ${timed ? 'reps / time' : 'reps'}</span></div>
    <ol class="preview-list" aria-label="Exercises">
      ${joinHTML(items, (e, index) => {
        const target = e.min === e.max ? e.min : e.min + '–' + e.max;
        const warmups = e.types?.filter((t) => t === 'warmup').length;
        return `<li>
          <span class="preview-number" aria-hidden="true">${String(index + 1).padStart(2, '0')}</span>
          <div><strong>${esc(e.name)}</strong>
            <small>${esc(e.muscle)} · <span><svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="13" r="9"/><path d="M12 9v4l3 1M9 1h6"/></svg> ${restLabel(restSeconds(e))} rest</span>${r.groups?.[e.id] ? ' · Superset' : ''}${warmups ? ' · Includes ' + warmups + ' warm-up' + (warmups > 1 ? 's' : '') : ''}</small>
          </div>
          <b class="accent">${e.sets} × ${target}${e.kind === 'timed' ? ' s' : ''}</b>
        </li>`;
      })}
    </ol>
    <div class="routine-actions">
      <button aria-label="Edit routine" onclick="routineEditor(${i})">${editIcon}Edit</button>
      <button class="primary" onclick="dialog.close();start('${r.id}')">Start workout</button>
    </div>`
  );
}
// Logged weights, reps, times and notes are performance data, not changes to a routine.
function canSaveRoutine(w) {
  const items = w.items.filter((item) => !ex(item.id).deleted);
  if (!items.length) return false;
  const routine = db.routines.find((r) => r.id === w.routineId);
  if (!routine || routine.ids.length !== items.length) return true;
  return items.some((item, i) => {
    if (item.id !== routine.ids[i]) return true;
    const planned = prescribed(ex(item.id), routine.plans?.[item.id]);
    const logged = currentExercise(item);
    if (item.sets.length !== planned.sets ||
        item.sets.some((s, j) => setType(s) !== (planned.types?.[j] || 'normal'))) return true;
    if (logged.min !== planned.min || logged.max !== planned.max ||
        logged.increment !== planned.increment || restSeconds(logged) !== restSeconds(planned)) return true;
    // Groups can have different IDs after unlinking and re-pairing the same exercises.
    const group = routine.groups?.[item.id];
    return items.some((other) => other !== item &&
      (!!item.group && item.group === other.group) !==
      (!!group && group === routine.groups?.[other.id]));
  });
}

function routineFromWorkout(id) {
  const workout = db.workouts.find((w) => w.id === id);
  const items = workout.items.filter((item) => !ex(item.id).deleted);
  const base = workout.name.trim() || 'Custom workout';
  const names = new Set(db.routines.map((r) => r.name.toLowerCase()));
  let name = base.slice(0, 80);
  for (let n = 2; names.has(name.toLowerCase()); n++) {
    const suffix = ' (' + n + ')';
    name = base.slice(0, 80 - suffix.length) + suffix;
  }
  const draft = { name, ids: [], plans: {}, groups: {} };
  const notes = [];
  if (items.length < workout.items.length) notes.push('Deleted exercises were left out.');
  if (items.some((item) => item.sets.length > 30))
    notes.push('Routines keep the first 30 sets of each exercise.');
  for (const item of items) {
    const e = currentExercise(item);
    const sets = item.sets.slice(0, 30);
    const targets = sets.filter(working).map((s) => +(s.seconds ?? s.reps));
    const useLoggedRange = !item.plan && targets.length > 0;
    draft.ids.push(item.id);
    draft.plans[item.id] = {
      sets: sets.length,
      min: useLoggedRange ? Math.min(...targets) : e.min,
      max: useLoggedRange ? Math.max(...targets) : e.max,
      rest: e.rest,
      customRest: !!e.customRest,
      increment: e.increment,
      types: sets.map(setType),
    };
    if (item.group) draft.groups[item.id] = item.group;
  }
  routineEditor(-1, draft, notes.join(' '));
}

function reorderGrip(name) {
  return `<button type="button" class="plain reorder-grip" aria-label="Reorder ${esc(name)}" aria-keyshortcuts="ArrowUp ArrowDown" aria-haspopup="dialog" aria-expanded="false" aria-controls="choice-picker">
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 5h14M3 10h14M3 15h14"/></svg>
    </button>`;
}

// Routine edits stay with their rows until the user saves the whole routine.
const routineDrafts = new WeakMap();
function appendRoutineExercise(list, exercise, plan) {
  const { name, id } = exercise;
  const row = document.createElement('div');
  row.className = 'routine-order';
  row.innerHTML = `<input type="hidden" name="exercise" value="${esc(id)}">
    ${reorderGrip(name)}
    <button type="button" class="plain routine-customize" aria-label="Customize ${esc(name)}">
      <span class="routine-name">${esc(name)}</span>
      <small class="routine-target"></small>
    </button>
    <button type="button" class="routine-more" aria-label="Options for ${esc(name)}"
      aria-describedby="plan-summary-${esc(id)}" aria-haspopup="dialog" aria-controls="choice-picker"
      aria-expanded="false" data-align="end" onclick="routineMenu(this)">⋯</button>
    <small class="plan-summary" id="plan-summary-${esc(id)}"></small>`;
  row.querySelector('.routine-customize').onclick = () => editRoutinePlan(row);
  routineDrafts.set(row, { exercise, plan });
  list.append(row);
}

function setupExerciseDrag(list, onWorkoutMove, onReorder = updateSupersetOptions) {
  const inDialog = dialog.contains(list);
  const scroller = inDialog ? dialog : document.scrollingElement;
  const footer = !inDialog
    ? document.querySelector('#nav')
    : list.parentElement.querySelector('.dialog-actions');
  const index = (row) => Array.prototype.indexOf.call(list.children, row);
  const rowFor = (grip) => grip.closest('.routine-order, .workout-row');
  let drag = null;
  let moved = false;
  let frame;
  function commit(row, from) {
    const to = index(row);
    if (from === to) return;
    if (onWorkoutMove) onWorkoutMove(from, to);
    else onReorder();
  }
  function move(grip, direction) {
    const row = rowFor(grip);
    const from = index(row);
    if (direction < 0) row.previousElementSibling?.before(row);
    else row.nextElementSibling?.after(row);
    commit(row, from);
    if (grip.isConnected) {
      grip.focus({ preventScroll: true });
      grip.scrollIntoView({ block: 'nearest' });
    }
  }
  list.onkeydown = (event) => {
    if (!event.target.matches('.reorder-grip')) return;
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    move(event.target, event.key === 'ArrowUp' ? -1 : 1);
  };
  // Tapping the grip also lets people reorder without dragging.
  function showMoves(event) {
    const grip = event.target.closest('.reorder-grip');
    if (!grip) return;
    // Handle a tap directly. Browsers can suppress the click after a cancelled gesture.
    if (event.type === 'touchend') {
      event.preventDefault();
      if (event.touches.length || moved) return;
    } else if (moved && event.detail) return;
    const row = rowFor(grip);
    showPickerChoices(
      grip,
      [
        { label: 'Move up', disabled: !row.previousElementSibling, direction: -1 },
        { label: 'Move down', disabled: !row.nextElementSibling, direction: 1 },
      ],
      (option) => move(grip, option.direction)
    );
  }
  list.onclick = list.ontouchend = showMoves;
  list.onpointerdown = (event) => {
    const grip = event.target.closest('.reorder-grip');
    if (!grip || !event.isPrimary || event.button !== 0 || drag) return;
    const row = rowFor(grip);
    const y = event.clientY;
    moved = false;
    drag = {
      row,
      from: index(row),
      id: event.pointerId,
      start: y,
      y,
      offset: y - row.getBoundingClientRect().top,
      next: row.nextElementSibling,
    };
    grip.setPointerCapture(event.pointerId);
  };
  function position() {
    if (!list.isConnected || (inDialog && !dialog.open)) return;
    const { row, offset, y } = drag;
    const top = !inDialog ? 60 : dialog.getBoundingClientRect().top + 44;
    const timer = onWorkoutMove && document.querySelector('#timer:not([hidden])');
    const bottom = (timer || footer).getBoundingClientRect().top - 44;
    const speed = y < top ? y - top : y > bottom ? y - bottom : 0;
    const before = scroller.scrollTop;
    if (speed) scroller.scrollTop += Math.sign(speed) * Math.min(12, Math.ceil(Math.abs(speed) / 4));
    if (scroller.scrollTop !== before) frame = requestAnimationFrame(position);

    // Move siblings around the captured grip so touch tracking survives a reorder.
    const target = Math.max(
      0,
      Math.min(y - offset - list.getBoundingClientRect().top, list.offsetHeight - row.offsetHeight)
    );
    const middle = (item) => item.offsetTop + item.offsetHeight / 2;
    while (row.previousElementSibling && target < middle(row.previousElementSibling))
      row.after(row.previousElementSibling);
    while (row.nextElementSibling && target + row.offsetHeight > middle(row.nextElementSibling))
      row.before(row.nextElementSibling);
    row.style.transform = `translateY(${target - row.offsetTop}px)`;
  }
  list.onpointermove = (event) => {
    if (event.pointerId !== drag?.id) return;
    if (!moved && Math.abs(event.clientY - drag.start) < 5) return;
    if (!moved) {
      // Keep scroll position when an expanded workout card folds during a drag.
      const body = drag.row.querySelector('.exercise-body');
      if (body) list.style.marginBottom = body.offsetHeight + 'px';
      drag.row.classList.add('dragging');
      moved = true;
    }
    drag.y = event.clientY;
    cancelAnimationFrame(frame);
    position();
  };
  function finish(cancel) {
    cancelAnimationFrame(frame);
    const { row, next, from } = drag;
    drag = null;
    list.style.marginBottom = '';
    row.classList.remove('dragging');
    row.style.transform = '';
    if (!moved) return;
    if (cancel) list.insertBefore(row, next);
    else commit(row, from);
  }
  list.onpointerup =
    list.onpointercancel =
    list.onlostpointercapture =
      (event) => {
        if (event.pointerId === drag?.id) finish(event.type !== 'pointerup');
      };
}

function updateSupersetOptions(groups) {
  let previous = null;
  const groupTails = new Map();
  const seen = new Set();
  for (const row of dialog.querySelectorAll('.routine-order')) {
    const draft = routineDrafts.get(row);
    if (groups) {
      // Exercises can have moved apart while logging the workout.
      const group = groups[draft.exercise.id];
      draft.paired = !!group && groupTails.has(group);
      draft.partner = draft.paired ? groupTails.get(group) : previous;
      if (group) groupTails.set(group, draft.exercise);
    } else if (!draft.paired || draft.previous !== previous || !seen.has(draft.partner)) {
      draft.paired = false;
      draft.partner = previous;
    }
    draft.previous = previous;
    seen.add(draft.exercise);
    updatePlanSummary(row);
    previous = draft.exercise;
  }
  updateRoutineTotal();
}
function updateRoutineTotal() {
  const rows = [...dialog.querySelectorAll('.routine-order')];
  const total = sumBy(rows, (row) => {
    const { exercise, plan } = routineDrafts.get(row);
    const input = row.querySelector('[name=sets]');
    return input && input.validity.valid ? +input.value : (plan || exercise).sets;
  });
  dialog.querySelector('.routine-total').textContent =
    `${rows.length} ${rows.length === 1 ? 'exercise' : 'exercises'} · ${setCount(total)}`;
  dialog.querySelector('.routine-review .primary.full').disabled = !rows.length;
}
function updatePlanSummary(row) {
  const { exercise, plan, partner, paired } = routineDrafts.get(row);
  const target = plan || exercise;
  const range = target.min === target.max ? target.min : target.min + '–' + target.max;
  const unit = exercise.kind === 'timed' ? 's' : 'reps';
  row.querySelector('.routine-target').textContent =
    `${setCount(target.sets)} · ${range} ${unit}` +
    (plan ? ' · ' + restSeconds(prescribed(exercise, plan)) + 's rest' : '');
  row.querySelector('.plan-summary').textContent = paired ? 'Superset with ' + partner.name : '';
}
function routineMenu(button) {
  const row = button.closest('.routine-order');
  const draft = routineDrafts.get(row);
  const actions = [];
  if (draft.partner) {
    actions.push({
      label: draft.paired ? 'Remove superset' : 'Superset with ' + draft.partner.name,
      run() {
        draft.paired = !draft.paired;
        updatePlanSummary(row);
      },
    });
  }
  if (draft.plan) {
    actions.push({
      label: 'Use exercise defaults',
      run() {
        draft.plan = null;
        row.querySelector('.plan')?.remove();
        updatePlanSummary(row);
        updateRoutineTotal();
      },
    });
  }
  actions.push({
    label: 'Remove from routine',
    run() {
      const neighbor = row.nextElementSibling || row.previousElementSibling;
      row.remove();
      updateSupersetOptions();
      (neighbor?.querySelector('.routine-more') || dialog.querySelector('.routine-add')).focus({
        preventScroll: true,
      });
    },
  });
  showPickerChoices(button, actions, (action) => action.run());
}
function editRoutinePlan(row) {
  const existing = row.querySelector('.plan');
  if (existing) return row.scrollIntoView({ block: 'start' });
  const { exercise, plan } = routineDrafts.get(row);
  const p = prescribed(exercise, plan);
  const timed = exercise.kind === 'timed';
  const input = (name, label, value, min = 1, max = 9999, step = 1) =>
    `<label>${label}<input type="number" name="${name}" value="${value}" min="${min}" max="${max}" step="${step}" required></label>`;
  const fields = document.createElement('fieldset');
  fields.className = 'plan';
  fields.setAttribute('aria-label', 'Customize ' + exercise.name);
  fields.innerHTML = `<small>Only applies to this routine</small>
    <div class="row">${input('sets', 'Sets', p.sets, 1, 30)}${input('min', timed ? 'Min s' : 'Min reps', p.min)}${input('max', timed ? 'Max s' : 'Max reps', p.max)}</div>
    <div class="row">${input('rest', 'Rest (s)', restSeconds(p), 1, 86400)}
      ${timed ? '' : `<div class="help-field">${helpLabel('plan-step-' + esc(exercise.id), 'Weight step (kg)', 'step')}
        <input id="plan-step-${esc(exercise.id)}" type="number" name="increment" value="${p.increment}" min="0.000001" max="9999" step="any" required></div>`}
    </div>
    <div class="planned-types"></div>
    <div class="row"><button type="button" class="plain cancel-plan">Cancel</button><button type="button" class="primary">Done</button></div>`;
  row.append(fields);
  const sets = fields.querySelector('[name=sets]');
  const types = fields.querySelector('.planned-types');
  let choices = plan?.types || [];
  function draw() {
    const n = Math.min(30, Math.max(1, +sets.value || 1));
    types.innerHTML = Array.from(
      { length: n },
      (_, i) =>
        `<label>Set ${i + 1}<select name="planned">${joinHTML(
          Object.entries(setTypes).filter(([k]) => !timed || ['normal', 'warmup'].includes(k)),
          ([k, v]) => `<option value="${k}" ${k === choices[i] ? 'selected' : ''}>${v.name}</option>`
        )}</select></label>`
    ).join('');
    setupPickers(types);
  }
  types.onchange = () => (choices = [...types.querySelectorAll('select')].map((s) => s.value));
  sets.oninput = () => {
    draw();
    updateRoutineTotal();
  };
  draw();
  function close() {
    fields.remove();
    updateRoutineTotal();
    row.querySelector('.routine-customize').focus({ preventScroll: true });
    row.scrollIntoView({ block: 'nearest' });
  }
  fields.querySelector('.cancel-plan').onclick = close;
  fields.querySelector('.primary').onclick = () => {
    const next = readRoutinePlan(fields, exercise);
    if (!next) return;
    routineDrafts.get(row).plan = next;
    updatePlanSummary(row);
    close();
  };
  row.scrollIntoView({ block: 'start' });
}
function readRoutinePlan(fields, exercise) {
  const invalid = fields.querySelector(':invalid');
  if (invalid) {
    invalid.reportValidity();
    return;
  }
  const get = (name) => fields.querySelector('[name="' + name + '"]');
  const plan = {
    sets: +get('sets').value,
    min: +get('min').value,
    max: +get('max').value,
    rest: +get('rest').value,
    customRest: true,
    increment: +get('increment')?.value || exercise.increment,
    types: [...fields.querySelectorAll('[name=planned]')].map((el) => el.value),
  };
  if (!validPlan(plan)) {
    showNotice('Check ' + exercise.name, 'Set a valid range and check the rest duration and weight step.');
    return;
  }
  return plan;
}
function collectPlans(form) {
  const plans = {},
    groups = {};
  for (const row of form.querySelectorAll('.routine-order')) {
    const { exercise, partner, paired, plan } = routineDrafts.get(row);
    if (paired) groups[exercise.id] = groups[partner.id] ?? (groups[partner.id] = uid());
    // Saving the routine also applies edits still open inline.
    const fields = row.querySelector('.plan');
    if (fields) {
      plans[exercise.id] = readRoutinePlan(fields, exercise);
      if (!plans[exercise.id]) return;
    } else if (plan) plans[exercise.id] = plan;
  }
  return { plans, groups };
}
function prunePlan(r, id) {
  if (r.plans) delete r.plans[id];
  if (r.groups?.[id]) {
    delete r.groups[id];
    pruneRoutineGroups(r.groups);
  }
}

// Starter plans share prescriptions, never saved routine objects.
// Each row holds the built-in exercise ID, sets, minimum reps, maximum reps and rest in seconds.
const starterRoutines = {
  'Full Body A': [
    ['e7', 3, 8, 12, 120],
    ['e22', 3, 8, 12, 120],
    ['e14', 3, 8, 12, 120],
    ['e9', 2, 10, 15, 90],
    ['e4', 2, 12, 15, 90],
    ['e12', 2, 10, 15, 60],
  ],
  'Full Body B': [
    ['e38', 3, 8, 12, 120],
    ['e2', 3, 8, 12, 120],
    ['e1', 3, 8, 12, 120],
    ['e39', 2, 8, 12, 120],
    ['e6', 2, 10, 15, 90],
    ['e19', 2, 10, 15, 90],
  ],
  'Upper A': [
    ['e13', 3, 6, 10, 180],
    ['e14', 3, 8, 12, 120],
    ['e21', 2, 8, 12, 120],
    ['e1', 3, 8, 12, 120],
    ['e4', 3, 12, 15, 90],
    ['e19', 2, 10, 15, 90],
    ['e6', 2, 10, 15, 90],
  ],
  'Lower A': [
    ['e16', 3, 6, 10, 180],
    ['e15', 3, 8, 12, 180],
    ['e8', 2, 10, 15, 90],
    ['e9', 2, 10, 15, 90],
    ['e11', 3, 12, 20, 90],
    ['e12', 3, 10, 15, 90],
  ],
  'Upper B': [
    ['e2', 3, 8, 12, 120],
    ['e27', 3, 8, 12, 120],
    ['e17', 2, 8, 12, 120],
    ['e0', 3, 6, 10, 120],
    ['e3', 2, 10, 15, 90],
    ['e5', 2, 10, 15, 90],
    ['e18', 2, 10, 15, 90],
  ],
  'Lower B': [
    ['e7', 3, 8, 12, 180],
    ['e39', 3, 8, 12, 120],
    ['e37', 2, 8, 12, 120],
    ['e9', 3, 10, 15, 90],
    ['e11', 3, 12, 20, 90],
    ['e42', 3, 8, 15, 90],
  ],
  Push: [
    ['e13', 3, 6, 10, 180],
    ['e21', 3, 8, 12, 120],
    ['e17', 2, 8, 12, 120],
    ['e23', 2, 10, 15, 90],
    ['e4', 3, 12, 20, 90],
    ['e19', 3, 10, 15, 90],
  ],
  Pull: [
    ['e0', 3, 6, 10, 120],
    ['e27', 3, 8, 12, 120],
    ['e14', 2, 8, 12, 120],
    ['e31', 3, 12, 15, 90],
    ['e33', 3, 8, 12, 90],
    ['e18', 2, 10, 15, 90],
  ],
  Legs: [
    ['e16', 3, 6, 10, 180],
    ['e15', 3, 8, 12, 180],
    ['e7', 2, 10, 15, 120],
    ['e8', 2, 10, 15, 90],
    ['e9', 2, 10, 15, 90],
    ['e11', 3, 12, 20, 90],
    ['e41', 2, 10, 15, 90],
  ],
};

const starterPlans = [
  {
    name: 'Full Body', days: '2–3', minutes: '40–55',
    goals: [2, 3], routines: ['Full Body A', 'Full Body B'],
    schedule: 'Alternate A and B. Try Monday and Thursday, or Monday, Wednesday and Friday. Continue the rotation next week.',
  },
  {
    name: 'Upper / Lower', days: '4', minutes: '50–65',
    goals: [4], routines: ['Upper A', 'Lower A', 'Upper B', 'Lower B'],
    schedule: 'Mon · Upper A / Tue · Lower A\nThu · Upper B / Fri · Lower B',
  },
  {
    name: 'Push / Pull / Legs', days: '3 or 6', minutes: '45–60',
    goals: [3, 6], routines: ['Push', 'Pull', 'Legs'],
    schedule: 'Mon · Push / Wed · Pull / Fri · Legs\nFor six days, repeat Push, Pull and Legs twice, Monday through Saturday.',
  },
  {
    name: 'Upper / Lower + PPL', days: '5', minutes: '45–65',
    goals: [5], routines: ['Upper A', 'Lower B', 'Push', 'Pull', 'Legs'],
    schedule: 'Mon · Upper A / Tue · Lower B\nThu · Push / Fri · Pull / Sat · Legs',
  },
];

function starterButton() {
  return '<button class="full starter-link" aria-haspopup="dialog" onclick="exploreStarters()">Explore starter routines</button>';
}

function starterDraft(name) {
  const ids = [], missing = [], plans = {};
  for (const [id, sets, min, max, rest] of starterRoutines[name]) {
    const original = seed.find((e) => e.id === id);
    // Library upgrades can keep an earlier matching exercise under a different ID.
    const available = (e) => e && !e.deleted && !ids.includes(e.id) &&
      (e.kind || 'weight') === original.kind;
    const builtin = ex(id);
    const exercise = available(builtin) ? builtin : db.exercises.find((e) =>
      available(e) && exerciseKey(e.name) === exerciseKey(original.name)
    );
    if (!exercise) {
      missing.push(original.name);
      continue;
    }
    ids.push(exercise.id);
    plans[exercise.id] = { sets, min, max, rest, customRest: true, increment: exercise.increment };
  }
  const exists = db.routines.some((r) =>
    r.starter === name || r.name.trim().toLowerCase() === name.toLowerCase()
  );
  return { starter: name, routine: { name, ids, plans }, missing, exists, selected: !exists && !!ids.length };
}

function exploreStarters() {
  const goal = db.weekTarget || 3;
  const matchesGoal = (plan) => plan.goals.includes(goal);
  const plans = [...starterPlans].sort((a, b) => Number(matchesGoal(b)) - Number(matchesGoal(a)));
  const drafts = new Map();
  function browse() {
    openEditor('Starter routines', `
      <p class="starter-info">Weekly goal · ${goal} ${goal === 1 ? 'workout' : 'workouts'}. Preview and customize any plan before adding it.</p>
      <div class="starter-grid">${joinHTML(plans, (plan, i) => `
        <button class="starter-card" value="${i}" aria-label="View ${plan.name}" aria-describedby="starter-info-${i}">
          <div id="starter-info-${i}">
            ${matchesGoal(plan) ? '<small class="starter-badge">Matches your weekly goal</small>' : ''}
            <strong>${plan.name}</strong>
            <span>${plan.days} days/week · ${plan.routines.length} routines · ~${plan.minutes} min</span>
          </div>
        </button>`)}</div>`);
    for (const button of dialog.querySelectorAll('.starter-card')) {
      button.onclick = () => {
        const plan = plans[button.value];
        if (!drafts.has(plan)) drafts.set(plan, plan.routines.map(starterDraft));
        previewStarter(plan, drafts.get(plan), browse);
      };
    }
  }
  browse();
}

function starterRow(draft) {
  const { routine, missing, selected, exists } = draft;
  const items = routineExercises(routine).map((e) => prescribed(e, routine.plans?.[e.id]));
  return `<div class="starter-row">
    <label class="check"><input type="checkbox" aria-label="Include ${esc(routine.name)}"
      ${selected ? 'checked' : ''} ${items.length ? '' : 'disabled'}></label>
    <details>
      <summary><span><strong>${esc(routine.name)}</strong>
        <small>${items.length} ${items.length === 1 ? 'exercise' : 'exercises'} · ${setCount(sumBy(items, (e) => e.sets))}</small>
        ${exists ? '<small class="accent">Already saved · select to add a copy</small>' : ''}
      </span></summary>
      <div class="starter-exercises">
        ${joinHTML(items, (e, j) => `<div class="between">
          <span><strong>${esc(e.name)}</strong>
          <small>${e.sets} × ${e.min === e.max ? e.min : e.min + '–' + e.max} ${e.kind === 'timed' ? 's' : 'reps'} · ${restLabel(restSeconds(e))} rest</small></span>
          <button class="plain compact starter-swap" value="${j}" aria-label="Swap ${esc(e.name)}" aria-haspopup="dialog">Swap</button>
        </div>`)}
        <button class="full">Customize ${esc(routine.name)}</button>
      </div>
    </details>
    ${missing.length ? `<small class="notice">Left out of this draft because unavailable in your library: ${esc(missing.join(', '))}. Expand to customize.</small>` : ''}
  </div>`;
}

function previewStarter(plan, drafts, browse, focusIndex = -1) {
  openEditor(plan.name, `
    <div class="starter-schedule"><strong>Suggested schedule</strong><p>${plan.schedule}</p></div>
    <p class="starter-info">Tap a routine to preview or edit it. Check the ones you want to add.</p>
    ${joinHTML(drafts, starterRow)}
    <div class="dialog-actions"><button class="full primary"></button></div>`);
  const heading = dialog.querySelector('#editor-title');
  heading.insertAdjacentHTML('beforebegin', '<button class="plain routine-back" aria-label="Back to plans">‹</button>');
  heading.previousElementSibling.onclick = browse;
  const add = dialog.querySelector('.dialog-actions button');
  function refresh() {
    const n = drafts.filter((d) => d.selected).length;
    add.disabled = !n;
    add.textContent = n ? 'Add ' + n + (n === 1 ? ' routine' : ' routines') : 'Select routines to add';
  }
  refresh();
  dialog.querySelectorAll('.starter-row').forEach((row, i) => {
    const draft = drafts[i];
    row.querySelector('input').onchange = (event) => {
      draft.selected = event.target.checked;
      refresh();
    };
    const refreshDraft = () => previewStarter(plan, drafts, browse, i);
    for (const swap of row.querySelectorAll('.starter-swap')) {
      swap.onclick = () => swapStarterExercise(draft.routine, swap, refreshDraft);
    }
    const edit = row.querySelector('.starter-exercises > button');
    edit.onclick = () => {
      const cancel = rememberEditor(edit);
      routineEditor(-1, draft.routine, '', (routine) => {
        if (!draft.routine.ids.length && !draft.exists) draft.selected = true;
        draft.routine = routine;
        draft.missing = [];
        refreshDraft();
      });
      dialog.querySelector('[aria-label="Close"]').onclick = dialog.oncancel = cancel;
    };
    if (i === focusIndex) {
      row.querySelector('details').open = true;
      row.querySelector('summary').focus();
      row.scrollIntoView({ block: 'start' });
    }
  });
  add.onclick = () => {
    const names = new Set(db.routines.map((r) => r.name.trim().toLowerCase()));
    const additions = [];
    for (const { selected, starter, routine } of drafts) {
      if (!selected) continue;
      let name = routine.name;
      for (let n = 2; names.has(name.toLowerCase()); n++) {
        const suffix = ' (' + n + ')';
        name = routine.name.slice(0, 80 - suffix.length) + suffix;
      }
      names.add(name.toLowerCase());
      additions.push({ ...routine, name, starter, id: uid() });
    }
    db.routines.push(...additions);
    save();
    if (additions.length > 1 && !db.rotation) {
      render();
      offerStarterRotation(additions);
      return;
    }
    dialog.close();
    render();
    notify(additions.length + (additions.length === 1 ? ' routine added' : ' routines added') + ' to Workout');
  };
}

function offerStarterRotation(routines) {
  openEditor('Suggest your next workout?', `
    <p class="starter-info">Turn on routine rotation to see which of your ${routines.length} new routines to do next. Finish one and LockedIn suggests the next one in this order.</p>
    <div class="starter-schedule rotation-preview">
      <ol>${joinHTML(routines, (r, i) => `
        <li><span aria-hidden="true">${i ? '↓' : '●'}</span><b>${esc(r.name)}</b>${i ? '' : '<small>First</small>'}</li>`)}</ol>
      <div><span aria-hidden="true">↻</span>Repeat from the top</div>
    </div>
    <p class="starter-info">Rest days won’t change your place. You can always skip ahead or pick another routine.</p>
    <div class="dialog-actions">
      <button class="full primary">Enable rotation</button>
      <button class="full plain" onclick="dialog.close()">Maybe later</button>
    </div>`);
  dialog.querySelector('.primary').onclick = () => {
    db.rotation = routines.map((r) => r.id);
    dialog.close();
    save();
    render();
  };
}

function swapStarterExercise(routine, button, refresh) {
  const index = +button.value;
  const original = ex(routine.ids[index]);
  const options = db.exercises.filter((e) => !e.deleted && !routine.ids.includes(e.id));
  const cancel = rememberEditor(button);
  openEditor('Swap ' + original.name, `
    <div class="starter-choices">
      ${libraryFilters(options, 'exercises', '', 'muscle:' + original.muscle)}
      <div class="choices">${exerciseChoices(options, (e, i) =>
        `<button class="list-item" value="${i}">${esc(e.name)}</button>`)}
        <p hidden class="muted" role="status">No matching exercises.</p>
      </div>
    </div>`);
  dialog.querySelector('[aria-label="Close"]').onclick = dialog.oncancel = cancel;
  setupLibraryFilters(dialog, options);
  dialog.querySelector('.choices').onclick = (event) => {
    const target = event.target.closest('button');
    if (!target) return;
    const replacement = options[target.value];
    const plan = routine.plans[original.id];
    // Never carry rep targets over to seconds or vice versa.
    if (plan && (original.kind === 'timed') === (replacement.kind === 'timed')) {
      routine.plans[replacement.id] = { ...plan, increment: replacement.increment };
    }
    delete routine.plans[original.id];
    if (routine.groups?.[original.id]) {
      routine.groups[replacement.id] = routine.groups[original.id];
      delete routine.groups[original.id];
    }
    routine.ids[index] = replacement.id;
    refresh();
  };
}
