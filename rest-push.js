'use strict';
// A single browser subscription serves two independent per-device preferences.
const restPush = (() => {
  const key = 'lockedin-rest-push';
  let device = null,
    busy = false,
    changing,
    message = '',
    workoutMessage = '';
  try {
    device = JSON.parse(localStorage.getItem(key));
    // Older devices opted in only to rest timers.
    if (device) device.rest ??= !!device.sub;
  } catch {
    /* Start opted out. */
  }
  const supported = () =>
    window.isSecureContext &&
    'Notification' in window &&
    'PushManager' in window &&
    'serviceWorker' in navigator;
  const permitted = () => supported() && Notification.permission === 'granted';
  const enabled = () => !!device?.rest && !!device.sub && permitted();
  const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const revision = (last) => Math.max(Date.now(), (last || 0) + 1);
  function workoutSwitch(inSettings = false) {
    const attributes = `aria-describedby="workout-hint" onchange="restPush.toggle(this.checked, 'workouts')"`;
    const control = inSettings
      ? settingSwitch('reminders', attributes)
      : `<label class="setting-switch">Workout reminders<input role="switch" type="checkbox" ${attributes}></label>`;
    return `<div id="workout-push">${control}<small id="workout-hint" role="status"></small></div>`;
  }
  function status() {
    const rest = document.querySelector('#rest-push'),
      workouts = document.querySelector('#workout-push');
    if (!rest && !workouts) return;
    const unavailable = !window.lockedInCloud
      ? 'Available in the signed-in app.'
      : !supported()
        ? 'On iPhone, add LockedIn to your Home Screen and open it there. Requires iOS 16.4 or later.'
        : Notification.permission === 'denied'
          ? 'Allow notifications for LockedIn in device settings.'
          : '';
    if (rest) {
      const input = rest.querySelector('input');
      input.checked = restTimerEnabled() && enabled();
      input.disabled = busy || !!unavailable || !restTimerEnabled();
      rest.querySelector('#push-hint').textContent =
        message ||
        unavailable ||
        (!restTimerEnabled()
          ? 'Enable the rest timer to receive these notifications.'
          : '');
    }
    if (workouts) {
      const input = workouts.querySelector('input');
      const eligible = db.workouts.some((w) => w.date <= day());
      input.checked = !!device?.workouts;
      input.disabled = busy || (!input.checked && (!!unavailable || !eligible));
      workouts.querySelector('#workout-hint').textContent =
        workoutMessage ||
        (device?.workoutPending && 'Updating workout reminders…') ||
        unavailable ||
        (!eligible && !input.checked
          ? 'Available after you finish your first workout.'
          : workouts.closest('.reminder-offer') ? helpTopics.reminders[1] : '');
    }
  }
  function saveDevice() {
    localStorage.setItem(key, JSON.stringify(device));
  }
  async function send() {
    const { id, version, end, sub } = device;
    try {
      await window.lockedInCloud.restRequest('schedule_rest', {
        device_id: id,
        version_ms: version,
        end_ms: end,
        sub: end ? sub : null,
      });
      if (device.version !== version) return;
      device.pending = false;
      saveDevice();
      message = '';
    } catch {
      if (device.version !== version) return;
      message = end
        ? 'Could not schedule the notification. Keep LockedIn open.'
        : 'Could not cancel the previous notification.';
      notify(message);
    }
    status();
  }
  function sync(force = false) {
    if (!device || !window.lockedInCloud) return;
    const end =
      document.hidden && enabled() && restTimerEnabled() && db.timer?.end > Date.now()
        ? db.timer.end
        : null;
    if (!force && device.end === end) return;
    device.version = revision(device.version);
    device.end = end;
    device.pending = true;
    saveDevice();
    return send();
  }
  async function syncWorkouts() {
    device.workoutVersion = revision(device.workoutVersion);
    device.zone = zone();
    device.workoutPending = true;
    saveDevice();
    const version = device.workoutVersion;
    try {
      await window.lockedInCloud.restRequest('set_workout_reminders', {
        device_id: device.id,
        version_ms: version,
        sub: device.workouts ? device.sub : null,
        tz: device.zone,
      });
      if (device.workoutVersion !== version) return;
      device.workoutPending = false;
      workoutMessage = '';
      saveDevice();
    } catch {
      if (device.workoutVersion !== version) return;
      workoutMessage = 'Change pending. Reconnect and open LockedIn to finish updating reminders.';
      notify(workoutMessage);
    }
    status();
  }
  async function subscribe() {
    if (!permitted() && (await Notification.requestPermission()) !== 'granted') return null;
    const publicKey = await window.lockedInCloud.restRequest('rest_push_key', {});
    const registration = await navigator.serviceWorker.getRegistration();
    if (!publicKey || !registration?.active) throw Error();
    const bytes = Uint8Array.from(atob(publicKey.replace(/-/g, '+').replace(/_/g, '/') + '='), (c) =>
      c.charCodeAt(0)
    );
    const sub = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: bytes,
    });
    return sub.toJSON();
  }
  function toggle(on, kind = 'rest') {
    if (busy) return changing;
    changing = updatePreference(on, kind);
    return changing;
  }
  async function updatePreference(on, kind) {
    if (busy || (!device && !on)) return;
    busy = true;
    const workout = kind === 'workouts';
    if (workout) workoutMessage = '';
    else message = '';
    status();
    try {
      const hadWorkouts = !!device?.workouts;
      const previous = device?.sub?.endpoint;
      if (on) {
        const sub = await subscribe();
        if (!sub) throw Error();
        device ??= { id: crypto.randomUUID(), version: 0, end: null, rest: false };
        device.sub = sub;
      }
      if (kind === 'all') device.rest = device.workouts = false;
      else device[kind] = on;
      const unsubscribe = !device.rest && !device.workouts;
      if (unsubscribe) device.sub = null;
      saveDevice();
      const tasks = [];
      if (!workout) tasks.push(sync(true));
      if (workout || device.workoutPending || (hadWorkouts && previous !== device.sub?.endpoint))
        tasks.push(syncWorkouts());
      if (unsubscribe && supported()) {
        tasks.push(
          navigator.serviceWorker
            .getRegistration()
            .then((r) => r?.pushManager.getSubscription())
            .then((s) => s?.unsubscribe())
        );
      }
      await Promise.all(tasks);
    } catch {
      const info =
        supported() && Notification.permission !== 'granted'
          ? 'Notifications were not allowed. Check your device settings.'
          : 'Could not update notifications. Check your connection and try again.';
      if (workout) workoutMessage = info;
      else message = info;
    } finally {
      busy = false;
      status();
    }
  }
  async function resume() {
    if (!device || busy || !window.lockedInCloud || document.body.classList.contains('cloud-locked'))
      return;
    // Cancel hidden rest timers promptly on foreground return.
    sync(device.pending);
    if (device.sub && supported()) {
      const current = device.sub;
      try {
        const registration = await navigator.serviceWorker.getRegistration();
        if (registration?.active) {
          const sub = await registration.pushManager.getSubscription();
          if (busy || current !== device.sub) return;
          if (!sub || !permitted()) {
            const hadWorkouts = device.workouts;
            device.sub = null;
            device.rest = device.workouts = false;
            if (hadWorkouts) device.workoutPending = true;
            await sync(true);
            message = 'Subscription expired. Turn notifications back on to reconnect.';
          } else if (sub.endpoint !== current.endpoint) {
            device.sub = sub.toJSON();
            if (device.workouts) device.workoutPending = true;
            saveDevice();
            if (db.timer?.end > Date.now()) await sync(true);
          }
        }
      } catch {
        /* Keep the saved subscription if the browser is temporarily unavailable. */
      }
    }
    if (device.workoutPending || (device.workouts && device.zone !== zone())) await syncWorkouts();
    status();
  }
  window.addEventListener('online', resume);
  window.addEventListener('pageshow', resume);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return resume();
    if (!document.body.classList.contains('cloud-locked')) sync();
  });
  return {
    sync,
    resume,
    status,
    toggle,
    enabled,
    workoutSwitch,
    canOffer: () =>
      !!window.lockedInCloud && supported() && Notification.permission !== 'denied' && !device?.workouts,
    async logout() {
      await changing;
      await toggle(false, 'all');
    },
  };
})();
