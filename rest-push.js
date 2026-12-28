'use strict';
// A device preference, never included in the workout log or exported backups.
const restPush = (() => {
  const key = 'lockedin-rest-push';
  let device = null,
    busy = false,
    message = '';
  try {
    device = JSON.parse(localStorage.getItem(key));
  } catch {
    /* Start opted out. */
  }
  const supported = () =>
    window.isSecureContext &&
    'Notification' in window &&
    'PushManager' in window &&
    'serviceWorker' in navigator;
  const enabled = () => !!device?.sub && supported() && Notification.permission === 'granted';
  function status() {
    const box = document.querySelector('#rest-push');
    if (!box) return;
    const input = box.querySelector('input'),
      help = box.querySelector('small');
    input.checked = restTimerEnabled() && enabled();
    input.disabled = busy || !supported() || !window.lockedInCloud;
    help.textContent =
      message ||
      (!window.lockedInCloud
        ? 'Available in the signed-in app.'
        : !supported()
          ? 'On iPhone, add LockedIn to your Home Screen and open it there. Requires iOS 16.4 or later.'
          : Notification.permission === 'denied'
            ? 'Allow notifications for LockedIn in device settings.'
            : 'Get notified when LockedIn is in the background or your screen is locked. Requires internet.');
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
    // WebKit requires a visible notification for every delivered push.
    // Only arm the server reminder while the local timer is out of sight.
    const end =
      document.hidden && enabled() && restTimerEnabled() && db.timer?.end > Date.now()
        ? db.timer.end
        : null;
    if (!force && device.end === end) return;
    device.version = Math.max(Date.now(), device.version + 1);
    device.end = end;
    device.pending = true;
    saveDevice();
    return send();
  }
  async function toggle(on) {
    if (busy) return;
    busy = true;
    message = '';
    status();
    try {
      if (!on) {
        device.sub = null;
        saveDevice();
        const cancel = sync(true);
        const registration = await navigator.serviceWorker.getRegistration();
        await Promise.all([
          cancel,
          registration?.pushManager.getSubscription().then((s) => s?.unsubscribe()),
        ]);
        return;
      }
      if (
        Notification.permission !== 'granted' &&
        (await Notification.requestPermission()) !== 'granted'
      ) {
        message = 'Notifications were not allowed. Check your device settings.';
        return;
      }
      const publicKey = await window.lockedInCloud.restRequest('rest_push_key', {});
      if (!publicKey) throw Error();
      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration?.active) throw Error();
      const bytes = Uint8Array.from(atob(publicKey.replace(/-/g, '+').replace(/_/g, '/') + '='), (c) =>
        c.charCodeAt(0)
      );
      const sub = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: bytes,
      });
      device = {
        id: device?.id || crypto.randomUUID(),
        version: device?.version || 0,
        sub: sub.toJSON(),
      };
      await sync(true);
    } catch {
      message = 'Could not set up notifications. Check your connection and try again.';
    } finally {
      busy = false;
      status();
    }
  }
  async function resume() {
    if (!device || busy || !window.lockedInCloud || document.body.classList.contains('cloud-locked'))
      return;
    // Cancel before awaiting subscription checks, even on a fresh page load.
    sync(device.pending);
    if (enabled()) {
      const current = device.sub;
      try {
        const registration = await navigator.serviceWorker.getRegistration();
        if (registration?.active) {
          const sub = await registration.pushManager.getSubscription();
          if (busy || current !== device.sub) return;
          if (!sub) {
            device.sub = null;
            saveDevice();
            await sync(true);
            message = 'Subscription expired. Turn notifications back on to reconnect.';
          } else if (sub.endpoint !== current.endpoint) {
            device.sub = sub.toJSON();
            saveDevice();
            if (db.timer?.end > Date.now()) await sync(true);
          }
        }
      } catch {
        /* Keep the saved subscription if the browser is temporarily unavailable. */
      }
    }
    status();
  }
  window.addEventListener('online', resume);
  window.addEventListener('pageshow', resume);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return resume();
    if (!document.body.classList.contains('cloud-locked')) sync();
  });
  return { sync, status, toggle, enabled };
})();
