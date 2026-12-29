'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { stripTypeScriptTypes } = require('node:module');

test('dispatcher sends only milestone copy and retires only expired subscriptions', async () => {
  const edge = fs.readFileSync(require.resolve('../supabase/functions/workout-push/index.ts'), 'utf8');
  const source = stripTypeScriptTypes(edge.replace(/^import webpush .*;/, ''));
  let handler;
  const messages = [],
    retired = [];
  const jobs = [14, 30, 60].map((milestone) => ({
    device: 'test-' + milestone,
    revision: milestone,
    subscription: { endpoint: 'https://web.push.apple.com/' + milestone },
    milestone,
  }));
  vm.runInNewContext(source, {
    URL,
    Response,
    AbortSignal,
    console: { warn() {} },
    Deno: { serve: (fn) => (handler = fn), env: { get: () => 'mock' } },
    webpush: { generateRequestDetails: (sub, body) => ({ body }) },
    fetch: async (url, options) => {
      if (url.endsWith('take_workout_push')) return Response.json({ jobs, keys: {} });
      if (url.endsWith('retire_workout_push')) {
        retired.push(...JSON.parse(options.body).expired);
        return new Response();
      }
      messages.push(JSON.parse(options.body).notification);
      return new Response(null, { status: url.endsWith('/60') ? 410 : 201 });
    },
  });
  const call = (secret) => handler({ method: 'POST', headers: { get: () => secret } });
  assert.equal((await call(null)).status, 403);
  assert.equal(messages.length, 0);
  assert.deepEqual(await (await call('a'.repeat(36))).json(), { sent: 2, failed: 1 });
  assert.equal(messages.length, 3);
  assert.ok(messages.every((n) => n.tag === 'lockedin-workout' && n.navigate.endsWith('#workout')));
  assert.equal(new Set(messages.map((n) => n.body)).size, 3);
  assert.deepEqual(retired, [{ device: 'test-60', revision: 60 }]);
});

test('workout-only subscription survives rest toggles and retries an offline opt-out', async () => {
  const calls = [],
    events = {},
    saved = new Map();
  let offline = false,
    unsubscribed = 0;
  const sub = {
    endpoint: 'https://web.push.apple.com/test',
    toJSON: () => ({ endpoint: sub.endpoint }),
    unsubscribe: async () => unsubscribed++,
  };
  const window = {
    Notification: { permission: 'granted' },
    PushManager: class {},
    addEventListener: (key, fn) => (events[key] = fn),
    isSecureContext: true,
    lockedInCloud: {
      restRequest: async (name, data) => {
        if (name === 'rest_push_key') return 'B'.repeat(87);
        if (offline) throw Error('Offline');
        calls.push({ name, data });
      },
    },
  };
  const api = vm.runInNewContext(
    fs.readFileSync(require.resolve('../rest-push.js'), 'utf8') + '\nrestPush',
    {
      window,
      atob,
      crypto,
      notify: () => {},
      document: {
        addEventListener() {},
        querySelector: () => null,
        body: { classList: { contains: () => false } },
        hidden: false,
      },
      localStorage: { getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, v) },
      Notification: window.Notification,
      PushManager: window.PushManager,
      navigator: {
        serviceWorker: {
          getRegistration: async () => ({
            active: true,
            pushManager: { subscribe: async () => sub, getSubscription: async () => sub },
          }),
        },
      },
    }
  );
  await api.toggle(true, 'workouts');
  assert.equal(calls[0].name, 'set_workout_reminders');
  assert.equal(api.enabled(), false);
  await api.toggle(true);
  await api.toggle(false);
  assert.equal(unsubscribed, 0);
  await api.toggle(true);
  offline = true;
  await api.toggle(false, 'workouts');
  assert.ok(api.enabled());
  assert.equal(unsubscribed, 0);
  assert.ok(JSON.parse(saved.get('lockedin-rest-push')).workoutPending);
  offline = false;
  await events.online();
  assert.equal(calls.at(-1).name, 'set_workout_reminders');
  assert.equal(calls.at(-1).data.sub, null);
  assert.ok(api.enabled());
  await api.toggle(true, 'workouts');
  await api.logout();
  assert.equal(unsubscribed, 1);
  assert.equal(calls.at(-1).name, 'set_workout_reminders');
  assert.equal(calls.at(-1).data.sub, null);
});
