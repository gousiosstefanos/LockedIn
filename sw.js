const CACHE = 'lockedin-shell-v103';
const FILES = [
  './',
  './index.html',
  './style.css',
  './dashboard.css',
  './validation.js',
  './storage.js',
  './archive-store.js',
  './backups.js',
  './history.js',
  './plans.js',
  './session.js',
  './timer.js',
  './insights.js',
  './reports.js',
  './charts.js',
  './home.js',
  './training.js',
  './rest-push.js',
  './workout.js',
  './stats.js',
  './settings.js',
  './picker.js',
  './app.js',
  './cloud.js',
  './cloud-config.js',
  './manifest.json',
  './icon.png',
  './icon-512.png',
  './lock.wav',
];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))));
self.addEventListener('activate', (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k.startsWith('lockedin-shell-') && k !== CACHE).map((k) => caches.delete(k))
        )
      )
  )
);
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request).catch(() =>
      caches
        .match(e.request)
        .then(
          (r) => r || (e.request.mode === 'navigate' ? caches.match('./index.html') : Response.error())
        )
    )
  );
});

// Activate the push handler even when an older Home Screen window is open.
self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('push', (event) => {
  const notification = event.data?.json()?.notification;
  const workout = notification?.tag === 'lockedin-workout';
  event.waitUntil(
    self.registration.showNotification(workout ? 'LockedIn' : 'Rest complete', {
      body: workout ? notification.body : 'Ready for your next set?',
      icon: './icon.png',
      tag: workout ? 'lockedin-workout' : 'lockedin-rest',
      renotify: true,
      silent: false,
    })
  );
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const app = windows.find((w) => w.url.startsWith(self.registration.scope));
      if (app) {
        if (event.notification.tag === 'lockedin-workout') app.postMessage('open-workout');
        return app.focus();
      }
      return self.clients.openWindow(self.registration.scope);
    })()
  );
});
