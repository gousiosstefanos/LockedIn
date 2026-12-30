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

function setupExerciseDrag(list, onWorkoutMove) {
  const scroller = onWorkoutMove ? document.scrollingElement : dialog;
  const footer = onWorkoutMove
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
    else updateSupersetOptions();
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
    if (!list.isConnected || (!onWorkoutMove && !dialog.open)) return;
    const { row, offset, y } = drag;
    const top = onWorkoutMove ? 60 : dialog.getBoundingClientRect().top + 44;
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
    <div class="row"><button type="button" class="plain">Cancel</button><button type="button" class="primary">Done</button></div>`;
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
  fields.querySelector('.plain').onclick = close;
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
  if (r.groups) delete r.groups[id];
}
