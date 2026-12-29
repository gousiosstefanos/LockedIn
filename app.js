'use strict';
// WebKit can allow pinch gestures despite the viewport scale limits.
document.addEventListener('gesturestart', (event) => event.preventDefault(), { passive: false });
document.addEventListener(
  'touchmove',
  (event) => {
    if (event.touches.length > 1 && event.cancelable) event.preventDefault();
  },
  { passive: false }
);

// Some mobile browsers also fire a context menu on a long press, even on links and images.
document.addEventListener('contextmenu', (event) => {
  const held =
    event.pointerType === 'touch' ||
    event.pointerType === 'pen' ||
    event.sourceCapabilities?.firesTouchEvents;
  if (held && !event.target.matches(':read-write')) event.preventDefault();
});

document.addEventListener('focusin', ({ target }) => {
  if (
    target.type !== 'text' ||
    !target.matches('input:is([name="kg"], [name="weight"], [name="increment"])') ||
    !target.value
  )
    return;
  // Let the browser finish positioning the caret from the initial tap.
  requestAnimationFrame(() => {
    if (document.activeElement !== target) return;
    const end = target.value.length;
    target.setSelectionRange(end, end);
  });
});

let tab = 'Workout',
  selected = null,
  period = '365',
  metric = 'strength',
  month = day().slice(0, 7);
let editing = db.active?.editing ? db.active.id : null;
const app = document.querySelector('#app');
const dialog = document.querySelector('#editor');
const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
const ex = (id) => db.exercises.find((e) => e.id === id);
const setCount = (n, working = false) => `${n} ${working ? 'working ' : ''}set${n === 1 ? '' : 's'}`;
const joinHTML = (list, fn) => list.map(fn).join('');
const setTypes = {
  normal: { name: 'Normal' },
  warmup: { name: 'Warm-up', code: 'W' },
  failure: { name: 'Failure', code: 'F' },
  drop: { name: 'Drop set', code: 'D' },
};
const setType = (s) => (s.warmup ? 'warmup' : s.tag || 'normal');
const labelSets = (sets) =>
  joinHTML(
    sets,
    (s) =>
      `<div class="logged-set">${setType(s) === 'normal' ? '' : `<small class="${setType(s)}">${setTypes[setType(s)].name}</small> `}${s.seconds != null ? esc(s.seconds) + ' s' : esc(s.kg) + ' kg × ' + esc(s.reps)}</div>`
  );
// Compare date-only values so daylight saving changes never shorten a calendar day.
function friendlyDate(date, today = day()) {
  const days = (Date.parse(today) - Date.parse(date)) / 86400000;
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days > 1 && days < 7) return days + ' days ago';
  const [year, month, dayOfMonth] = date.split('-');
  const name = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][
    +month - 1
  ];
  return +dayOfMonth + ' ' + name + (year === today.slice(0, 4) ? '' : ' ' + year);
}
const ordered = (workouts = db.workouts) =>
  [...workouts].sort((a, b) => a.date.localeCompare(b.date) || a.started - b.started);
const previous = (id, w) =>
  ordered()
    .reverse()
    .find((x) => before(x, w) && rows(x, id).length);
// Categories are independent of muscle labels and can be overridden in Settings.
function category(e) {
  if (['upper', 'lower', 'both'].includes(e.category)) return e.category;
  const m = e.muscle.trim().toLowerCase();
  if (
    /^(quads|quadriceps|hamstrings|glutes|calves|abs|abdominals|core|legs|hip abductors|hip adductors|adductors|abductors)$/.test(
      m
    )
  )
    return 'lower';
  if (/^(back|chest|shoulders|delts|biceps|triceps|forearms|traps|lats|arms|pecs)$/.test(m))
    return 'upper';
  const memberships = db.routines.filter((r) => r.ids.includes(e.id)).map((r) => r.id);
  return memberships.includes('upper') && memberships.includes('lower')
    ? 'both'
    : memberships.includes('upper')
      ? 'upper'
      : memberships.includes('lower')
        ? 'lower'
        : 'unclassified';
}
function workoutType(w) {
  if (w.routineId) return w.routineId;
  return db.routines.find((r) => r.name === w.name)?.id || 'custom';
}
function allowed(e, type) {
  return !!e && (!['upper', 'lower'].includes(type) || [type, 'both'].includes(category(e)));
}
function available(w, allCategories = false) {
  const type = workoutType(w);
  return db.exercises.filter(
    (e) => !e.deleted && (allCategories || allowed(e, type)) && !w.items.some((x) => x.id === e.id)
  );
}
function progressExercises() {
  const logged = new Set(db.workouts.flatMap((w) => w.items.map((item) => item.id)));
  return db.exercises.filter((e) => !e.deleted || logged.has(e.id));
}
function categoryOptions(value) {
  return [
    ['upper', 'Upper body'],
    ['lower', 'Lower body'],
    ['both', 'Upper and lower body'],
    ['unclassified', 'Unclassified'],
  ]
    .map(([v, n]) => `<option value="${v}" ${v === value ? 'selected' : ''}>${n}</option>`)
    .join('');
}
function orderButtons(i, n, action) {
  return [-1, 1]
    .map(
      (d) =>
        `<button class="compact" aria-label="Move exercise ${d < 0 ? 'up' : 'down'}" ${i + d < 0 || i + d >= n ? 'disabled' : ''} onclick="${action}(${i},${d})">${d < 0 ? '↑' : '↓'}</button>`
    )
    .join('');
}
function move(a, i, d) {
  const j = i + d;
  if (i < 0 || j < 0 || i >= a.length || j >= a.length) return;
  [a[i], a[j]] = [a[j], a[i]];
  save();
  render();
}
function tile(n, v) {
  return `<section><small>${esc(n)}</small><div class="metric">${esc(v)}</div></section>`;
}
function cutoff(days) {
  const d = new Date();
  d.setDate(d.getDate() - days + 1);
  return day(d);
}

let toastTimer;
function notify(text, undo) {
  const box = document.querySelector('#toast');
  clearTimeout(toastTimer);
  box.hidden = false;
  box.innerHTML = `<span>${esc(text)}</span>${undo ? '<button>Undo</button>' : ''}`;
  if (undo)
    box.querySelector('button').onclick = () => {
      box.hidden = true;
      undo();
    };
  toastTimer = setTimeout(() => (box.hidden = true), undo ? 7000 : 4000);
}
// A separate dialog keeps the editor and its unsaved fields intact underneath.
const notice = document.querySelector('#notice');
// Backdrop taps target the dialog itself, just like taps on its inner padding.
function dismissOnBackdrop(box, dismiss) {
  function outside(event) {
    if (event.target !== box) return false;
    const rect = box.getBoundingClientRect();
    const { clientX: x, clientY: y } = event;
    return x < rect.left || x > rect.right || y < rect.top || y > rect.bottom;
  }
  let startedOutside = false;
  box.addEventListener('pointerdown', (event) => {
    startedOutside = outside(event);
  });
  box.addEventListener('click', (event) => {
    if (startedOutside && outside(event)) dismiss();
    startedOutside = false;
  });
}
// Use the editor's Close action so nested screens return to the previous form.
dismissOnBackdrop(dialog, () => dialog.querySelector('[aria-label="Close"]').click());
dismissOnBackdrop(notice, () => notice.close('cancel'));
dismissOnBackdrop(pickerDialog, closePicker);

function showNotice(title, message, action, destructive = false) {
  if (notice.open) return Promise.resolve(false);
  notice.querySelector('h2').textContent = title;
  notice.querySelector('p').textContent = message;
  const [cancel, accept] = notice.querySelectorAll('button');
  cancel.hidden = !action;
  accept.textContent = action || 'OK';
  accept.className = destructive ? 'destructive' : 'primary';
  notice.returnValue = '';
  notice.showModal();
  return new Promise((resolve) => {
    notice.addEventListener('close', () => resolve(notice.returnValue === 'accept'), { once: true });
  });
}
function openEditor(title, content) {
  dialog.oncancel = null;
  dialog.innerHTML = `<div class="between"><h2 id="editor-title" tabindex="-1">${esc(title)}</h2>
    <button class="compact" aria-label="Close" onclick="dialog.close()">✕</button></div>${content}`;
  setupPickers(dialog);
  const initialFocus = dialog.querySelector('[autofocus]') || dialog.querySelector('#editor-title');
  initialFocus.autofocus = true;
  if (!dialog.open) dialog.showModal();
  else initialFocus.focus({ preventScroll: true });
  dialog.scrollTop = 0;
}
function changeTab(next) {
  if (next === 'History') historyPeriod = 'Month';
  tab = next;
  summaryId = null;
  render();
  window.scrollTo(0, 0);
}
function render() {
  const tabs = { Workout: workout, Statistics: statistics, History: showHistory, Settings: settings };
  document.querySelector('#nav').innerHTML = joinHTML(
    Object.keys(tabs),
    (t, i) => `
    <button class="${tab === t ? 'active' : ''}" ${tab === t ? 'aria-current="page"' : ''} onclick="changeTab('${t}')">
      ${navIcon(i)}${t}</button>`
  );
  tabs[tab]();
  const showClock = tab === 'Workout' && db.active && !db.active.past && !summaryId;
  document.querySelector('#workout-clock').hidden = !showClock;
  const date = document.querySelector('#home-date');
  date.hidden = !(tab === 'Workout' && !db.active && !summaryId);
  if (!date.hidden) {
    const now = new Date();
    date.dateTime = day(now);
    date.textContent = now.toLocaleDateString('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    });
  }
  setupPickers(app);
  updateTimer();
  window.lockedInCloud?.refresh();
  refreshScreenLock();
}
function resetView() {
  closePicker();
  undoFrame = null;
  editing = db.active?.editing ? db.active.id : null;
  summaryId = null;
  resetWorkoutView();
  document.querySelector('#toast').hidden = true;
  dialog.close();
  render();
}

// Reserve only the space occupied by the fixed controls, including safe-area padding.
const bottomControls = new ResizeObserver((entries) => {
  for (const { target } of entries) {
    document.documentElement.style.setProperty(
      '--' + target.id,
      target.getBoundingClientRect().height + 'px'
    );
  }
});
for (const control of document.querySelectorAll('#nav, #timer')) {
  bottomControls.observe(control, { box: 'border-box' });
}
function launchAnimation() {
  const screen = document.querySelector('#launch');
  if (!screen) return;
  const motion = screen.querySelector('animate');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (db.active || db.timer || reduced || !motion?.beginElement) {
    screen.remove();
    return;
  }
  const click = startupSoundEnabled() ? new Audio('lock.wav') : null;
  screen.onanimationstart = (event) => {
    if (event.target !== screen) return;
    motion.beginElement();
    if (!click) return;
    const start = performance.now();
    // The impact is 90% into the 610ms motion, 11ms into the recording.
    setTimeout(() => {
      if (screen.isConnected && !document.hidden && performance.now() - start < 610)
        playLockSound(click);
    }, 538);
  };
  screen.onanimationend = (event) => {
    if (event.target === screen) screen.remove();
  };
  // Keep the app accessible if animations are interrupted or disabled.
  screen.hidden = false;
  setTimeout(() => screen.remove(), 2600);
}
launchAnimation();
render();
setInterval(updateTimer, 1000);
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data !== 'open-workout' || document.body.classList.contains('cloud-locked')) return;
    const open = () => changeTab('Workout');
    if (dialog.open) dialog.addEventListener('close', open, { once: true });
    else open();
  });
  navigator.serviceWorker.register('./sw.js').catch(console.warn);
}
