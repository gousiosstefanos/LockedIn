'use strict';

let expanded = null,
  notesOpen = new Set(),
  summaryId = null;
const complete = (x) => x.sets.length > 0 && x.sets.every(valid);
const unfinished = (item) => item.sets.some((s) => !valid(s));
const hasRemainingSets = (w) => w.items.some(unfinished);

function resetWorkoutView() {
  expanded = null;
  undoFrame = null;
  notesOpen.clear();
}
function newItem(id, w) {
  const r = db.routines.find((r) => r.id === w.routineId);
  const plan = r?.plans?.[id],
    group = r?.groups?.[id];
  const e = prescribed(ex(id), plan),
    p = previousPlan(id, w),
    old = rows(p, id);
  let n = 0;
  const sets = Array.from({ length: e.sets }, (_, i) => {
    const type = plan?.types?.[i] || 'normal',
      warmup = type === 'warmup',
      last = warmup ? null : old[n++];
    const set =
      e.kind === 'timed'
        ? { kg: 0, reps: '', seconds: last?.seconds ?? e.min, done: false }
        : {
            kg: last?.kg ?? (e.kind === 'bodyweight' ? '0' : ''),
            reps: last?.reps ?? String(e.min),
            done: false,
          };
    if (warmup) set.warmup = true;
    if (type === 'failure' || type === 'drop') set.tag = type;
    if (type === 'failure') set.rir = 0;
    return set;
  });
  return {
    id,
    note: '',
    sets,
    ...(plan ? { plan: structuredClone(plan) } : {}),
    ...(group ? { group } : {}),
  };
}
function start(id, past = false) {
  if (db.active) return;
  const r = db.routines.find((r) => r.id === id);
  const w = {
    id: uid(),
    name: r?.name || 'Custom workout',
    routineId: r?.id || 'custom',
    date: day(),
    started: Date.now(),
    duration: 0,
    items: [],
  };
  if (!past && db.deloadWeek === weekStart(w.date)) w.deload = true;
  if (r) w.items = routineExercises(r).map((e) => newItem(e.id, w));
  if (past) w.past = true;
  db.active = w;
  resetWorkoutView();
  save();
  changeTab('Workout');
}

function historyFields(w) {
  return `<div class="history-fields">
    <label>Workout name<input value="${esc(w.name)}" onchange="rememberAction('workout name');showUndo();db.active.name=this.value;app.querySelector('h1').textContent=this.value;save()"></label>
    <label class="date-picker">Workout date<input type="date" max="${day()}" value="${w.date}" onchange="updateSessionDate(this)"></label>
    <label class="check"><input type="checkbox" ${w.deload ? 'checked' : ''} onchange="rememberAction('deload');db.active.deload=this.checked;save();render()">Deload workout</label>
    <label>Duration (minutes) <small>Optional</small><input type="number" min="0" value="${Math.round(w.duration / 60)}" onchange="updateSessionDuration(this)"></label>
  </div>`;
}

function updateSessionDuration(input) {
  const seconds = +input.value * 60;
  if (input.validity.badInput || !Number.isFinite(seconds) || seconds < 0) {
    input.value = Math.round(db.active.duration / 60);
    return showNotice('Check duration', 'Enter a valid duration in minutes or leave it blank.');
  }
  rememberAction('duration');
  showUndo();
  db.active.duration = seconds;
  save();
}

function nextExercise(items, i) {
  const item = items[i];
  const partner = nextInGroup(item) || firstInGroup(item);
  if (partner && partner !== item) return partner;
  return [...items.slice(i + 1), ...items.slice(0, i)].find(unfinished);
}

function resumeExercise(w) {
  const first = w.items.find(unfinished) || w.items[0];
  if (w.editing || w.past) return first;
  const running = w.items.find((item) => item.sets.some((s) => s.clock));
  if (running) return running;
  const next = w.items.find((item) => item.id === w.supersetNext && item.group && unfinished(item));
  if (next || !first?.group) return next || first;
  // Sessions saved before the next partner was recorded can resume by round.
  // Break ties in workout order and skip partners with no sets left.
  const partners = w.items.filter((item) => item.group === first.group && unfinished(item));
  const completed = (item) => item.sets.filter(valid).length;
  return partners.reduce((best, item) => completed(item) < completed(best) ? item : best, first);
}

function workout() {
  const w = db.active;
  if (summaryId && db.workouts.some((x) => x.id === summaryId)) return summary();
  if (!w) {
    app.innerHTML = homeScreen();
    return;
  }
  if (expanded === null) expanded = resumeExercise(w)?.id || '';
  const current = w.items.findIndex((item) => item.id === expanded);
  const next = !editing && !w.past && current >= 0 ? nextExercise(w.items, current) : null;
  app.innerHTML = `<div class="between workout-heading">
      <h1>${esc(w.name)}</h1>
      <button class="plain undo-action" disabled aria-label="Undo last action" onclick="undoAction()">
        <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 5-6 6 6 6M3 11h11a6 6 0 0 1 6 6v2"/></svg>
      </button>
      ${editing || w.past ? '' : `<button class="plain session-details" aria-haspopup="dialog" onclick="editSessionDetails()">${editIcon}Details</button>`}
    </div>
    <div class="between"><span id="session-totals" class="muted"></span><small id="exercise-count"></small></div>
    <progress id="workout-progress" aria-label="Working sets completed" value="0"></progress>
    ${editing || w.past ? historyFields(w) : w.deload ? '<small class="deload">Deload workout · LockedIn Coach targets paused</small>' : ''}
    <div class="workout-list">${joinHTML(
      w.items,
      (item, i) => `<div class="workout-row">${item === next ? '<h2 class="up-next">Up next</h2>' : ''}${exerciseCard(item, i)}</div>`
    )}</div>
    <button class="full" onclick="pickExercise()">+ Add exercise</button>
    <p><button class="primary full" id="finish" onclick="finish()">${editing ? 'Save edited workout' : 'Finish workout'}</button></p>
    <button class="danger full ${editing ? 'plain' : 'discard-workout'}" onclick="cancelWorkout()">Discard ${editing ? 'changes' : 'workout'}</button>`;
  if (w.items.length > 1) setupExerciseDrag(app.querySelector('.workout-list'), moveItem);
  showUndo();
  updateTotals();
}
function updateTotals() {
  const el = document.querySelector('#session-totals');
  if (!el) return;
  const items = db.active.items;
  const completed = count(db.active);
  const total = items.reduce((sum, item) => sum + item.sets.filter((s) => !s.warmup).length, 0);
  const progress = document.querySelector('#workout-progress');
  progress.hidden = total === 0;
  progress.max = total || 1;
  progress.value = completed;
  progress.setAttribute('aria-valuetext', `${completed} of ${total} working sets completed`);
  document.querySelector('#exercise-count').textContent =
    `${items.filter(complete).length}/${items.length} ${items.length === 1 ? 'exercise' : 'exercises'}`;
  el.textContent = `${setCount(completed, true)} · ${volumeLabel(volumeTotals([db.active]))}`;
}
function exerciseSetCountLabel(item, open) {
  const total = item.sets.length;
  return `${item.sets.filter(valid).length} / ${open ? setCount(total) : total} ${open ? '⌃' : '⌄'}`;
}
function firstBodyweightTip(e, w) {
  if (e.kind !== 'bodyweight' || !db.setupComplete || db.body.length || editing || w.past) return '';
  if (db.workouts.some((log) => log.items.some((item) => ex(item.id)?.kind === 'bodyweight'))) return '';
  if (w.items.find((item) => ex(item.id)?.kind === 'bodyweight')?.id !== e.id) return '';
  return `<button class="plain accent weight-tip" aria-haspopup="dialog" onclick="logWorkoutWeight()">
    + Log bodyweight for volume estimates</button>`;
}
function logWorkoutWeight() {
  openEditor(
    'Log bodyweight',
    `<form onsubmit="saveBody(event)">
      <input type="hidden" name="date" value="${db.active.date}">
      <label>Bodyweight (kg)<input name="weight" inputmode="decimal" required autofocus></label>
      <p class="muted">This adds a measurement to Statistics → Body for the workout date.</p>
      <button class="primary full">Save bodyweight</button>
    </form>`
  );
}
function liveCoach(item, history, open) {
  if (editing || db.active.past || db.active.deload) return '';
  const target = coachAdvice(item, history, item.sets.map(setType));
  if (!target) return '';
  const regular = item.sets.filter(regularSet);
  const required = target.loads?.length ?? target.index + 1;
  if (regular.length < required) return '';
  const reached = coachReached(target, item.sets);
  if (!open) return reached ? '<small class="accent coach-success">✓ Coach target reached</small>' : '';
  const message = reached ? '<strong>✓ Coach target reached</strong>'
    : `<strong>${esc(target.title)}</strong><small>${esc(target.detail)}</small>`;
  return `<p class="accent coach-tip" role="status" aria-label="LockedIn Coach">${coachLogo}<span>${message}</span></p>`;
}
function exerciseCard(item, i) {
  const w = db.active,
    e = currentExercise(item),
    open = expanded === item.id;
  const heading = `<div class="exercise-heading">
    ${w.items.length > 1 ? reorderGrip(e.name) : ''}
    <button class="card-title" aria-expanded="${open}" onclick="expandItem(${i})">
    <strong>${complete(item) ? '<span class="accent">✓ </span>' : ''}${esc(e.name)}${item.group ? ' <small class="accent">Superset</small>' : ''}</strong>
    <span>${exerciseSetCountLabel(item, open)}</span></button></div>`;
  const history = open || (coachEnabled() && item.sets.some(working)) ? planHistory(item.id, w) : [];
  const hint = coachEnabled() ? liveCoach(item, history, open) : '';
  if (!open) return `<section class="exercise">${heading}${hint}</section>`;
  const p = history.at(-1),
    old = rows(p, item.id);
  const previousNote = p?.items.find((x) => x.id === item.id)?.note;
  let work = 0;
  return `<section class="exercise current">${heading}<div class="exercise-body">
    <p class="muted">${esc(e.muscle)} · ${e.min === e.max ? e.min : e.min + '–' + e.max}${e.kind === 'timed' ? ' s' : ' reps'}${restTimerEnabled() ? ' · ' + restLabel(restSeconds(e)) + ' rest' : ''}${e.kind === 'bodyweight' ? ' · Extra weight (kg)' : ''}</p>
    ${firstBodyweightTip(e, w)}
    ${e.machine ? '<p>' + esc(e.machine) + '</p>' : ''}
    ${hint}
    ${e.goal ? `<small class="workout-goal">Goal · ${goalLabel(e.goal)}</small>` : ''}
    <div class="sets captions ${e.kind === 'timed' ? 'timed' : ''}"><span>Set</span><span class="previous-set">Previous</span>${e.kind === 'timed' ? '<span>Seconds</span>' : '<span>kg</span><span>Reps</span>'}<span>Done</span></div>
    ${joinHTML(item.sets, (s, j) => {
      const label = setTypes[setType(s)].code || work + 1;
      return setRow(s, i, j, label, s.warmup ? null : old[work++], e);
    })}
    <button class="full" onclick="addSet(${i})">+ Set</button>
    <div class="row tools"><button aria-label="Exercise history" onclick="recentLifts('${item.id}')">History</button><button onclick="toggleNotes(${i})">Notes${item.note || previousNote ? ' •' : ''}</button>
      <button onclick="pickSwap(${i})">Swap</button><button onclick="exerciseTools(${i})">More ⋯</button></div>
    ${
      notesOpen.has(item.id)
        ? `${previousNote ? `<p class="muted">Last time · ${esc(previousNote)}</p>` : ''}
      <label>Exercise notes<textarea rows="2" placeholder="Add a note…" oninput="editNote(${i},this)">${esc(item.note)}</textarea></label>`
        : ''
    }
    </div></section>`;
}
function setRow(s, i, j, label, old, e) {
  const args = `${i},${j}`;
  // Commit corrections as a whole so clearing or backspacing never overwrites a completed set.
  const edit = (key) =>
    `${s.done ? 'onchange' : 'oninput'}="editSetInput(${args},'${key}',this)"`;
  const completion = `<button class="set-completion${s.done ? ' done' : ''}" aria-label="Complete set ${j + 1}" onclick="toggleSet(${args})" aria-pressed="${s.done}">
    <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round">
      <path d="m4.5 12.5 5 5 10-11" pathLength="1"/>
    </svg>
  </button>`;
  if (e.kind === 'timed')
    return `<div class="sets timed ${setType(s)}">
 <button class="set-options" aria-label="Set ${j + 1} options" onclick="setOptions(${args})">${label}<small>⋯</small></button>
 <small>${old ? esc(old.seconds) + ' s' : '—'}</small>
 <input type="number" step="1" min="1" inputmode="numeric" aria-label="Set ${j + 1} seconds" value="${esc(s.seconds)}" ${edit('seconds')}>
 ${completion}
 ${!s.done && !editing && !db.active.past ? `<button class="stopwatch" data-start="${s.clock || 0}" onclick="timeSet(${args})">${s.clock ? 'Stop' : 'Start stopwatch'}</button>` : ''}</div>`;
  return `<div class="sets ${setType(s)}">
    <button class="set-options" aria-label="Set ${j + 1} options" aria-description="${setTypes[setType(s)].name}" onclick="setOptions(${args})">${label}
      <small>⋯</small></button>
    <small>${old ? `${esc(old.kg)} × ${esc(old.reps)}` : '—'}${old?.tag === 'failure' ? ' <strong class="failure" aria-label="Failure" title="Failure">F</strong>' : ''}</small>
    <div class="stepper">
      <button aria-label="Decrease weight by ${e.increment} kg" onclick="stepWeight(${args},-1)">−</button>
      <input aria-label="Set ${j + 1} weight" name="kg" type="text" inputmode="decimal" value="${esc(s.kg)}" ${edit('kg')}>
      <button aria-label="Increase weight by ${e.increment} kg" onclick="stepWeight(${args},1)">+</button>
    </div>
    <div class="stepper rep-stepper">
      <button aria-label="Decrease reps for set ${j + 1}" onclick="stepReps(this,-1)">−</button>
      <input aria-label="Set ${j + 1} reps" type="number" min="1" step="1" inputmode="numeric" value="${esc(s.reps)}" ${edit('reps')}>
      <button aria-label="Increase reps for set ${j + 1}" onclick="stepReps(this,1)">+</button>
    </div>
    ${completion}
  </div>`;
}

function expandItem(i) {
  const id = db.active.items[i].id;
  expanded = expanded === id ? '' : id;
  renderCardChange(() =>
    app.querySelector('.current')?.scrollIntoView({ block: 'nearest', behavior: cardScrollBehavior() })
  );
}
const cardScrollBehavior = () =>
  matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
function showSetCompletion(body, index) {
  const button = body.querySelectorAll('.set-completion')[index];
  // The closing card still has the button from before the tap.
  button.setAttribute('aria-pressed', 'true');
  button.classList.add('done', 'completing');
}
function renderCardChange(after, completedSet) {
  const cards = [...app.querySelectorAll('.exercise')];
  const previous = cards.findIndex((card) => card.classList.contains('current'));
  const outgoing = cards[previous]?.querySelector('.exercise-body');
  const height = outgoing?.getBoundingClientRect().height;
  render();
  const incoming = app.querySelector('.current .exercise-body');
  if (cardScrollBehavior() === 'instant') return after();
  const timing = { duration: 200, easing: 'ease-out' };
  const closed = { height: '0px', opacity: 0 };
  // Keep the previous rows visible but non-interactive until the card closes.
  if (outgoing) {
    outgoing.inert = true;
    outgoing.querySelector('.completing')?.classList.remove('completing');
    app.querySelectorAll('.exercise')[previous].append(outgoing);
    if (completedSet != null) {
      showSetCompletion(outgoing, completedSet);
      // Let the check draw before collapsing. The rest timer is already running.
      timing.delay = 220;
      timing.fill = 'backwards';
    }
    const collapse = outgoing.animate([{ height: height + 'px', opacity: 1 }, closed], timing);
    collapse.onfinish = () => {
      const current = outgoing.isConnected;
      outgoing.remove();
      if (current && !incoming) after();
    };
  }
  if (incoming) {
    const expand = incoming.animate(
      [closed, { height: incoming.offsetHeight + 'px', opacity: 1 }],
      timing
    );
    expand.onfinish = () => {
      if (incoming.isConnected) after();
    };
  }
}
function toggleNotes(i) {
  const id = db.active.items[i].id;
  if (notesOpen.has(id)) notesOpen.delete(id);
  else notesOpen.add(id);
  render();
  app.querySelector('textarea')?.focus();
}
function editNote(i, input) {
  const item = db.active.items[i];
  if (input.value === item.note) return;
  if (undoFrame?.noteField !== input) {
    rememberAction('note');
    undoFrame.noteField = input;
    input.onblur = () => {
      if (undoFrame?.noteField === input) delete undoFrame.noteField;
    };
  }
  item.note = input.value;
  save();
  showUndo();
}
function editSetInput(i, j, key, input) {
  if (editSet(i, j, key, input.value)) return;
  input.value = db.active.items[i].sets[j][key];
  notify('Invalid entry. Kept the original value.');
}
function editSet(i, j, k, v) {
  const s = db.active.items[i].sets[j];
  const value = k === 'kg' ? normalizeWeight(v) : v;
  if (String(s[k]) === value) return true;
  if (s.done && !valid({ ...s, [k]: value })) return false;
  if (undoFrame?.field !== s || undoFrame?.key !== k) {
    rememberAction('set edit');
    undoFrame.field = s;
    undoFrame.key = k;
  }
  s[k] = value;
  if (s.done) {
    const item = db.active.items[i];
    const tip = app.querySelector('.current .coach-tip');
    if (tip) tip.outerHTML = liveCoach(item, planHistory(item.id, db.active), true);
  }
  save();
  updateTimer();
  showUndo();
  updateTotals();
  return true;
}
function stepWeight(i, j, d) {
  const item = db.active.items[i],
    s = item.sets[j];
  const value = Math.max(0, (+s.kg || 0) + d * currentExercise(item).increment);
  editSet(i, j, 'kg', String(+value.toFixed(6)));
  render();
}
function stepReps(button, direction) {
  const input = button.parentElement.querySelector('input');
  const previous = input.value;
  if (!previous || input.valueAsNumber < 1) input.value = '1';
  else input.stepUp(direction);
  if (input.value !== previous) {
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }
}
function toggleSet(i, j) {
  const w = db.active,
    item = w.items[i],
    s = item.sets[j];
  const next = { ...s, done: !s.done };
  if (s.clock) next.seconds = elapsedSet(s.clock);
  if (next.done && !valid(next)) {
    return showNotice(
      'Check this set',
      s.seconds != null
        ? 'Enter a positive whole number of seconds.'
        : 'Enter a weight of zero or more and a positive whole number of reps.'
    );
  }
  rememberAction('set completion');
  Object.assign(s, next);
  delete s.clock;
  // Fill only blank working weights, within the same undo step as completion.
  if (s.done && regularSet(s) && ex(item.id).kind === 'weight') {
    for (const later of item.sets.slice(j + 1)) {
      if (!later.done && regularSet(later) && later.kg === '') later.kg = s.kg;
    }
  }
  if (!s.done && s.sid && db.timer?.sid === s.sid) db.timer = null;
  const partner = s.done && nextInGroup(item);
  if (s.done && (partner || !hasRemainingSets(w))) db.timer = null;
  else if (s.done && !editing && !w.past && restTimerEnabled()) {
    if (alertsEnabled()) prepareSound();
    const started = Date.now();
    s.sid ??= uid();
    db.timer = { sid: s.sid, started, end: started + restSeconds(currentExercise(item)) * 1000 };
  }
  const completedSet = s.done && cardScrollBehavior() !== 'instant' ? j : null;
  const done = complete(item);
  const alternate = s.done && (partner || firstInGroup(item));
  if (alternate) expanded = alternate.id;
  if (done) expanded = nextExercise(w.items, i)?.id || '';
  if (alternate && !editing && !w.past) w.supersetNext = alternate.id;
  else delete w.supersetNext;
  save();
  if (done && !editing && w.date === day()) playCompletionSound();
  if (done || (alternate && alternate !== item)) return renderAdvance(completedSet);
  render();
  if (s.done && !editing) revealNextSet();
  if (completedSet != null) showSetCompletion(app.querySelector('.current'), completedSet);
}
function renderAdvance(completedSet) {
  renderCardChange(() => {
    if (expanded && !editing) return revealNextSet();
    app
      .querySelector(expanded ? '.current' : '#finish')
      ?.scrollIntoView({ block: 'nearest', behavior: cardScrollBehavior() });
  }, completedSet);
}
function revealNextSet() {
  const row = app.querySelector('.current .sets > button[aria-pressed="false"]')?.parentElement;
  if (!row) return;
  // Measure the timer directly because it may have appeared during this render.
  const controls = document.querySelector('#timer:not([hidden]), #nav');
  const limit = controls.getBoundingClientRect().top;
  const { top, bottom } = row.getBoundingClientRect();
  if (top >= 0 && bottom <= limit) return;
  window.scrollBy({
    top: top < 0 ? top - 12 : bottom - limit + 12,
    behavior: cardScrollBehavior(),
  });
}
function addSet(i, warmup = false) {
  rememberAction('added set');
  const item = db.active.items[i],
    sets = item.sets;
  const last = sets.filter((s) => !!s.warmup === warmup).at(-1);
  const next = {
    kg: last?.kg ?? (ex(item.id).kind === 'bodyweight' ? '0' : ''),
    reps: last?.reps ?? String(currentExercise(item).min),
    warmup,
    done: false,
  };
  const e = currentExercise(item);
  if (e.kind === 'timed') Object.assign(next, { kg: 0, reps: '', seconds: last?.seconds ?? e.min });
  const firstWork = sets.findIndex((s) => !s.warmup);
  if (warmup && firstWork >= 0) sets.splice(firstWork, 0, next);
  else sets.push(next);
  save();
  render();
}
function setOptions(i, j) {
  const s = db.active.items[i].sets[j],
    type = setType(s);
  openEditor(
    'Set ' + (j + 1),
    `<form onsubmit="saveSetOptions(event,${i},${j})">
    <fieldset class="set-types" onchange="updateSetType(this.form)">
      <legend>Set type</legend>
      ${joinHTML(
        Object.entries(setTypes).filter(([k]) => s.seconds == null || ['warmup', 'normal'].includes(k)),
        ([key, t]) => `<label class="${key}">
        <input type="radio" name="type" value="${key}" ${key === type ? 'checked' : ''}>
        <b aria-hidden="true">${t.code || '#'}</b>${t.name}</label>`
      )}
    </fieldset>
    <p class="muted" id="type-hint" aria-live="polite"></p>
    <button class="primary full">Apply</button></form>
    <button class="full insert-warmup" onclick="dialog.close();addSet(${i},true)">Insert warm-up before working sets</button>
    <button class="danger full plain" onclick="removeSet(${i},${j})">Remove set</button>`
  );
  updateSetType(dialog.querySelector('form'));
}
function updateSetType(form) {
  const type = form.elements.type.value;
  form.querySelector('#type-hint').textContent = {
    normal: 'Counts toward volume, records and targets.',
    warmup: 'Saved in History and excluded from volume, records and targets.',
    failure: 'Counts as a working set and a failure set.',
    drop: 'A working set at a reduced weight. Enter the weight you used.',
  }[type];
}
function saveSetOptions(event, i, j) {
  event.preventDefault();
  const data = new FormData(event.target),
    s = db.active.items[i].sets[j],
    type = data.get('type');
  if (type === setType(s)) return dialog.close();
  rememberAction('set options');
  const wasFailure = s.tag === 'failure';
  s.warmup = type === 'warmup';
  if (type === 'failure' || type === 'drop') s.tag = type;
  else delete s.tag;
  if (type === 'failure') s.rir = 0;
  else if (wasFailure) delete s.rir;
  dialog.close();
  save();
  render();
}
function removeSet(i, j) {
  rememberAction('removed set');
  const item = db.active.items[i],
    [s] = item.sets.splice(j, 1);
  if (!item.sets.length) pruneWorkoutGroups(db.active.items);
  if ((s.sid && db.timer?.sid === s.sid) || !hasRemainingSets(db.active)) db.timer = null;
  const newlyComplete = !valid(s) && complete(item);
  if (newlyComplete) expanded = nextExercise(db.active.items, i)?.id || '';
  dialog.close();
  save();
  if (newlyComplete) renderAdvance();
  else render();
}

function exerciseTools(i) {
  const items = db.active.items;
  const canPair = items[i].sets.length && items[i + 1]?.sets.length;
  openEditor(
    ex(items[i].id).name,
    `<div class="exercise-tools">
      <button class="full" onclick="editMachine(${i})">Equipment notes</button>
      ${items[i].group || canPair ? `<div class="superset-action"><button class="full" onclick="pairExercise(${i})">${items[i].group ? 'Unlink superset' : 'Superset with next exercise'}</button>${helpButton('superset')}</div>` : ''}
      <button class="danger full" onclick="removeItem(${i})">Remove from this workout</button>
    </div>`
  );
}
function moveItem(from, to) {
  const items = db.active.items;
  rememberAction('move');
  const [item] = items.splice(from, 1);
  items.splice(to, 0, item);
  save();
  render();
  const grip = app.querySelectorAll('.workout-list .reorder-grip')[to];
  grip.focus({ preventScroll: true });
  grip.scrollIntoView({ block: 'nearest' });
}
async function removeItem(i) {
  if (
    !(await showNotice(
      'Remove exercise?',
      'This removes the exercise and all its sets from this workout.',
      'Remove exercise',
      true
    ))
  )
    return;
  rememberAction('removed exercise');
  if (db.active.items[i].sets.some((s) => s.sid && s.sid === db.timer?.sid)) db.timer = null;
  db.active.items.splice(i, 1);
  pruneWorkoutGroups(db.active.items);
  if (!hasRemainingSets(db.active)) db.timer = null;
  expanded = null;
  dialog.close();
  save();
  render();
}
function pickExercise() {
  const items = available(db.active);
  openEditor(
    'Add exercise',
    `<button class="full spaced" onclick="exerciseEditor(-1,{addToSession:true})">+ Create exercise</button>
    <input type="search" placeholder="Search name or muscle" aria-label="Search exercises" oninput="filterList(this)">
    <div class="choices exercise-scroll">${exerciseChoices(
      items,
      (e) => `<button class="list-item" onclick="chooseExercise('${e.id}',-1)">
      ${esc(e.name)}</button>`
    )}
      <p class="muted" ${items.length ? 'hidden' : ''}>No matching exercises.</p></div>`
  );
}

function pickSwap(i) {
  const w = db.active;
  const original = ex(w.items[i].id);
  const muscle = original.muscle.trim().toLowerCase();
  const candidates = available(w);
  openEditor(
    'Swap ' + original.name,
    `<div class="swap-search">
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/></svg>
      <input type="search" aria-label="Search exercises" placeholder="Search name or muscle">
    </div>
    <div class="swap-results"></div>`
  );
  const subtitle = document.createElement('small');
  subtitle.textContent = original.muscle + ' · This workout only';
  dialog.querySelector('#editor-title').append(subtitle);
  const search = dialog.querySelector('input');
  const results = dialog.querySelector('.swap-results');
  function choice(e, suggested) {
    return `<button class="list-item${suggested ? ' muscle-match' : ''}" data-id="${esc(e.id)}">
      <span>${esc(e.name)}</span></button>`;
  }
  function updateResults() {
    const query = exerciseSearch(search.value);
    const suggested = [];
    const others = [];
    for (const e of candidates) {
      if (!exerciseSearch(e.name + ' ' + e.muscle).includes(query)) continue;
      if (muscle && e.muscle.trim().toLowerCase() === muscle) suggested.push(e);
      else others.push(e);
    }
    suggested.sort((a, b) => exerciseSort.compare(a.name, b.name));
    const top = suggested.length
      ? `<div class="exercise-group" role="group" aria-labelledby="swap-suggested">
          <h3 class="muscle-heading" id="swap-suggested">Suggested · ${esc(original.muscle)}</h3>
          ${joinHTML(suggested, (e) => choice(e, true))}
        </div>`
      : '';
    const divider = top && others.length ? '<h3 class="swap-other">Other exercises</h3>' : '';
    results.innerHTML = top + divider + exerciseChoices(others, (e) => choice(e, false)) ||
      '<p class="muted" role="status">No matching exercises.</p>';
    results.scrollTop = 0;
  }
  search.oninput = updateResults;
  results.onclick = (event) => {
    const button = event.target.closest('button');
    if (button) chooseExercise(button.dataset.id, i);
  };
  updateResults();
}

async function chooseExercise(id, i) {
  const w = db.active;
  if (!available(w).some((e) => e.id === id)) return;
  const item = newItem(id, w);
  if (i < 0) {
    rememberAction('added exercise');
    w.items.push(item);
  } else {
    const old = w.items[i];
    if (
      (old.sets.some(valid) || old.note) &&
      !(await showNotice(
        'Swap exercise?',
        'This removes the current exercise’s sets and notes from this session.',
        'Swap exercise',
        true
      ))
    )
      return;
    rememberAction('swap');
    if (old.sets.some((s) => s.sid && s.sid === db.timer?.sid)) db.timer = null;
    if (old.group) item.group = old.group;
    w.items[i] = item;
  }
  pruneWorkoutGroups(w.items);
  expanded = id;
  dialog.close();
  save();
  render();
  app.querySelector('.current')?.scrollIntoView({ block: 'nearest' });
}
async function finish() {
  const w = db.active;
  if (!validDate(w.date) || w.date > day())
    return showNotice('Check workout date', 'Choose today or an earlier date.');
  if (w.items.some((x) => x.sets.some((s) => s.clock)))
    return showNotice('Stop the stopwatch', 'Stop timing the set before saving.');
  if (!w.items.some((x) => x.sets.some(valid)))
    return showNotice('No completed sets', 'Complete at least one set before saving your workout.');
  if (
    hasRemainingSets(w) &&
    !(await showNotice(
      'Save completed sets?',
      'Unfinished sets will be left out of this workout.',
      'Save workout'
    ))
  )
    return;
  w.items = w.items.map((x) => ({ ...x, sets: completedSets(x.sets) })).filter((x) => x.sets.length);
  pruneWorkoutGroups(w.items);
  if (!editing && !w.past) w.duration = Math.max(0, Math.round((Date.now() - w.started) / 1000));
  if (editing) archiveCopy(db, 'Before workout edit');
  else if (!w.past && hasWorkingSet(w)) advanceRotation(w.routineId);
  db.workouts = db.workouts.filter((x) => x.id !== w.id);
  delete w.editing;
  delete w.past;
  delete w.supersetNext;
  db.workouts.push(w);
  month = w.date.slice(0, 7);
  const celebrate = !editing && w.date === day();
  const firstWorkout = !editing && db.workouts.length === 1;
  editing = null;
  db.active = null;
  db.timer = null;
  save();
  archiveCopy(db, 'Workout saved');
  openSummary(w.id);
  if (celebrate && hasWorkingSet(w)) celebrateWeeklyGoal();
  if (firstWorkout && restPush.canOffer()) {
    app.querySelector('.summary').insertAdjacentHTML(
      'afterend',
      `<section class="reminder-offer">${restPush.workoutSwitch()}</section>`
    );
    restPush.status();
  }
  if (celebrate) playCompletionSound(true);
}
async function cancelWorkout() {
  const action = editing ? 'Discard changes' : 'Discard workout';
  const message = editing
    ? 'Your saved workout will stay unchanged.'
    : 'All progress in this workout will be lost.';
  if (!(await showNotice(action + '?', message, action, true))) return;
  db.active = null;
  db.timer = null;
  editing = null;
  save();
  render();
}
