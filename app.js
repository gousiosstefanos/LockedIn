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
  // Clear a selection restored from the last focus, but keep a new selection
  // made while the browser is positioning the caret from the initial tap.
  if (target.selectionStart !== target.selectionEnd)
    target.setSelectionRange(target.value.length, target.value.length);
  requestAnimationFrame(() => {
    if (document.activeElement !== target || target.selectionStart !== target.selectionEnd) return;
    const end = target.value.length;
    target.setSelectionRange(end, end);
  });
});

let tab = 'Workout',
  selected = null,
  period = '365',
  metric = 'strength',
  month = day().slice(0, 7);
let editing = null;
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
    .find((x) => !x.deload && before(x, w) && rows(x, id).length);
// Categories are independent of muscle labels and can be overridden in Settings.
function available(w) {
  return db.exercises.filter((e) => !e.deleted && !w.items.some((x) => x.id === e.id));
}
function progressExercises() {
  const logged = new Set(db.workouts.flatMap((w) => w.items.map((item) => item.id)));
  return db.exercises.filter((e) => !e.deleted || logged.has(e.id));
}
// Only internal topic keys and numeric percentages are passed to help buttons.
const deloadEffects = '\n\nDeloads appear in blue on exercise charts and count toward weekly goals and volume. LockedIn Coach skips them when setting targets and checking for plateaus.';
const helpTopics = {
  strength: ['Estimated 1RM', 'Your one-rep max is the most weight you could lift once. LockedIn estimates it from the weight and reps in your best working set.'],
  relative: ['Relative strength', 'Your estimated one-rep max divided by your bodyweight. A score of 1.5 means a total load of 1.5 times your bodyweight.'],
  volume: ['Training volume', 'Multiply the weight by the reps for each working set, then add the results. Three sets of 10 reps at 20 kg add up to 600 kg. Timed exercises are shown separately in seconds.'],
  weight: ['Max weight', 'The heaviest weight in a working set. Your highest rep count can come from a different set.'],
  reps: ['Max reps', 'The most reps in one working set. Your heaviest weight can come from a different set.'],
  total: ['Total reps', 'All reps across your working sets for this exercise in one workout. Warm-ups are excluded.'],
  duration: ['Longest set', 'The duration of your longest working set in each workout.'],
  time: ['Total time', 'The combined duration of your working sets for this exercise in each workout. Rest time is excluded.'],
  secondary: ['Secondary muscles', 'These muscles help the primary muscle during an exercise. When estimates are on, each working set counts as one set for the primary muscle and half a set for each secondary muscle.'],
  estimates: ['Secondary muscle estimates', 'Each working set counts as one set for the primary muscle. Turn estimates on to also count half a set for each secondary muscle. Without a target, the bar uses the highest muscle count as its scale.'],
  rotation: [
    'Routine rotation',
    'Your routines repeat in order. For example, finish Upper body and Lower body appears under "Up next". Finish Lower body and Upper body is next again.' +
      '\n\nOnly workouts with a working set count. Rest days keep your place. Tap Skip to move ahead without logging a workout.' +
      '\n\nStart with all routines that have exercises. Tap Routine rotation to choose and reorder them. Turning rotation off resets the order and keeps your routines.',
  ],
  deloadWorkout: [
    'Deload workout',
    'A deload workout is a deliberately lighter session to give yourself time to recover. You might lift lighter weights or do fewer sets.' +
      '\n\nThis setting applies only to this workout. It leaves your weights, sets and Deload week setting unchanged.' +
      deloadEffects,
  ],
  deload: [
    'Deload week',
    'A deload week is a planned break from hard training. You still work out, but use lighter weights, do fewer sets or stop further from failure to give yourself time to recover.' +
      '\n\nTurn this on to mark new workouts as deloads through Sunday. It switches off on Monday. You choose the weights and sets.' +
      '\n\nTo change one workout, tap Details beside its name during the session, then toggle Deload workout. For a saved workout, use Edit in History.' +
      deloadEffects,
  ],
  coach: ['LockedIn Coach', 'Show workout targets, next-session suggestions and plateau alerts. Turning Coach off keeps your records, goals and training history.'],
  step: ['Weight step', 'The + and − buttons change the weight by this amount.'],
  percent: ['Bodyweight lifted', 'The share of your bodyweight you lift in one rep. For example, you might use 100% for pull-ups or about 70% for push-ups.'],
  equipment: ['Equipment notes', 'Save details like seat height, pin position or grip. They appear under the exercise name in future workouts.'],
  superset: ['Supersets', 'Do one set of each linked exercise in turn, then rest. LockedIn switches exercises for you and starts the rest timer after the round if enabled.'],
  goal: ['Training goals', 'Each exercise has one active goal. Reach both targets in the same working set.\n\nFor 50 kg × 8 reps, progress shows your best reps at 50 kg or heavier and your best weight for 8 or more reps.'],
  restAlert: ['Sound and vibration', 'When rest ends while LockedIn is open, your device plays a sound and vibrates if supported.'],
  awake: ['Keep screen awake', 'Keeps your screen on while a workout is in progress and LockedIn is visible. This may use more battery.'],
  completion: ['Completion sounds', 'Plays a chime when you finish an exercise or a workout. Rest timer alerts are controlled separately.'],
  background: ['Background notifications', 'Get a notification when rest ends after you switch apps or lock your screen. Return to LockedIn before rest ends and the in-app alert takes over if enabled.'],
  reminders: ['Workout reminders', 'Get a reminder around 18:00 after 14, 30 and 60 days without a logged workout. Logging another workout restarts the schedule.'],
  automatic: ['Automatic backups', 'LockedIn keeps up to six recent backups in this browser on this device. Clearing site data can erase them. Download a copy to keep it elsewhere.'],
  backup: ['Download backup', 'Save a JSON file with your workouts, exercises, routines, goals and measurements. Choose Restore from backup to load it into LockedIn later.'],
  spreadsheet: ['Export workouts to Excel', 'Download a CSV file with one row per logged set, including the exercise, weight, reps or time, and notes. Open it in Excel to review your workouts.'],
  body: ['Bodyweight', 'Your weight helps estimate how much you lift during exercises like pull-ups and dips.'],
};
function helpButton(topic, percent = 0) {
  return `<button type="button" class="plain help-button" aria-label="About ${helpTopics[topic][0]}" aria-haspopup="dialog" onclick="explain('${topic}',${percent})">
    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9.5"/><path d="M9 9a3 3 0 1 1 5 2.25c-1 .8-2 1.1-2 2.75M12 17h.01"/></svg>
  </button>`;
}
function explain(topic, percent) {
  const [title, definition] = helpTopics[topic];
  let text = definition;
  if (topic === 'step' && coachEnabled()) text += ' Coach also uses it when suggesting a weight increase.';
  if (percent && ['strength', 'volume', 'relative'].includes(topic)) {
    text += `\n\nFor this exercise, the load includes ${percent}% of your latest bodyweight on or before the workout, plus any extra weight.`;
    if (topic === 'strength') text += ' The chart shows only the extra weight.';
  }
  if (percent && topic === 'weight') text += ' Only extra weight is shown here.';
  showNotice(title, text, null, false, 'Got it');
}
function helpLabel(id, label, topic, optional = false) {
  return `<div class="help-heading"><label for="${id}">${label}</label>${helpButton(topic)}${optional ? '<small>Optional</small>' : ''}</div>`;
}
function tile(n, v, detail) {
  return `<section><small>${esc(n)}</small><div class="metric">${esc(v)}</div>${detail ? `<small class="streak-best">${esc(detail)}</small>` : ''}</section>`;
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

function showNotice(title, message, action, destructive = false, acknowledgement = 'OK') {
  if (notice.open) return Promise.resolve(false);
  notice.querySelector('h2').textContent = title;
  notice.querySelector('p').textContent = message;
  const [cancel, accept] = notice.querySelectorAll('button');
  cancel.hidden = !action;
  accept.textContent = action || acknowledgement;
  accept.className = destructive ? 'destructive' : 'primary';
  notice.returnValue = '';
  notice.showModal();
  return new Promise((resolve) => {
    notice.addEventListener('close', () => resolve(notice.returnValue === 'accept'), { once: true });
  });
}
function openEditor(title, content, topic) {
  dialog.oncancel = null;
  const heading = `<h2 id="editor-title" tabindex="-1">${esc(title)}</h2>`;
  dialog.innerHTML = `<div class="between">${topic ? `<div class="help-heading">${heading}${helpButton(topic)}</div>` : heading}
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
let displayedDay = day();
function refreshDay() {
  if (document.hidden || document.body.classList.contains('cloud-locked')) return;
  const today = day();
  if (today === displayedDay || dialog.open || notice.open || pickerDialog.open) return;

  // Keep the current calendar moving, but leave older periods selected.
  if (month === displayedDay.slice(0, 7)) month = today.slice(0, 7);
  if (activityYear === displayedDay.slice(0, 4)) activityYear = today.slice(0, 4);
  displayedDay = today;

  // Never rebuild a live session, an open summary or a settings form at midnight.
  if (tab === 'Settings' || (tab === 'Workout' && (db.active || summaryId))) return;
  if (tab === 'Statistics' && statsPage === 'Body') {
    const date = app.querySelector('input[name=date]');
    date.max = today;
    if (date.value === date.defaultValue && !date.form.matches(':focus-within') &&
        ![...date.form.querySelectorAll('input:not([type=date])')].some((input) => input.value)) {
      date.value = date.defaultValue = today;
    }
    return;
  }
  render();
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
  screen.onanimationstart = (event) => {
    if (event.target === screen) motion.beginElement();
  };
  screen.onanimationend = (event) => {
    if (event.target === screen) screen.remove();
  };
  // Keep the app accessible if animations are interrupted or disabled.
  screen.hidden = false;
  setTimeout(() => screen.remove(), 2600);
}
if (matchMedia('(prefers-reduced-motion: reduce)').matches) document.querySelector('#launch')?.remove();
document.addEventListener('DOMContentLoaded', async () => {
  let meta;
  try {
    meta = await loadStorage();
  } catch {
    document.querySelector('#launch')?.remove();
    document.querySelector('#cloud-panel').innerHTML =
      '<section><h2>Could not open device storage</h2><p>Allow browser storage or free up space, then try again. Sync is paused.</p><button onclick="location.reload()">Retry</button></section>';
    return;
  }
  editing = db.active?.editing ? db.active.id : null;
  launchAnimation();
  render();
  window.startCloud?.(meta);
  setInterval(() => {
    updateTimer();
    refreshDay();
  }, 1000);
  document.addEventListener('visibilitychange', refreshDay);
  window.addEventListener('focus', refreshDay);
  window.addEventListener('pageshow', refreshDay);
});
window.addEventListener('beforeunload', (event) => {
  if (!saveFailed) return;
  event.preventDefault();
  event.returnValue = true;
});
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data !== 'open-workout' || document.body.classList.contains('cloud-locked')) return;
    const open = () => changeTab('Workout');
    if (dialog.open) dialog.addEventListener('close', open, { once: true });
    else open();
  });
  navigator.serviceWorker.register('./sw.js').catch(console.warn);
}
