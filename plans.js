'use strict';
function prescribed(e, plan) {
  if (!plan) return e;
  const { sets, min, max, rest, increment, customRest, types } = plan;
  return { ...e, sets, min, max, rest, increment, customRest, types };
}
const currentExercise = (item) => prescribed(ex(item.id), item.plan);
function routinePreview(i) {
  const r = db.routines[i];
  openEditor(
    r.name,
    joinHTML(r.ids, (id) => {
      const e = prescribed(ex(id), r.plans?.[id]);
      return (
        '<div class="list-item"><strong>' +
        esc(e.name) +
        '</strong><small>' +
        e.sets +
        ' × ' +
        e.min +
        (e.max !== e.min ? '–' + e.max : '') +
        (e.kind === 'timed' ? ' s' : ' reps') +
        ' · ' +
        restLabel(restSeconds(e)) +
        (r.groups?.[id] ? ' · Superset' : '') +
        '</small></div>'
      );
    }) +
      '<button class="primary full" onclick="dialog.close();start(\'' +
      r.id +
      '\')">Start workout</button><button class="full spaced" onclick="routineEditor(' +
      i +
      ')">Edit routine</button>'
  );
}
// Routine edits stay with their rows until the user saves the whole routine.
const routineDrafts = new WeakMap();
function appendRoutineExercise(list, exercise, plan) {
  const { name, id } = exercise;
  const row = document.createElement('div');
  row.className = 'routine-order';
  row.innerHTML = `<input type="hidden" name="exercise" value="${esc(id)}">
    <button type="button" class="plain routine-grip" aria-label="Reorder ${esc(name)}" aria-keyshortcuts="ArrowUp ArrowDown" aria-haspopup="dialog" aria-expanded="false" aria-controls="choice-picker">
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 5h14M3 10h14M3 15h14"/></svg>
    </button>
    <span class="routine-name">${esc(name)}</span>
    <button type="button" class="routine-more" aria-label="Options for ${esc(name)}"
      aria-describedby="plan-summary-${esc(id)}" aria-haspopup="dialog" aria-controls="choice-picker"
      aria-expanded="false" data-align="end" onclick="routineMenu(this)">⋯</button>
    <small class="plan-summary" id="plan-summary-${esc(id)}"></small>`;
  routineDrafts.set(row, { exercise, plan });
  list.append(row);
}

function setupRoutineDrag(list) {
  const footer = list.parentElement.querySelector('.dialog-actions');
  let drag = null;
  let moved = false;
  let frame;
  function move(grip, direction) {
    const row = grip.parentElement;
    if (direction < 0) row.previousElementSibling?.before(row);
    else row.nextElementSibling?.after(row);
    updateSupersetOptions();
    grip.focus({ preventScroll: true });
    grip.scrollIntoView({ block: 'nearest' });
  }
  list.onkeydown = (event) => {
    if (!event.target.matches('.routine-grip')) return;
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    move(event.target, event.key === 'ArrowUp' ? -1 : 1);
  };
  // Tapping the grip also lets people reorder without dragging.
  function showMoves(event) {
    const grip = event.target.closest('.routine-grip');
    if (!grip) return;
    // Handle a tap directly. Browsers can suppress the click after a cancelled gesture.
    if (event.type === 'touchend') {
      event.preventDefault();
      if (event.touches.length || moved) return;
    } else if (moved && event.detail) return;
    const row = grip.parentElement;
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
    const grip = event.target.closest('.routine-grip');
    if (!grip || !event.isPrimary || event.button !== 0 || drag) return;
    const row = grip.parentElement;
    const y = event.clientY;
    moved = false;
    drag = {
      row,
      id: event.pointerId,
      start: y,
      y,
      offset: y - row.getBoundingClientRect().top,
      next: row.nextElementSibling,
    };
    grip.setPointerCapture(event.pointerId);
  };
  function position() {
    if (!list.isConnected || !dialog.open) return;
    const { row, offset, y } = drag;
    const top = dialog.getBoundingClientRect().top + 44;
    const bottom = footer.getBoundingClientRect().top - 44;
    const speed = y < top ? y - top : y > bottom ? y - bottom : 0;
    const before = dialog.scrollTop;
    if (speed) dialog.scrollTop += Math.sign(speed) * Math.min(12, Math.ceil(Math.abs(speed) / 4));
    if (dialog.scrollTop !== before) frame = requestAnimationFrame(position);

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
    moved = true;
    drag.row.classList.add('dragging');
    drag.y = event.clientY;
    cancelAnimationFrame(frame);
    position();
  };
  function finish(cancel) {
    cancelAnimationFrame(frame);
    const { row, next } = drag;
    drag = null;
    row.classList.remove('dragging');
    row.style.transform = '';
    if (!moved) return;
    if (cancel) list.insertBefore(row, next);
    else updateSupersetOptions();
  }
  list.onpointerup =
    list.onpointercancel =
    list.onlostpointercapture =
      (event) => {
        if (event.pointerId === drag?.id) finish(event.type !== 'pointerup');
      };
}

function updateSupersetOptions(groups) {
  let partner = null;
  for (const row of dialog.querySelectorAll('.routine-order')) {
    const draft = routineDrafts.get(row);
    // Reordering must never silently pair an exercise with a different partner.
    if (draft.partner !== partner) draft.paired = false;
    if (partner && groups) {
      draft.paired = !!groups[partner.id] && groups[partner.id] === groups[draft.exercise.id];
    }
    draft.partner = partner;
    updatePlanSummary(row);
    partner = draft.exercise;
  }
}
function updatePlanSummary(row) {
  const { exercise, plan, partner, paired } = routineDrafts.get(row);
  const lines = [];
  if (plan) {
    const range = plan.min === plan.max ? plan.min : plan.min + '–' + plan.max;
    const unit = exercise.kind === 'timed' ? 's' : 'reps';
    lines.push(`${plan.sets} × ${range} ${unit} · ${restSeconds(prescribed(exercise, plan))}s rest`);
  }
  if (paired) lines.push('Superset with ' + partner.name);
  row.querySelector('.plan-summary').textContent = lines.join('\n');
}
function routineMenu(button) {
  const row = button.closest('.routine-order');
  const draft = routineDrafts.get(row);
  const actions = [{ label: 'Customize exercise', run: () => editRoutinePlan(row) }];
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
    <div class="row">${input('rest', 'Rest (s)', restSeconds(p), 1, 86400)}${timed ? '' : input('increment', 'Step (kg)', p.increment, 0.000001, 9999, 'any')}</div>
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
  sets.oninput = draw;
  draw();
  function close() {
    fields.remove();
    row.querySelector('.routine-more').focus({ preventScroll: true });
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
    showNotice('Check ' + exercise.name, 'Set a valid range and check the rest and increment.');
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
