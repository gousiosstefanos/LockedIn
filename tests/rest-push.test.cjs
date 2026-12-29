'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

test('rest push shows a generic notification and reopens LockedIn', async () => {
  const handlers = {},
    opened = [],
    notifications = [];
  const scope = 'https://example.test/';
  let windows = [];
  const self = {
    addEventListener: (name, fn) => (handlers[name] = fn),
    registration: {
      scope,
      showNotification: (title, options) => notifications.push({ title, options }),
    },
    clients: { matchAll: async () => windows, openWindow: (url) => opened.push(url) },
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../sw.js'), 'utf8'), { self });
  let closed = 0;
  const event = {
    waitUntil(task) {
      this.task = task;
    },
    notification: {
      close() {
        closed++;
      },
    },
  };
  handlers.push(event);
  await event.task;
  assert.equal(notifications[0].title, 'Rest complete');
  assert.equal(notifications[0].options.tag, 'lockedin-rest');
  assert.equal(notifications[0].options.renotify, true);
  assert.equal(notifications[0].options.silent, false);
  handlers.notificationclick(event);
  await event.task;
  assert.deepEqual(opened, [scope]);
  windows = [{ url: scope, focus: () => opened.push('focus') }];
  handlers.notificationclick(event);
  await event.task;
  assert.deepEqual(opened, [scope, 'focus']);
  assert.equal(closed, 2);
  event.data = {
    json: () => ({ notification: { tag: 'lockedin-workout', body: 'One workout is all it takes.' } }),
  };
  handlers.push(event);
  await event.task;
  assert.equal(notifications[1].title, 'LockedIn');
  assert.equal(notifications[1].options.tag, 'lockedin-workout');
  assert.equal(notifications[1].options.body, 'One workout is all it takes.');
  windows[0].postMessage = (data) => opened.push(data);
  event.notification.tag = 'lockedin-workout';
  handlers.notificationclick(event);
  await event.task;
  assert.deepEqual(opened.slice(-2), ['open-workout', 'focus']);
});
