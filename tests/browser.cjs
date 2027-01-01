'use strict';
// Optional end-to-end check. Only synthetic data and mocked network calls.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');

async function run(browser) {
  const page = await browser.newPage({
    viewport: { width: 375, height: 760 },
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
  });
  const errors = [];
  page.on('pageerror', (e) => {
    errors.push(e.message);
    console.error(e);
  });
  page.on('dialog', (d) => {
    errors.push(d.message());
    return d.dismiss();
  });
  // Headless Chrome can spend 10 seconds opening its first AudioContext on Windows.
  page.setDefaultTimeout(15000);
  let row = null,
    failSync = false;
  const reminders = [];
  const workoutSettings = [];
  const linkRequests = [];
  const verifications = [];
  const serve = async (route) => {
    const req = route.request(),
      url = new URL(req.url());
    if (url.hostname === 'test.supabase.co') {
      if (url.pathname === '/rest/v1/rpc/rest_push_key') return route.fulfill({ json: 'B'.repeat(87) });
      if (url.pathname === '/rest/v1/rpc/set_workout_reminders') {
        assert.equal(req.headers().authorization, 'Bearer mock');
        workoutSettings.push(req.postDataJSON());
        return route.fulfill({ status: 204 });
      }
      if (url.pathname === '/rest/v1/rpc/schedule_rest') {
        assert.equal(req.headers().authorization, 'Bearer mock');
        reminders.push(req.postDataJSON());
        return route.fulfill({ status: 204 });
      }
      if (url.pathname === '/auth/v1/verify') {
        verifications.push(req.postDataJSON());
        if (verifications.length > 1) return route.fulfill({ status: 403, json: { msg: 'Expired' } });
        return route.fulfill({
          json: { access_token: 'mock-link', user: { id: 'guest', email: 'guest@example.org' } },
        });
      }
      if (url.pathname === '/auth/v1/user') {
        linkRequests.push(req.method());
        if (req.headers().authorization !== 'Bearer mock-link')
          return route.fulfill({ status: 401, json: { msg: 'Expired' } });
        if (req.method() === 'PUT' && req.postDataJSON().password !== 'demo-password')
          return route.fulfill({ status: 422, json: { msg: 'Choose another password' } });
        return route.fulfill({ json: { id: 'guest', email: 'guest@example.org' } });
      }
      if (url.pathname.startsWith('/auth/'))
        return route.fulfill({
          json: {
            access_token: 'mock',
            refresh_token: 'mock',
            expires_in: 3600,
            user: { id: 'tester', email: 'demo@example.org' },
          },
        });
      if (failSync) return route.fulfill({ status: 503, json: { message: 'Unavailable' } });
      if (req.method() !== 'GET') row = req.postDataJSON();
      return route.fulfill({ json: row ? [row] : [] });
    }
    if (url.origin !== 'http://localhost:34861') return route.abort();
    const file = path.basename(url.pathname) || 'index.html';
    if (file === 'cloud-config.js')
      return route.fulfill({
        contentType: 'text/javascript',
        body: "window.LOCKEDIN_CONFIG={url:'https://test.supabase.co',key:'sb_publishable_fake'}",
      });
    return route.fulfill({ path: path.join(__dirname, '..', file) });
  };
  await page.route('**/*', serve);
  const click = (name) => page.getByRole('button', { name, exact: true }).first().click();
  const respond = async (name) => {
    const notice = page.getByRole('alertdialog');
    await notice.waitFor();
    await Promise.all([
      notice.evaluate(
        (el) => new Promise((resolve) => el.addEventListener('close', () => resolve(), { once: true }))
      ),
      notice.getByRole('button', { name, exact: true }).click(),
    ]);
  };
  const field = (name) => page.locator('dialog [name="' + name + '"]');
  async function checkLongPress(locator, editable) {
    const result = await locator.evaluate((el) => {
      const event = new PointerEvent('contextmenu', {
        pointerType: 'touch',
        bubbles: true,
        cancelable: true,
      });
      return [getComputedStyle(el).userSelect, el.dispatchEvent(event)];
    });
    assert.deepEqual(result, [editable ? 'text' : 'none', editable]);
  }
  const data = () => page.evaluate(async () => JSON.parse((await readRecords(KEY))[0]));
  // Number inputs can accept unsafe integers and near-integers that fail backup validation.
  async function rejectNumber(name, value, submit) {
    const before = await data();
    const input = field(name);
    const previous = await input.inputValue();
    await input.fill(value);
    await click(submit);
    await respond('OK');
    assert.ok(await input.isVisible(), 'Leave the editor open for correction');
    assert.deepEqual(await page.evaluate(() => db), before);
    assert.deepEqual(await data(), before);
    await input.fill(previous);
  }
  const assertFit = async () =>
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'Unexpected horizontal scroll'
    );
  const site = 'http://localhost:34861/';
  const waitForLaunch = (tab) => tab.locator('#launch').waitFor({ state: 'detached' });
  await page.addInitScript(() => {
    document.addEventListener('animationstart', ({ target }) => {
      if (target.id !== 'launch') return;
      window.launchTitle = target.querySelector('strong').textContent;
      const exit = target.getAnimations()[0].effect;
      const settle = target.querySelector('svg').getAnimations()[0].effect;
      const end = exit.getComputedTiming().endTime;
      const fadeStart = end * exit.getKeyframes().at(-2).computedOffset;
      window.launchTiming = [
        Math.round(fadeStart - settle.getComputedTiming().endTime),
        Math.round(end - fadeStart),
      ];
    });
  });
  await page.goto(site + '#error=access_denied&error_code=otp_expired');
  await page.waitForFunction(() => window.launchTitle === 'LockedIn');
  await waitForLaunch(page);
  assert.deepEqual(await page.evaluate(() => window.launchTiming), [400, 350]);
  await page.getByText('Link unavailable').waitFor();
  assert.equal(page.url(), site);
  await page.goto(site + '?test=expired#type=invite&access_token=expired');
  await page.getByText('Could not verify this link').waitFor();
  await page.goto(site + '#invite=mock-hash');
  await waitForLaunch(page);
  await page.getByText('You’re invited.').waitFor();
  assert.equal(page.url(), site);
  assert.deepEqual(verifications, []);
  await click('Continue');
  await page.getByText('Welcome to LockedIn').waitFor();
  assert.deepEqual(verifications, [{ type: 'invite', token_hash: 'mock-hash' }]);
  await page.getByText('guest@example.org').waitFor();
  assert.equal(page.url(), site);
  assert.ok(await page.locator('#app').isHidden());
  await page.getByLabel('New password').fill('demo-password');
  await page.getByLabel('Confirm password').fill('another-password');
  await click('Set password');
  await page.getByText(/Passwords don’t match/).waitFor();
  assert.deepEqual(linkRequests, ['GET']);
  await page.getByLabel('Confirm password').fill('demo-password');
  await click('Set password');
  await page.getByText('Password saved').waitFor();
  assert.deepEqual(linkRequests, ['GET', 'PUT']);
  assert.equal(row, null);
  assert.equal(await page.evaluate(() => localStorage.length), 0);
  await page.goto(site + '?test=reuse#invite=mock-hash');
  await waitForLaunch(page);
  await click('Continue');
  await page.getByText('Invitation unavailable').waitFor();
  await click('Return to LockedIn');
  await checkLongPress(page.locator('[name=password]'), true);
  await page.locator('[name=email]').fill('demo@example.org');
  await page.locator('[name=password]').fill('mock');
  failSync = true;
  await click('Sign in');
  await page.locator('#retry-load').waitFor();
  assert.ok(await page.locator('#app').isHidden());
  assert.equal(await page.locator('#first-run').count(), 0);
  failSync = false;
  await click('Try again');
  await page.locator('#first-run').waitFor();
  assert.equal(row.data.setupComplete, false);
  assert.ok(await page.locator('#nav').isHidden());
  assert.ok(await page.locator('#app').isHidden());
  await page.reload();
  await waitForLaunch(page);
  await page.locator('#first-run').waitFor();
  const goal = page.getByLabel('Workouts per week', { exact: true });
  const weightSetup = page.locator('#first-weight');
  assert.equal(await goal.inputValue(), '3');
  assert.equal(await weightSetup.inputValue(), '');
  await page.setViewportSize({ width: 320, height: 568 });
  await assertFit();
  assert.ok(await page.evaluate(() =>
    document.querySelector('#enter-app').getBoundingClientRect().bottom <= innerHeight
  ));
  await goal.fill('1');
  assert.ok(await page.locator('#fewer').isDisabled());
  await goal.fill('99');
  assert.ok(await page.locator('#more').isDisabled());
  await goal.fill('0');
  await click('Continue');
  assert.equal(await goal.getAttribute('aria-invalid'), 'true');
  await goal.fill('3');
  await click('Increase weekly goal');
  assert.equal(await goal.inputValue(), '4');
  await weightSetup.fill('0');
  await click('Continue');
  assert.equal(await weightSetup.getAttribute('aria-invalid'), 'true');
  assert.equal((await data()).setupComplete, false);
  await weightSetup.fill('74,5');
  await click('About Bodyweight');
  await click('Got it');
  assert.equal(await weightSetup.inputValue(), '74,5');
  await page.evaluate(() => window.lockedInCloud.refresh());
  assert.equal(await weightSetup.inputValue(), '74,5');
  await click('Continue');
  await page.getByText('Your routines').waitFor();
  assert.equal(await page.locator('.week-target').innerText(), '0 / 4 workouts');
  assert.ok(await page.getByText('Choose from 44 exercises or add your own.').isVisible());
  assert.deepEqual((await data()).body, [{ date: await page.evaluate(() => day()), v: 74.5 }]);
  assert.equal((await data()).setupComplete, true);
  await checkLongPress(page.locator('header img'), false);
  await page.getByText('Create your first routine').waitFor();
  assert.equal(await page.locator('.routine').count(), 0);
  await page.setViewportSize({ width: 320, height: 568 });
  await assertFit();
  assert.ok(await page.evaluate(() =>
    document.querySelector('.empty-workout').getBoundingClientRect().bottom <=
      document.querySelector('#nav').getBoundingClientRect().top
  ));
  await page.setViewportSize({ width: 375, height: 760 });
  await page.locator('#app h1').dblclick({ position: { x: 16, y: 16 } });
  assert.equal(await page.evaluate(() => getSelection().toString()), '');
  assert.deepEqual(
    await page.evaluate(() => [
      friendlyDate('2026-01-01', '2026-01-01'),
      friendlyDate('2025-12-31', '2026-01-01'),
      friendlyDate('2026-03-27', '2026-03-30'),
      friendlyDate('2026-12-16', '2026-12-22'),
      friendlyDate('2026-12-15', '2026-12-22'),
      friendlyDate('2025-11-15', '2026-12-22'),
    ]),
    ['Today', 'Yesterday', '3 days ago', '6 days ago', '15 Dec', '15 Nov 2025']
  );
  await page.waitForFunction(() =>
    document.querySelector('#sync-status').textContent.includes('Synced')
  );
  // Restore a former profile as a standalone exercise, retaining its original ID.
  assert.equal(row.data.exercises.length, 44);
  assert.deepEqual(row.data.routines, []);
  assert.deepEqual(row.data.workouts, []);
  assert.deepEqual(row.data, await data());
  // A second device should recognize both a completed setup and a pre-setup empty account.
  const savedAccount = row;
  const emptyAccount = { data: await page.evaluate(() => initial()), updated_at: savedAccount.updated_at };
  for (const account of [savedAccount, emptyAccount]) {
    row = account;
    const second = await browser.newPage({ serviceWorkers: 'block' });
    second.setDefaultTimeout(4000);
    await second.route('**/*', serve);
    await second.goto(site);
    await waitForLaunch(second);
    await second.fill('[name=email]', 'demo@example.org');
    await second.fill('[name=password]', 'mock');
    await second.getByRole('button', { name: 'Sign in' }).click();
    await second.waitForSelector('.first-routine');
    assert.equal(await second.locator('#first-run').count(), 0);
    assert.deepEqual(await second.evaluate(() => db), account.data);
    assert.equal(row, account);
    await second.close();
  }
  row = savedAccount;
  const legacy = structuredClone(emptyAccount.data);
  const additions = legacy.exercises.slice(20);
  legacy.exercises = structuredClone(require('./legacy-exercises.cjs'));
  legacy.routines = structuredClone(require('./legacy-routines.json'));
  legacy.exercises.push({
    ...legacy.exercises[7],
    id: 'gym-b',
    name: 'Leg press · Gym B',
    machine: 'Seat 4',
    goal: { kg: 55, reps: 12 },
  });
  legacy.routines[1].ids[0] = 'gym-b';
  legacy.exercises.push(...additions);
  legacy.workouts.push({
    id: 'before',
    name: 'Old lower day',
    date: '2025-01-02',
    started: 100,
    duration: 600,
    items: [{ id: 'gym-b', note: 'Original', sets: [{ kg: '40', reps: '12', done: true }] }],
  });
  const trackSounds = () =>
    page.evaluate(() => {
      window.alerts = [];
      window.tones = [];
      const start = OscillatorNode.prototype.start;
      OscillatorNode.prototype.start = function (...args) {
        window.tones.push(Math.round(this.frequency.value));
        return start.apply(this, args);
      };
      Object.defineProperty(navigator, 'vibrate', { value: (pattern) => window.alerts.push(pattern) });
    });
  const { menu, trigger, option, open, pick } = require('./picker.cjs')(page);
  await click('+ Create routine');
  await field('name').fill('Push day');
  const searchDraft = page.getByLabel('Search exercises', { exact: true });
  const draftGroups = page.locator('.routine-chooser .exercise-group:visible');
  assert.equal(await draftGroups.count(), 11);
  assert.deepEqual(await draftGroups.first().locator('.list-item span:first-child').allTextContents(), [
    'Barbell Bench Press', 'Cable Fly', 'Dumbbell Bench Press', 'Incline Dumbbell Press',
    'Incline Machine Press', 'Machine Chest Press', 'Pec Deck Fly', 'Push-ups',
  ]);
  await searchDraft.fill('pull ups');
  assert.deepEqual(await draftGroups.locator('h3').allTextContents(), ['Back']);
  assert.equal(await draftGroups.locator('button:visible').innerText(), 'Pull-ups');
  await searchDraft.fill('');
  await page.getByRole('button', { name: 'Shoulder Press', exact: true }).tap();
  await searchDraft.fill('Low Cable Fly');
  assert.equal(await draftGroups.count(), 0);
  await click('+ Create exercise');
  assert.equal(await field('name').inputValue(), 'Low Cable Fly');
  await page.keyboard.press('Escape');
  assert.equal(await searchDraft.inputValue(), 'Low Cable Fly');
  assert.ok(await page.getByText('Review routine (1)').isVisible());
  await click('+ Create exercise');
  await pick('Primary muscle', 'Chest');
  await click('Create exercise');
  await click('Review routine (2)');
  assert.equal(await page.locator('.routine-total').textContent(), '2 exercises · 6 sets');
  assert.deepEqual(await page.locator('.routine-name').allTextContents(), ['Shoulder Press', 'Low Cable Fly']);
  assert.equal(await field('name').inputValue(), 'Push day');
  assert.deepEqual((await data()).routines, []);
  await click('Save routine');
  assert.equal(await page.innerText('nav [aria-current]'), 'Workout');
  assert.equal(await page.innerText('.routine h2'), 'Push day');
  await checkLongPress(page.locator('.routine .routine-edit').first(), false);
  const firstPlan = await data();
  assert.deepEqual(firstPlan.routines[0].ids, ['e17', firstPlan.exercises.at(-1).id]);
  await click('Edit Push day');
  await click('Delete routine');
  await respond('Delete routine');
  await page.getByText('Create your first routine').waitFor();
  const basic = (await data()).exercises.at(-1);
  assert.equal(basic.name, 'Low Cable Fly');
  assert.deepEqual([basic.kind, basic.sets, basic.min, basic.max, basic.increment], ['weight', 3, 8, 12, 2.5]);
  assert.ok(!Object.hasOwn(basic, 'category'));
  await trackSounds();
  await click('Settings');
  const defaultRest = trigger('Default rest duration');
  const timerSummary = page.locator('#settings-rest summary');
  const timerValue = timerSummary.locator('small');
  assert.equal(await timerValue.innerText(), '2:00');
  assert.ok(await defaultRest.isHidden());
  assert.deepEqual(
    await page.locator('[aria-labelledby="general-title"] > details').evaluateAll((rows) => rows.map((row) => row.id)),
    ['settings-account', 'settings-notifications', 'settings-backups']
  );
  assert.equal(await page.locator('.settings-group details[open]').count(), 0);
  assert.equal(await page.getByRole('switch').count(), 4);
  assert.ok(await page.getByRole('switch', { name: 'Routine rotation' }).isDisabled());
  assert.deepEqual(
    await page.locator('[aria-labelledby="training-title"] > :is(details, .setting-switch)').evaluateAll((rows) =>
      rows.map((row) => row.id || row.querySelector('input').id)
    ),
    ['settings-library', 'settings-routines', 'setting-rotation', 'setting-coach']
  );
  for (const width of [320, 375, 430]) {
    await page.setViewportSize({ width, height: 760 });
    await assertFit();
    const controls = await page
      .locator('.settings-group > .setting-switch input')
      .evaluateAll((inputs) => inputs.map((input) => input.getBoundingClientRect().right));
    assert.ok(controls.every((right) => right === controls[0]));
  }
  await page.setViewportSize({ width: 375, height: 760 });
  await timerSummary.tap();
  for (const name of ['LockedIn Coach', 'Sound and vibration', 'Keep screen awake', 'Completion sounds']) {
    const control = page.getByRole('switch', { name, exact: true });
    const checked = await control.isChecked();
    await click('About ' + name);
    assert.equal(await page.innerText('#notice-title'), name);
    await click('Got it');
    assert.equal(await control.isChecked(), checked);
  }
  assert.equal(await defaultRest.innerText(), '2:00');
  await pick('Default rest duration', 'Custom\u2026');
  await rejectNumber('seconds', '10000000000000000', 'Save duration');
  await field('seconds').fill('75');
  await click('Save duration');
  assert.equal(await defaultRest.innerText(), '1:15');
  assert.equal(await timerValue.innerText(), '1:15');
  await pick('Default rest duration', '2:00');
  async function checkEditorSpacing() {
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [375, 760],
    ]) {
      await page.setViewportSize({ width, height });
      const gaps = await page.locator('#editor').evaluate((editor) => {
        const actions = editor.querySelector('.dialog-actions');
        const save = actions.firstElementChild;
        const initial = save.getBoundingClientRect().bottom;
        if (getComputedStyle(editor).scrollbarWidth !== 'none')
          throw Error('Editor scrollbar is visible');
        editor.scrollTop = editor.scrollHeight;
        if (editor.scrollHeight > editor.clientHeight && !editor.scrollTop)
          throw Error('Editor cannot scroll');
        const last = actions.previousElementSibling.getBoundingClientRect();
        const button = save.getBoundingClientRect();
        const bottom = editor.getBoundingClientRect().bottom - editor.clientTop;
        editor.scrollTop = 0;
        return [
          button.top - last.bottom,
          bottom - actions.lastElementChild.getBoundingClientRect().bottom,
          button.bottom - initial,
        ];
      });
      if (await page.locator('.routine-review, .routine-chooser').count()) {
        const box = await page.locator('#editor').boundingBox();
        assert.ok(box.x > 0 && box.y > 0 && box.width < width && box.height < height);
      }
      assert.ok(
        Math.abs(gaps[0] - 12) <= 1 && Math.abs(gaps[1] - 12) <= 1 && Math.abs(gaps[2]) <= 1,
        'Editor footer gaps and movement at ' + width + 'px: ' + gaps
      );
    }
  }
  const library = page.locator('#settings-library summary');
  const librarySearch = page.getByLabel('Search library');
  const libraryResults = page.locator('#settings-library .choices button:visible');
  const muscleFilter = trigger('Filter by muscle');
  const routines = page.locator('#settings-routines summary');
  assert.ok(await librarySearch.isHidden());
  assert.ok(await page.getByText('+ Routine', { exact: true }).isHidden());
  await library.click();
  assert.equal(await muscleFilter.innerText(), 'All muscles');
  for (const width of [320, 390, 375]) {
    await page.setViewportSize({ width, height: 760 });
    // Read both positions in one frame so scrolling can't shift one measurement.
    const [box, filter] = await librarySearch.or(muscleFilter).evaluateAll((controls) =>
      controls.map((control) => control.getBoundingClientRect().toJSON())
    );
    assert.equal(box.y, filter.y);
    assert.ok(box.x + box.width < filter.x && filter.x + filter.width <= width);
  }
  await open('Filter by muscle');
  const options = await menu.locator('button').allTextContents();
  const used = new Set((await data()).exercises.map((e) => e.muscle));
  assert.deepEqual(options, ['All muscles', 'Upper body', 'Lower body', ...[...used].sort()]);
  await page.keyboard.press('Escape');
  await librarySearch.fill('no matching exercise');
  assert.equal(await libraryResults.count(), 0);
  assert.ok(await page.locator('#settings-library .choices [role=status]').isVisible());
  await librarySearch.fill('  PrEsS  ');
  await pick('Filter by muscle', 'Chest');
  assert.equal(await libraryResults.count(), 5);
  assert.equal(await libraryResults.filter({ hasText: /bench press/i }).count(), 2);
  await pick('Filter by muscle', 'Lower body');
  assert.match(await libraryResults.innerText(), /^Leg Press$/);
  await pick('Filter by muscle', 'Upper body');
  assert.equal(await libraryResults.count(), 7);
  await pick('Filter by muscle', 'All muscles');
  assert.equal(await libraryResults.count(), 8);
  await librarySearch.fill('');
  await click('+ Exercise');
  await checkEditorSpacing();
  assert.equal(await field('restMode').inputValue(), 'default');
  const primaryMuscle = field('muscle');
  assert.equal(await primaryMuscle.inputValue(), '');
  assert.ok(await primaryMuscle.evaluate((el) => el.validity.valueMissing));
  await field('name').fill('Wrist curl');
  await checkLongPress(page.locator('#editor-title'), false);
  await checkLongPress(field('name'), true);
  const primary = trigger('Primary muscle');
  const touch = await page.context().newCDPSession(page);
  await click('Create exercise');
  assert.equal(await primary.getAttribute('aria-invalid'), 'true');
  const dropdown = await open('Primary muscle');
  const anchor = await primary.boundingBox();
  assert.ok(dropdown.y > anchor.y + anchor.height);
  assert.equal(dropdown.width, anchor.width);
  await page.touchscreen.tap(2, 2);
  assert.ok(await menu.isHidden());
  assert.equal(await primaryMuscle.inputValue(), '');
  assert.equal(await field('name').inputValue(), 'Wrist curl');
  for (const muscle of ['Abs', 'Back', 'Abs', 'Forearms']) {
    await pick('Primary muscle', muscle);
    assert.equal(await primary.innerText(), muscle);
    assert.equal(await primaryMuscle.inputValue(), muscle);
    assert.equal(await primary.getAttribute('aria-expanded'), 'false');
  }
  await primary.press('Enter');
  assert.equal(await option('Forearms').getAttribute('aria-pressed'), 'true');
  const portrait = page.viewportSize();
  await page.setViewportSize({ width: 680, height: 320 });
  await page.waitForFunction(() => {
    const field = document.querySelector('.picker-trigger[aria-expanded=true]').getBoundingClientRect();
    const list = document.querySelector('#choice-picker').getBoundingClientRect();
    return list.top >= 0 && list.bottom < field.top && field.top - list.bottom <= 8;
  });
  const flipped = await menu.boundingBox();
  const selected = await option('Forearms').boundingBox();
  assert.ok(selected.y >= flipped.y && selected.y + selected.height <= flipped.y + flipped.height);
  await page.setViewportSize(portrait);
  await page.keyboard.press('Home');
  assert.ok(await option('Abs').evaluate((el) => el === document.activeElement));
  await page.keyboard.press('Escape');
  assert.ok(await menu.isHidden());
  assert.equal(await primary.innerText(), 'Forearms');
  assert.ok(await primary.evaluate((el) => el.matches(':focus-visible')));
  const advanced = page.locator('#editor .exercise-options summary');
  assert.equal(await field('category').count(), 0);
  assert.equal(await trigger('Exercise type').innerText(), 'Weighted');
  assert.ok(await field('machine').isHidden());
  assert.ok(await field('increment').isHidden());
  await advanced.click();
  await click('About Weight step');
  assert.match(await page.innerText('#notice-message'), /Coach/);
  await page.keyboard.press('Escape');
  assert.ok(await field('machine').isVisible());
  assert.equal(await field('increment').inputValue(), '2.5');
  assert.ok(await field('bodyPercent').isHidden());
  await pick('Exercise type', 'Bodyweight');
  assert.ok(await field('bodyPercent').isVisible());
  assert.equal(await field('bodyPercent').inputValue(), '100');
  await pick('Exercise type', 'Timed exercise');
  assert.ok(await field('bodyPercent').isHidden());
  assert.ok(await field('increment').isHidden());
  assert.equal(await field('min').inputValue(), '30');
  await pick('Exercise type', 'Weighted');
  assert.equal(await field('min').inputValue(), '8');
  const secondary = trigger('Secondary muscles');
  assert.equal(await secondary.innerText(), 'Add a muscle');
  await secondary.tap();
  assert.equal(await option('Add a muscle').count(), 0);
  assert.ok(await option('Forearms').isDisabled());
  await page.touchscreen.tap(2, 2);
  assert.ok(await menu.isHidden());
  assert.equal(await field('share').count(), 0);
  await pick('Secondary muscles', 'Biceps');
  assert.equal(await secondary.innerText(), 'Add a muscle');
  await secondary.tap();
  assert.ok(await option('Biceps').isDisabled());
  await option('Traps').tap();
  await pick('Secondary muscles', 'Core');
  assert.ok(await secondary.isHidden());
  await page.getByRole('button', { name: 'Remove Traps' }).tap();
  assert.ok(await secondary.isVisible());
  assert.ok(await menu.isHidden());
  await page.getByRole('button', { name: 'Remove Core' }).tap();
  await page.getByRole('button', { name: 'Remove Biceps' }).tap();
  assert.ok(await menu.isHidden());
  assert.equal(await field('secondary').count(), 0);
  await pick('Secondary muscles', 'Biceps');
  await click('Create exercise');
  assert.equal((await data()).exercises.at(-1).muscle, 'Forearms');
  await librarySearch.fill('Wrist curl');
  await pick('Filter by muscle', 'Biceps');
  assert.equal(await libraryResults.count(), 0, 'Secondary muscles do not match the filter');
  await pick('Filter by muscle', 'Forearms');
  await libraryResults.click();
  assert.equal(await primaryMuscle.inputValue(), 'Forearms');
  await advanced.click();
  assert.ok(await page.getByRole('button', { name: 'Remove Biceps' }).isVisible());
  const beforeDeletion = await data();
  await page.evaluate(() => {
    const open = indexedDB.open.bind(indexedDB);
    indexedDB.open = (name, ...args) => {
      if (name !== 'lockedin-history') return open(name, ...args);
      delete indexedDB.open;
      throw Error('Automatic backups unavailable');
    };
  });
  await click('Delete exercise');
  await respond('Delete exercise');
  await page.getByText('Delete without a backup?', { exact: true }).waitFor();
  await respond('Cancel');
  assert.deepEqual(await page.evaluate(() => db), beforeDeletion);
  assert.deepEqual(await data(), beforeDeletion);
  await click('Delete exercise');
  await respond('Delete exercise');
  await page.locator('#editor').waitFor({ state: 'hidden' });
  assert.deepEqual(await page.evaluate(async () => (await copiesFor(archiveOwner()))[0].data), beforeDeletion);
  assert.equal(await muscleFilter.innerText(), 'All muscles');
  await open('Filter by muscle');
  assert.equal(await option('Forearms').count(), 0);
  await page.keyboard.press('Escape');
  await librarySearch.fill('seated cable row');
  await libraryResults.click();
  assert.equal(await field('restMode').inputValue(), 'default');
  assert.equal(await primaryMuscle.inputValue(), 'Back');
  await advanced.click();
  await pick('Rest duration', 'Custom');
  await checkEditorSpacing();
  await click('Save exercise');
  await pick('Default rest duration', '3:00');
  assert.deepEqual(
    await page.evaluate(() => [restSeconds(ex('e0')), restSeconds(ex('e1'))]),
    [180, 120]
  );
  await page.locator('.choices button:visible').click();
  await advanced.click();
  await pick('Rest duration', 'Default (3:00)');
  await click('Save exercise');
  assert.equal(await page.evaluate(() => restSeconds(ex('e1'))), 180);
  await page.locator('.choices button:visible').click();
  await advanced.click();
  await pick('Rest duration', 'Custom');
  // Let the weight field finish positioning its caret before replacing the value.
  await field('increment').focus();
  await field('increment').evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
  await field('increment').fill('1,25');
  await rejectNumber('min', '3.00000001', 'Save exercise');
  await rejectNumber('max', '10000000000000000', 'Save exercise');
  await rejectNumber('rest', '10000000000000000', 'Save exercise');
  await rejectNumber('sets', '3.00000001', 'Save exercise');
  await field('sets').fill('2');
  await field('rest').fill('5');
  await click('Save exercise');
  await routines.click();
  assert.ok(await page.getByLabel('Search library').isVisible());
  await library.click();
  assert.ok(await page.getByLabel('Search library').isHidden());
  await click('+ Routine');
  await checkEditorSpacing();
  await field('name').fill('Upper A');
  assert.ok(await page.getByRole('button', { name: 'Review routine' }).isDisabled());
  const names = () => page.locator('.routine-name').allTextContents();
  const choice = (name) => page.locator('.routine-chooser .list-item').filter({ hasText: new RegExp('^\\s*' + name) });
  const routineSearch = page.getByLabel('Search exercises', { exact: true });
  await routineSearch.fill('row');
  await choice('Seated Cable Row').tap();
  await pick('Filter exercises by muscle', 'Chest');
  assert.ok(await page.locator('.routine-chooser [role=status]').isVisible());
  await routineSearch.fill('');
  await choice('Pec Deck Fly').tap();
  await pick('Filter exercises by muscle', 'All muscles');
  await choice('Pull-ups').tap();
  await choice('Lateral Raises').tap();
  await choice('Pull-ups').tap();
  assert.equal(await choice('Lateral Raises').locator('.choice-number').innerText(), '3');
  await click('Review routine (3)');
  assert.deepEqual(await names(), ['Seated Cable Row', 'Pec Deck Fly', 'Lateral Raises']);
  await click('+ Add exercises');
  assert.equal(await choice('Pec Deck Fly').locator('.choice-number').innerText(), '2');
  await choice('Pull-ups').tap();
  assert.equal(await choice('Pull-ups').locator('.choice-number').innerText(), '4');
  await click('Review routine (4)');
  assert.deepEqual(await names(), ['Seated Cable Row', 'Pec Deck Fly', 'Lateral Raises', 'Pull-ups']);
  await click('Back to exercises');
  await choice('Pull-ups').tap();
  await click('Review routine (3)');
  await click('+ Add exercises');
  await choice('Pull-ups').tap();
  await page.keyboard.press('Escape');
  assert.equal(await field('name').inputValue(), 'Upper A');
  assert.equal((await names()).length, 3);
  await click('+ Add exercises');
  await click('Close');
  assert.equal(await librarySearch.inputValue(), 'seated cable row');
  const more = (name) => page.getByRole('button', { name: 'Options for ' + name, exact: true });
  assert.equal(await page.locator('.routine-more:visible').count(), 3);
  assert.equal(await page.locator('.routine-order [role=switch]').count(), 0);
  await more('Seated Cable Row').tap();
  assert.deepEqual(await menu.locator('button').allTextContents(), [
    'Remove from routine',
  ]);
  await page.touchscreen.tap(2, 2);
  assert.ok(await menu.isHidden());
  await more('Lateral Raises').tap();
  await option('Superset with Pec Deck Fly').tap();
  const summaries = page.locator('.routine-order .plan-summary:visible');
  assert.equal(await summaries.innerText(), 'Superset with Pec Deck Fly');
  await more('Pec Deck Fly').tap();
  await option('Remove from routine').tap();
  assert.equal(await summaries.count(), 0, 'Removing a partner must not create another pair');
  await more('Lateral Raises').tap();
  await option('Superset with Seated Cable Row').tap();
  const grip = page.getByRole('button', { name: 'Reorder Lateral Raises' });
  const handle = await grip.boundingBox();
  const x = handle.x + handle.width / 2;
  const y = handle.y + handle.height / 2;
  async function dragUp(end) {
    for (const [type, dy] of [
      ['touchStart', 0],
      ['touchMove', -12],
      ['touchMove', -58],
      [end, 0],
    ]) {
      await touch.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === end ? [] : [{ x, y: y + dy }],
      });
    }
  }
  await dragUp('touchCancel');
  assert.deepEqual(await names(), ['Seated Cable Row', 'Lateral Raises']);
  assert.equal(await summaries.innerText(), 'Superset with Seated Cable Row');
  await dragUp('touchEnd');
  assert.deepEqual(await names(), ['Lateral Raises', 'Seated Cable Row']);
  assert.ok(await menu.isHidden());
  assert.equal(await summaries.count(), 0);
  await grip.tap();
  await option('Move down').tap();
  assert.deepEqual(await names(), ['Seated Cable Row', 'Lateral Raises']);
  await grip.press('ArrowUp');
  assert.deepEqual(await names(), ['Lateral Raises', 'Seated Cable Row']);
  await more('Seated Cable Row').press('Enter');
  assert.ok(await option('Superset with Lateral Raises').isVisible());
  await page.keyboard.press('Escape');
  assert.ok(await more('Seated Cable Row').evaluate((el) => el === document.activeElement));
  await click('Save routine');
  assert.deepEqual((await data()).routines.at(-1).ids, ['e4', 'e1']);
  assert.deepEqual((await data()).routines.at(-1).groups, {});
  await page.locator('#settings-routines .list-item').filter({ hasText: 'Upper A' }).click();
  await checkEditorSpacing();
  await click('Close');
  await click('Statistics');
  async function swipeUp(x) {
    for (const [type, y] of [
      ['touchStart', 410],
      ['touchMove', 350],
      ['touchMove', 280],
      ['touchEnd', 0],
    ]) {
      await touch.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
      });
    }
    await page.waitForTimeout(300);
  }
  await click('+ Goal');
  const backgroundY = await page.evaluate(() => window.scrollY);
  await swipeUp(3);
  assert.equal(await page.evaluate(() => window.scrollY), backgroundY, 'Goal backdrop scrolled');
  await click('Close');
  await swipeUp(3);
  await page.waitForFunction((y) => window.scrollY > y, backgroundY);
  await click('+ Goal');
  await pick('Exercise', 'Seated Cable Row');
  await field('kg').fill('7,5');
  await click('About Training goals');
  assert.match(await page.innerText('#notice-message'), /same working set/);
  await click('Got it');
  assert.equal(await field('kg').inputValue(), '7,5');
  await rejectNumber('reps', '10000000000000000', 'Save goal');
  await field('reps').fill('9');
  await click('Save goal');
  await page.getByText('Log a working set to see your progress.').waitFor();
  await click('Body');
  await page.locator('[name=weight]').fill('72,1');
  await click('Save measurements');
  assert.ok(await page.locator('[name=arm]').isHidden());
  await page.locator('#app .optional-fields summary').click();
  await page.locator('[name=arm]').fill('32,5');
  await click('Save measurements');
  await pick('Measurement', 'Arm');
  await page.locator('.progress-chart').waitFor();
  assert.equal(await page.getByRole('button', { name: 'Expand chart' }).count(), 0);
  assert.equal((await data()).measurements[0].v, 32.5);
  assert.equal((await data()).body.at(-1).v, 72.1);
  await click('Workout');
  await page.locator('.routine:has-text("Upper A") .primary').click();
  const workoutClock = page.locator('header #workout-clock');
  assert.ok(await workoutClock.isVisible());
  assert.match(await workoutClock.innerText(), /^\d+:\d{2}$/);
  const initialSession = (await data()).active;
  const undo = page.locator('.workout-heading .undo-action');
  assert.ok((await undo.isVisible()) && (await undo.isDisabled()));
  assert.ok(await page.locator('#home-date').isHidden());
  assert.equal(await page.locator('#session-totals').innerText(), '0 working sets · 0 kg');
  const firstSet = page.locator('.current .set-completion').first();
  const beforeEdit = await firstSet.boundingBox();
  await click('Increase reps for set 1');
  assert.ok(await undo.isEnabled());
  assert.equal(await undo.getAttribute('aria-label'), 'Undo set edit');
  assert.deepEqual(await firstSet.boundingBox(), beforeEdit);
  await undo.click();
  assert.deepEqual((await data()).active, initialSession);
  assert.equal(await page.getByLabel('Workout name').count(), 0);
  await click('Details');
  const details = page.getByRole('dialog', { name: 'Session details' });
  assert.equal(await details.getByLabel('Workout name').inputValue(), initialSession.name);
  assert.equal(await details.getByLabel('Workout date').inputValue(), initialSession.date);
  for (const width of [320, 375, 390, 430]) {
    await page.setViewportSize({ width, height: 760 });
    await assertFit();
    assert.ok(await details.evaluate((el) => el.scrollWidth <= el.clientWidth));
  }
  await details.getByLabel('Workout name').fill('Draft');
  await page.touchscreen.tap(2, 2);
  assert.ok(await details.isHidden());
  assert.deepEqual((await data()).active, initialSession);
  await click('Details');
  const yesterday = await page.evaluate(() => shiftDate(day(), -1));
  await details.getByRole('checkbox', { name: 'Deload workout' }).check();
  await details.getByLabel('Workout name').fill('Morning workout');
  await details.getByLabel('Workout date').fill(yesterday);
  await click('About Deload workout');
  assert.match(await page.innerText('#notice-message'), /only to this workout/);
  await click('Got it');
  assert.ok(await details.getByRole('checkbox', { name: 'Deload workout' }).isChecked());
  assert.deepEqual((await data()).active, initialSession);
  await click('Save details');
  assert.equal(await page.locator('#app h1').innerText(), 'Morning workout');
  assert.deepEqual((await data()).active, { ...initialSession, deload: true, name: 'Morning workout', date: yesterday });
  await page.getByRole('button', { name: /Undo session details/ }).click();
  assert.deepEqual((await data()).active, initialSession);
  assert.ok(await undo.isDisabled());
  await click('Swap');
  assert.equal(await page.locator('.swap-scope').count(), 0);
  await page.getByLabel('Search exercises').fill('Chest');
  assert.ok(await page.locator('#editor .list-item').filter({ hasText: 'Pec Deck Fly' }).isVisible());
  await page.getByLabel('Search exercises').fill('Pec Deck Fly');
  await page.locator('dialog .list-item:visible').click();
  assert.equal((await data()).active.items[0].id, 'e3');
  assert.equal((await data()).routines.at(-1).ids[0], 'e4');
  await page.locator('.card-title').last().click();
  assert.equal(await page.getByText('+ Warm-up', { exact: true }).count(), 0);
  await click('Set 1 options');
  const tag = (name) => page.locator('.set-types label').filter({ hasText: name }).click();
  await click('Insert warm-up before working sets');
  assert.deepEqual(
    await page
      .locator('.set-options')
      .evaluateAll((nodes) => nodes.map((n) => n.firstChild.textContent.trim())),
    ['W', '1', '2']
  );
  await page.getByLabel('Set 1 weight').fill('3,5');
  await click('Complete set 1');
  const timer = (await data()).timer;
  assert.equal(timer.end - timer.started, 5000);
  await click('+30s');
  await click('−15s');
  assert.equal((await data()).timer.end, timer.end + 15000);
  await click('−15s');
  await click('−15s');
  assert.ok(await page.locator('#shorten-rest').isHidden());
  assert.ok(await page.locator('#rest-progress').isHidden());
  assert.ok(await page.locator('#timer .rest-check').isVisible());
  await page.getByText(/^Extra rest \+0:0[1-9]$/).waitFor();
  await page.evaluate(() => {
    updateTimer();
    updateTimer();
  });
  assert.equal(await page.evaluate(() => window.alerts.length), 1);
  await page.setViewportSize({ width: 320, height: 760 });
  await assertFit();
  assert.ok(await page.locator('#timer').evaluate((el) => el.scrollWidth <= el.clientWidth));
  await click('+30s');
  assert.ok(await page.getByRole('button', { name: '−15s' }).isVisible());
  assert.ok(await page.locator('#rest-progress').isVisible());
  assert.ok(await page.locator('#timer .rest-check').isHidden());
  assert.ok(await page.locator('#timer').getByRole('timer').isVisible());
  assert.ok(
    await page.locator('#timer').evaluate((bar) => {
      const buttons = [...bar.querySelectorAll('button')];
      return (
        bar.scrollWidth <= bar.clientWidth &&
        buttons.every((button) => button.offsetWidth >= 44 && button.offsetHeight >= 44)
      );
    })
  );
  assert.equal(await page.locator('#rest-progress').evaluate((ring) => ring.getAnimations().length), 1);
  const restarted = (await data()).timer;
  assert.equal(restarted.end - restarted.started, 30000);
  await click('−15s');
  await click('−15s');
  await page.locator('#timer.extra').waitFor();
  await page.setViewportSize({ width: 430, height: 760 });
  const weight = page.getByLabel('Set 2 weight');
  await checkLongPress(weight, true);
  await weight.fill('6,25');
  await weight.blur();
  await weight.evaluate(async (input) => {
    input.focus();
    input.select();
    await new Promise((resolve) => requestAnimationFrame(resolve));
  });
  assert.deepEqual(await weight.evaluate((input) => [input.selectionStart, input.selectionEnd]), [0, 4]);
  await weight.blur();
  await weight.tap({ position: { x: 4, y: 20 } });
  await page.waitForFunction(() => {
    const input = document.activeElement;
    return input.value === '6,25' && input.selectionStart === 4 && input.selectionEnd === 4;
  });
  await page.getByLabel('Increase weight by 1.25 kg').nth(1).click();
  await click('Set 2 options');
  assert.equal(await field('rir').count(), 0);
  await tag('Failure');
  await click('Apply');
  await click('Complete set 2');
  assert.ok(await page.locator('#timer:not(.extra)').isVisible());
  const nextRest = (await data()).timer;
  assert.equal(nextRest.end - nextRest.started, 5000);
  await click('Set 3 options');
  await click('Remove set');
  await click('Undo removed set');
  await click('Set 3 options');
  await tag('Drop set');
  await click('Apply');
  assert.deepEqual(
    await page
      .locator('.set-options')
      .evaluateAll((nodes) => nodes.map((n) => n.firstChild.textContent.trim())),
    ['W', 'F', 'D']
  );
  await page.getByLabel('Set 3 weight').fill('7.5');
  await click('Notes');
  const notes = page.getByRole('textbox', { name: 'Exercise notes', exact: true });
  assert.equal(await notes.getAttribute('placeholder'), 'Add a note…');
  await checkLongPress(notes, true);
  await notes.fill('test note');
  await notes.press('ControlOrMeta+a');
  assert.deepEqual(await notes.evaluate((el) => [el.selectionStart, el.selectionEnd]), [0, 9]);
  await notes.blur();
  for (const width of [320, 375, 390, 430]) {
    await page.setViewportSize({ width, height: 812 });
    await assertFit();
    const clockBox = await workoutClock.boundingBox();
    const detailsBox = await page.locator('.session-details').boundingBox();
    const headingBox = await page.locator('.workout-heading').boundingBox();
    assert.ok(clockBox.y + clockBox.height <= headingBox.y);
    assert.equal(clockBox.x + clockBox.width, headingBox.x + headingBox.width);
    assert.equal(detailsBox.x + detailsBox.width, headingBox.x + headingBox.width);
    if (process.env.SHOTS)
      await page.screenshot({
        path: path.join(process.env.SHOTS, 'workout' + width + '.png'),
        fullPage: true,
      });
  }
  const completionNotes = () => page.evaluate(() => window.tones.filter((hz) => hz !== 880));
  assert.deepEqual(await completionNotes(), []);
  await click('Complete set 3');
  assert.deepEqual(await completionNotes(), [659]);
  assert.match(await page.locator('.current .card-title').innerText(), /Pec Deck Fly/);
  await page.locator('.exercise-body[inert]').waitFor({ state: 'detached' });
  assert.equal(await page.locator('.exercise-body').count(), 1);
  await click('+30s');
  await click('Dismiss');
  await page.evaluate(() => {
    window.PushManager = class {};
    window.Notification = { permission: 'default' };
  });
  await click('Finish workout');
  await respond('Save workout');
  await page.getByText('Workout complete').waitFor();
  const offer = page.getByRole('switch', { name: 'Workout reminders' });
  assert.ok(await offer.isVisible());
  assert.match(await page.innerText('.reminder-offer'), /Get occasional reminders to get back on track if you haven't logged a workout in a while/);
  assert.ok(!(await offer.isChecked()));
  assert.equal(workoutSettings.length, 0);
  assert.ok(await workoutClock.isHidden());
  assert.deepEqual(await completionNotes(), [659, 523, 784]);
  assert.match(await page.locator('.summary').innerText(), /120 kg/);
  assert.equal(await page.locator('.summary-records').count(), 0);
  const first = (await data()).workouts[0];
  assert.equal(first.items[0].sets[1].tag, 'failure');
  assert.equal(first.items[0].sets[2].tag, 'drop');
  assert.equal(first.items[0].sets[1].rir, 0);
  assert.match(await page.locator('#app').textContent(), /Failure.*Drop set/s);
  assert.ok(await page.evaluate(() => validBackup(db)));
  assert.equal(first.items[0].sets[0].warmup, true);
  await click('Done');
  await click('Statistics');
  await click('Overview');
  const goalLine = page.locator('.goal-line');
  assert.match(await goalLine.innerText(), /8 \/ 9 reps/);
  await click('Exercise');
  const picker = page.locator('#progress-choice');
  const mobileSize = page.viewportSize();
  for (const size of [{ width: 1440, height: 900 }, mobileSize]) {
    await page.setViewportSize(size);
    const icon = await picker.locator('svg').boundingBox();
    assert.deepEqual([icon.width, icon.height], [18, 18]);
    assert.ok((await picker.boundingBox()).height <= 48);
  }
  await picker.click();
  const search = page.getByRole('searchbox', { name: 'Search exercises' });
  const muscle = page
    .locator('dialog .list-item')
    .filter({ hasText: 'Overhead Triceps Extension' })
    .locator('..').locator('.muscle-heading');
  for (const width of [320, 390, 430]) {
    await page.setViewportSize({ ...mobileSize, width });
    assert.equal(
      await muscle.evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return range.getClientRects().length;
      }),
      1
    );
  }
  await page.setViewportSize(mobileSize);
  await search.fill('no such exercise');
  await page.getByText('No matching exercises.').waitFor();
  await search.fill('RoW');
  await page.getByRole('button', { name: /Seated Cable Row/ }).click();
  assert.equal(await picker.innerText(), 'Seated Cable Row');
  assert.doesNotMatch(await page.innerText('#app'), /Failure sets in period|Failure rate/i);
  assert.match(await goalLine.innerText(), /8 \/ 9 reps/);
  await assertFit();
  await click('Settings');
  await page.getByRole('switch', { name: 'Completion sounds', exact: true }).uncheck();
  await click('Workout');
  await page.locator('.routine:has-text("Upper A") .primary').click();
  await page.locator('.card-title').last().click();
  await page.locator('.exercise-body[inert]').waitFor({ state: 'detached' });
  assert.equal(await page.getByLabel('Set 1 weight').inputValue(), '7.5');
  const lastColumn = page.locator('.current .sets > small');
  assert.match(await lastColumn.first().textContent(), /7[.,]5 × 8 F/);
  assert.equal(await lastColumn.locator('strong.failure').count(), 1);
  await page.getByLabel('Set 1 reps').fill('9');
  await click('Complete set 1');
  await click('Complete set 2');
  await click('Finish workout');
  await respond('Save workout');
  await page.getByText('+1 rep at the same weight').waitFor();
  await page.getByText('Goals reached').waitFor();
  assert.deepEqual(await completionNotes(), [659, 523, 784]);
  const personalRecords = page.locator('.summary-records');
  assert.equal(await personalRecords.locator('h2').innerText(), '3 personal records');
  assert.equal(await personalRecords.locator('details[open] summary').innerText(), 'Seated Cable Row');
  assert.equal(await personalRecords.locator('.best-row:visible').count(), 3);
  if (process.env.SHOTS)
    await page.screenshot({ path: path.join(process.env.SHOTS, 'summary.png'), fullPage: true });
  await click('Statistics');
  await click('Overview');
  await page.getByText('Reached ✓').waitFor();
  assert.equal(await page.getByText('Recent records', { exact: true }).count(), 0);
  assert.equal(await page.locator('.personal-bests').count(), 1);
  await click('View all records');
  await page.getByText('All-time personal bests').waitFor();
  await click('Show recent');
  const bests = page.locator('.personal-bests details').filter({ hasText: 'Seated Cable Row' });
  await bests.locator('summary .record-badge').waitFor();
  await bests.locator('summary').click();
  assert.equal(await bests.locator('time').count(), 4);
  assert.match(await bests.innerText(), /9 reps/);
  assert.equal(await bests.locator('.best-row .record-badge').count(), 3);
  await assertFit();
  if (process.env.SHOTS)
    await page.screenshot({ path: path.join(process.env.SHOTS, 'overview.png'), fullPage: true });
  await click('Exercise');
  await trigger('Period').press('Enter');
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  assert.equal(await trigger('Period').innerText(), 'All time');
  assert.ok(await trigger('Period').evaluate((el) => el === document.activeElement));
  await pick('Metric', 'Estimated 1RM');
  const info = page.getByRole('button', { name: 'About Estimated 1RM' });
  assert.equal((await info.locator('svg').boundingBox()).width, 14);
  assert.ok((await info.boundingBox()).width >= 34);
  await click('About Estimated 1RM');
  assert.match(await page.innerText('#notice-message'), /one-rep max/);
  await click('Got it');
  await pick('Metric', '1RM / bodyweight');
  await click('About Relative strength');
  assert.match(await page.innerText('#notice-message'), /divided by your bodyweight/);
  await click('Got it');
  await pick('Metric', 'Max reps');
  await pick('Metric', 'Total reps');
  await picker.click();
  await search.fill('back');
  await page.getByRole('button', { name: /Pull-ups/ }).click();
  assert.equal(await trigger('Period').innerText(), 'All time');
  assert.equal(await trigger('Metric').innerText(), 'Total reps');
  await picker.click();
  await page.getByRole('button', { name: /Seated Cable Row/ }).click();
  assert.equal(await page.innerText('.chart-value'), '17 reps');
  await assertFit();
  await click('Settings');
  if (process.env.SHOTS)
    await page.screenshot({ path: path.join(process.env.SHOTS, 'settings.png'), fullPage: true });
  assert.ok(await page.locator('#sync-now').isHidden());
  const badge = page.locator('#sync-status');
  const statusColor = () =>
    page.locator('.cloud-status').evaluate((el) => getComputedStyle(el, '::before').backgroundColor);
  assert.ok(await badge.isHidden());
  await page.context().setOffline(true);
  await badge.filter({ hasText: 'Offline' }).click();
  assert.equal(await page.locator('#account-state').innerText(), 'Offline');
  assert.equal(await statusColor(), 'rgb(255, 188, 116)');
  assert.ok(await page.locator('#sync-now').isDisabled());
  failSync = true;
  await page.context().setOffline(false);
  await badge.filter({ hasText: 'Not synced' }).click();
  assert.equal(await statusColor(), 'rgb(255, 155, 155)');
  failSync = false;
  await page.getByText(/Your changes sync automatically/).waitFor();
  await assertFit();
  await page.locator('#sync-now').click();
  await page.waitForFunction(() =>
    document.querySelector('#sync-status').textContent.includes('Synced')
  );
  assert.ok(await page.locator('#sync-now').isVisible());
  assert.ok(await badge.isHidden());
  assert.match(await page.locator('.cloud-status').innerText(), /Synced/);
  assert.equal(await statusColor(), 'rgb(198, 250, 84)');
  assert.equal(row.data.workouts.length, 2);
  assert.equal(row.data.measurements[0].v, 32.5);
  await page.reload();
  await waitForLaunch(page);
  await page.getByText('Your routines').waitFor();
  await click('History');
  const monthButton = page.locator('#history-month');
  const originalMonth = await monthButton.innerText();
  const calendar = page.locator('.calendar');
  const originalDays = await calendar.innerHTML();
  await monthButton.click();
  await page.getByLabel('Year', { exact: true }).fill('2023');
  await click('Next year');
  await click('February');
  assert.equal(await monthButton.innerText(), originalMonth);
  assert.equal(await calendar.innerHTML(), originalDays);
  await click('Cancel');
  assert.equal(await monthButton.innerText(), originalMonth);
  await monthButton.click();
  await page.getByLabel('Year', { exact: true }).fill('2024');
  await click('February');
  await assertFit();
  await click('✓ Apply');
  assert.match(await monthButton.innerText(), /February 2024/);
  assert.equal(await calendar.locator('.day').last().innerText(), '29');
  await monthButton.click();
  await click('Previous year');
  await click('March');
  await page.keyboard.press('Escape');
  assert.match(await monthButton.innerText(), /February 2024/);
  const latest = page.locator('#app .history-card > details');
  assert.equal(await latest.count(), 0);
  assert.ok(await page.getByText('No workouts logged for this month.').isVisible());
  assert.equal(await page.locator('.history-latest button').count(), 0);
  async function swipeCalendar(direction) {
    const box = await calendar.boundingBox();
    const send = (type, offset) =>
      touch.send('Input.dispatchTouchEvent', {
        type,
        touchPoints:
          type === 'touchEnd'
            ? []
            : [{ x: box.x + box.width * (0.5 + direction * offset), y: box.y + box.height / 2 }],
      });
    await send('touchStart', -0.25);
    await send('touchMove', 0);
    await send('touchMove', 0.25);
    await send('touchEnd', 0);
    // Let Chrome finish the swipe before dispatching a separate touch gesture.
    await page.waitForTimeout(300);
  }
  await swipeCalendar(1);
  await monthButton.filter({ hasText: 'January 2024' }).waitFor();
  await swipeCalendar(-1);
  await monthButton.filter({ hasText: 'February 2024' }).waitFor();
  await calendar.getByText('29', { exact: true }).tap();
  assert.equal(await calendar.locator('button').count(), 0);
  assert.equal((await data()).active, null);
  await click('+ Log a past workout');
  const date = page.getByLabel('Workout date');
  await date.waitFor();
  assert.equal(await date.inputValue(), await page.evaluate(() => day()));
  const previousSize = page.viewportSize();
  for (const width of [320, 375, 390, 430]) {
    await page.setViewportSize({ width, height: 760 });
    const nameBox = await page.getByLabel('Workout name').boundingBox();
    const dateBox = await date.boundingBox();
    assert.equal(dateBox.x, nameBox.x);
    assert.equal(dateBox.width, nameBox.width);
    await assertFit();
    assert.ok(await page.locator('.history-fields').evaluate((el) => el.scrollWidth <= el.clientWidth));
  }
  await page.setViewportSize(previousSize);
  assert.ok(await workoutClock.isHidden());
  assert.equal(await page.getByLabel('Duration (minutes)').inputValue(), '0');
  const draft = (await data()).active;
  await page.getByLabel('Duration (minutes)').fill('1e308');
  await page.getByLabel('Duration (minutes)').blur();
  await respond('OK');
  assert.deepEqual((await data()).active, draft);
  assert.equal(await page.getByLabel('Duration (minutes)').inputValue(), '0');
  await click('History');
  await click('+ Log a past workout');
  await page.getByText('Workout in progress', { exact: true }).waitFor();
  await respond('OK');
  assert.deepEqual((await data()).active, draft);
  await click('Workout');
  await click('Discard workout');
  await respond('Discard workout');
  await click('History');
  await click('This month');
  assert.equal(await monthButton.innerText(), originalMonth);
  assert.equal(await latest.count(), 2);
  assert.deepEqual(await page.locator('.history-card .logged-set small').allTextContents(), [
    'Warm-up',
    'Failure',
    'Drop set',
  ]);
  assert.equal(await page.locator('.history-card > details[open]').count(), 0);
  assert.match(await latest.first().innerText(), /working sets.*kg.*min/i);
  await calendar.locator('.trained').tap();
  const logs = page.locator('#editor .history-card > details');
  const headers = page.locator('#editor .history-card > details > summary');
  assert.equal(await logs.count(), 2);
  assert.equal(await page.locator('.history-card > details[open]').count(), 2);
  await headers.last().click();
  await logs.first().locator('details summary').first().click();
  assert.ok(await logs.first().locator('.logged-set').first().isVisible());
  await headers.last().click();
  assert.equal(await page.locator('.history-card > details[open]').count(), 2);
  await headers.last().click();
  assert.ok(await logs.last().locator('.row').isHidden());
  await assertFit();
  await page.getByRole('button', { name: 'Summary' }).first().click();
  await page.getByText('+1 rep at the same weight').waitFor();
  await click('Done');
  await page.locator('.history-latest button').click();
  assert.equal(await page.locator('#editor-title small').innerText(), '2 workouts');
  await headers.first().click();
  await page.getByRole('button', { name: 'Edit' }).first().click();
  assert.ok(await page.locator('#editor').isHidden());
  await click('Save edited workout');
  assert.equal((await data()).workouts.length, 2);
  await click('Settings');
  await library.click();
  await page.getByLabel('Search library').fill('seated cable row');
  await page.locator('.choices button:visible').click();
  await click('Delete exercise');
  await respond('Cancel');
  assert.equal(await field('name').inputValue(), 'Seated Cable Row');
  const beforePruning = await data();
  await click('Delete exercise');
  await respond('Delete exercise');
  await page.locator('#editor').waitFor({ state: 'hidden' });
  assert.deepEqual(await page.evaluate(async () => (await copiesFor(archiveOwner()))[0].data), beforePruning);
  assert.deepEqual((await data()).routines.at(-1).ids, ['e4']);
  await click('History');
  await latest.first().locator('summary').first().click();
  await page.getByRole('button', { name: 'Summary' }).first().click();
  await page.getByText('+1 rep at the same weight').waitFor();
  await click('Settings');
  const backup = await data();
  await click('History');
  await click('+ Log a past workout');
  await date.fill('2024-02-29');
  await page.getByLabel('Duration (minutes)').fill('45');
  await click('+ Add exercise');
  await page.getByLabel('Search exercises').fill('Pec Deck Fly');
  await page.locator('dialog .list-item:visible').click();
  await page.getByLabel('Set 1 weight').fill('20');
  await click('Complete set 1');
  assert.ok(await workoutClock.isHidden());
  assert.ok(await page.locator('#timer').isHidden());
  await click('Finish workout');
  await respond('Save workout');
  const logged = (await data()).workouts.at(-1);
  assert.equal(logged.duration, 2700);
  assert.equal(logged.past, undefined);
  await click('Settings');
  const backups = page.locator('#settings-backups summary');
  assert.ok(await page.locator('[type=file]').isHidden());
  await backups.click();
  assert.ok(await page.getByText(/Restoring replaces your data/).isVisible());
  for (const [name, content] of [
    ['Download backup', /JSON/],
    ['Export workouts to Excel', /CSV/],
    ['Automatic backups', /six recent backups/],
  ]) {
    await click('About ' + name);
    assert.match(await page.innerText('#notice-message'), content);
    await click('Got it');
  }
  for (const label of ['Download backup', 'Export workouts to Excel']) {
    const [download] = await Promise.all([page.waitForEvent('download'), click(label)]);
    assert.equal(await download.failure(), null);
    if (label.includes('Excel')) {
      const csv = await require('node:fs/promises').readFile(await download.path(), 'utf8');
      assert.match(csv, /"Timed seconds","Deload"/);
      assert.match(csv, /"Failure","0"/);
      assert.match(csv, /"Drop set",""/);
      assert.match(csv, /"Warm-up",""/);
    }
  }
  await backups.click();
  assert.ok(await page.locator('[type=file]').isHidden());
  await backups.click();
  await page.locator('[type=file]').setInputFiles({
    name: 'test.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup)),
  });
  await respond('Restore backup');
  await page.waitForFunction(() => document.querySelector('[type=file]').files.length === 0);
  assert.deepEqual(await data(), backup);
  const linkedBackup = structuredClone(legacy);
  delete linkedBackup.libraryVersion;
  linkedBackup.exercises.splice(21);
  linkedBackup.exercises.at(-1).profileOf = 'e7';
  await page.locator('[type=file]').setInputFiles({
    name: 'legacy.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(linkedBackup)),
  });
  await respond('Restore backup');
  await page.waitForFunction(() => document.querySelector('[type=file]').files.length === 0);
  assert.deepEqual(await data(), legacy);
  assert.equal(
    await page.evaluate(() => recordHistory(db.workouts).highs.get('gym-b').weight.value),
    40
  );
  await click('Workout');
  await click('Edit Upper body');
  await click('Delete routine');
  await respond('Cancel');
  assert.deepEqual((await data()).routines, legacy.routines);
  await click('Delete routine');
  await respond('Delete routine');
  assert.deepEqual((await data()).routines, [legacy.routines[1]]);
  assert.deepEqual((await data()).workouts, legacy.workouts);
  await page.locator('.routine:has-text("Lower body") .primary').click();
  assert.match(await page.innerText('.current'), /Seat 4/);
  await click('Swap');
  assert.equal(await page.locator('.swap-scope').count(), 0);
  assert.ok(await page.locator('.swap-results .muscle-match[data-id=e16]').isVisible());
  assert.match(await page.innerText('.swap-results'), /Pull ups/);
  await click('Close');
  assert.equal(await page.getByLabel('Set 1 weight').inputValue(), '40');
  await click('Complete set 1');
  assert.ok(await page.locator('#timer').isVisible());
  await click('Settings');
  const timerToggle = page.getByLabel('Enable rest timer');
  await timerSummary.tap();
  assert.equal(await page.getByRole('switch', { name: 'Completion sounds', exact: true }).isChecked(), false);
  const sound = page.getByRole('switch', { name: 'Sound and vibration', exact: true });
  await trackSounds();
  assert.ok(
    await page.evaluate(() => {
      const real = audioContext;
      try {
        let resumed = false;
        audioContext = {
          state: 'interrupted',
          resume: async () => {
            resumed = true;
          },
        };
        document.dispatchEvent(new Event('visibilitychange'));
        return resumed;
      } finally {
        audioContext = real;
      }
    })
  );
  assert.equal(await page.getByRole('button', { name: /Test (rest|completion) sound/ }).count(), 0);
  await page.getByRole('switch', { name: 'Completion sounds', exact: true }).check();
  assert.deepEqual(await page.evaluate(() => window.tones), [659]);
  await page.evaluate(() => {
    window.tones = [];
  });
  await page.getByRole('switch', { name: 'Completion sounds', exact: true }).uncheck();
  await sound.uncheck();
  assert.ok((await defaultRest.isVisible()) && (await defaultRest.isEnabled()));
  assert.ok((await defaultRest.boundingBox()).y < (await sound.boundingBox()).y);
  await sound.check();
  assert.equal((await sound.boundingBox()).x, (await timerToggle.boundingBox()).x);
  assert.equal(reminders.length, 0);
  await page.evaluate(() => {
    window.PushManager = class {};
    window.Notification = {
      permission: 'default',
      async requestPermission() {
        return (this.permission = 'granted');
      },
    };
    window.unsubscribed = 0;
    const sub = {
      endpoint: 'https://web.push.apple.com/test',
      toJSON: () => ({ endpoint: 'https://web.push.apple.com/test', keys: {auth: 'mock', p256dh: 'mock'} }),
      unsubscribe: async () => ++window.unsubscribed,
    };
    Object.defineProperty(navigator, 'serviceWorker', {
      value: {
        getRegistration: async () => ({
          active: true,
          pushManager: { subscribe: async () => sub, getSubscription: async () => sub },
        }),
      },
    });
    restPush.status();
  });
  await page.locator('#settings-notifications summary').tap();
  const push = page.getByRole('switch', { name: 'Background notifications', exact: true });
  const workoutPush = page.getByRole('switch', { name: 'Workout reminders', exact: true });
  assert.equal(await workoutPush.isChecked(), false);
  for (const [name, content] of [
    ['Background notifications', /your screen is locked/],
    ['Workout reminders', /Get occasional reminders to get back on track if you haven't logged a workout in a while/],
  ]) {
    await click('About ' + name);
    assert.match(await page.innerText('#notice-message'), content);
    await click('Got it');
  }
  assert.equal(await push.isChecked(), false);
  assert.equal(await workoutPush.isChecked(), false);
  assert.equal(await page.innerText('#push-hint'), '');
  assert.equal(await page.innerText('#workout-hint'), '');
  const notificationRows = page.locator('#settings-notifications');
  const gaps = await notificationRows.evaluate((section) => {
    const bounds = (selector) => section.querySelector(selector).getBoundingClientRect();
    const first = bounds('#rest-push input');
    const second = bounds('#workout-push input');
    return [
      first.top - bounds('.setting-switch').top,
      bounds('.setting-switch').bottom - first.bottom,
      second.top - bounds('#workout-push .setting-switch').top,
      section.getBoundingClientRect().bottom - second.bottom,
    ];
  });
  assert.ok(Math.max(...gaps) - Math.min(...gaps) <= 1, 'Uneven notification spacing: ' + gaps);
  await page.evaluate(() => {
    Notification.permission = 'denied';
    restPush.status();
  });
  assert.match(await page.innerText('#push-hint'), /Allow notifications/);
  assert.match(await page.innerText('#workout-hint'), /Allow notifications/);
  await page.evaluate(() => {
    Notification.permission = 'default';
    restPush.status();
  });
  assert.equal(workoutSettings.length, 0);
  const reminderSent = () =>
    page.waitForFunction(
      () => JSON.parse(localStorage.getItem('lockedin-rest-push'))?.pending === false
    );
  await push.click();
  await reminderSent();
  assert.ok(await push.isChecked());
  assert.equal(workoutSettings.length, 0);
  await workoutPush.click();
  await page.waitForFunction(
    () => JSON.parse(localStorage.getItem('lockedin-rest-push')).workoutPending === false
  );
  assert.equal(workoutSettings[0].sub.endpoint, 'https://web.push.apple.com/test');
  assert.equal(workoutSettings[0].tz, await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone));
  assert.ok(await push.isChecked());
  assert.equal(reminders.at(-1).end_ms, null);
  const firstRestEnd = (await data()).timer.end;
  const setHidden = async (hidden) => {
    await page.evaluate((value) => {
      if (value) Object.defineProperty(document, 'hidden', { value: true, configurable: true });
      else delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
    await reminderSent();
  };
  await setHidden(true);
  assert.equal(reminders.at(-1).end_ms, firstRestEnd);
  assert.equal(reminders.at(-1).sub.endpoint, 'https://web.push.apple.com/test');
  await setHidden(false);
  assert.equal(reminders.at(-1).end_ms, null);
  assert.equal(reminders.at(-1).sub, null);
  const foregroundRequests = reminders.length;
  await click('+30s');
  await reminderSent();
  assert.equal(reminders.length, foregroundRequests);
  await setHidden(true);
  assert.equal(reminders.at(-1).end_ms, firstRestEnd + 30000);
  await setHidden(false);
  assert.equal(reminders.at(-1).end_ms, null);
  assert.equal(await page.locator('#rest-push button:not(.help-button)').count(), 0);
  await page.evaluate(() => {
    const realNow = Date.now;
    const before = window.alerts.length;
    try {
      Date.now = () => db.timer.end + 1;
      updateTimer();
      updateTimer();
      if (window.alerts.length !== before + 1) throw Error('Missing local alert with push enabled');
    } finally {
      Date.now = realNow;
    }
  });
  assert.deepEqual(await page.evaluate(() => window.tones), [880, 880]);
  // Simulate iOS suspending the page until after the background deadline.
  await click('+30s');
  await setHidden(true);
  assert.equal(reminders.at(-1).end_ms, (await data()).timer.end);
  await page.evaluate(() => {
    db.timer.end = Date.now() - 1000;
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
    updateTimer();
  });
  await reminderSent();
  assert.deepEqual(await page.evaluate(() => window.tones), [880, 880]);
  const afterExpiry = reminders.length;
  await setHidden(true);
  await setHidden(false);
  assert.equal(reminders.length, afterExpiry);
  await timerToggle.uncheck();
  await reminderSent();
  assert.equal(reminders.at(-1).end_ms, null);
  assert.equal(reminders.at(-1).sub, null);
  for (const child of [sound, push]) {
    assert.ok(await child.isDisabled());
    assert.equal(await child.isChecked(), false);
  }
  assert.ok(await workoutPush.isChecked());
  assert.ok(await workoutPush.isEnabled());
  await timerToggle.check();
  for (const child of [sound, push]) {
    assert.ok(await child.isEnabled());
    assert.ok(await child.isChecked());
  }
  assert.equal((await data()).timer, null);
  await push.click();
  await reminderSent();
  assert.equal(await page.evaluate(() => window.unsubscribed), 0);
  assert.ok(await workoutPush.isChecked());
  assert.equal(workoutSettings.length, 1);
  await workoutPush.click();
  await page.waitForFunction(() => window.unsubscribed === 1);
  assert.equal(workoutSettings.at(-1).sub, null);
  assert.ok(workoutSettings.at(-1).version_ms > workoutSettings[0].version_ms);
  await sound.uncheck();
  await timerToggle.uncheck();
  await timerToggle.check();
  assert.equal(await push.isChecked(), false);
  assert.equal(await sound.isChecked(), false);
  await sound.check();
  await timerToggle.uncheck();
  assert.ok(await page.getByRole('switch', { name: 'Completion sounds', exact: true }).isEnabled());
  assert.equal(await timerValue.innerText(), 'Off');
  assert.ok((await sound.isVisible()) && (await sound.isDisabled()));
  assert.equal(await sound.isChecked(), false);
  assert.ok(await page.locator('#timer').isHidden());
  assert.ok((await defaultRest.isVisible()) && (await defaultRest.isDisabled()));
  assert.equal((await data()).timer, null);
  await page.reload();
  await page.locator('#elapsed').waitFor();
  assert.equal(await page.locator('#launch').count(), 0);
  assert.equal(await page.evaluate(() => window.launchTitle), undefined);
  assert.equal(await page.getByLabel('Set 1 reps').inputValue(), '12');
  await click('Complete set 1');
  await click('Complete set 1');
  assert.equal((await data()).timer, null);
  assert.doesNotMatch(await page.locator('.current').innerText(), /\d:\d\d rest/);
  await click('Settings');
  assert.equal(await timerValue.innerText(), 'Off');
  await timerSummary.tap();
  await timerToggle.check();
  assert.ok((await sound.isEnabled()) && (await sound.isChecked()));
  assert.ok(await defaultRest.isEnabled());
  assert.ok(await page.locator('#timer').isHidden());
  await click('Workout');
  await click('Complete set 1');
  await click('Complete set 1');
  assert.ok(await page.locator('#timer').isVisible());
  await click('Discard workout');
  await page.getByRole('alertdialog').waitFor();
  await page.mouse.click(2, 2);
  await page.getByRole('alertdialog').waitFor({ state: 'hidden' });
  assert.ok((await data()).active);
  await click('Discard workout');
  await page.getByRole('alertdialog').waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('alertdialog').waitFor({ state: 'hidden' });
  assert.ok((await data()).active);
  await click('Discard workout');
  await respond('Discard workout');
  await click('Settings');
  if (await page.locator('#sync-now').isHidden())
    await page.locator('#settings-account summary').click();
  await page.locator('#sync-now').click();
  await page.waitForFunction(() =>
    document.querySelector('#sync-status').textContent.includes('Synced')
  );
  row = {
    data: { ...legacy, body: [{ date: '2025-01-03', v: 75 }] },
    updated_at: '2026-01-02T00:00:00Z',
  };
  await page.locator('#sync-now').click();
  await page.waitForFunction(() => db.body[0]?.v === 75 &&
    document.querySelector('#sync-status').textContent.includes('Synced'));
  assert.deepEqual(await data(), row.data);
  await click('Settings');
  if (await page.locator('#sync-now').isHidden())
    await page.locator('#settings-account summary').click();
  row = {
    data: { ...legacy, body: [{ date: '2025-01-03', v: 76 }] },
    updated_at: '2026-01-03T00:00:00Z',
  };
  await page.evaluate(() => {
    db.body[0].v = 77;
    save();
  });
  assert.ok(await badge.isHidden());
  await page.locator('#sync-now').click();
  await badge.filter({ hasText: 'Conflict' }).click();
  assert.equal(await statusColor(), 'rgb(255, 155, 155)');
  await page.getByText('Sync conflict', { exact: true }).waitFor();
  assert.ok(await page.locator('#sync-now').isDisabled());
  const saved = await page.evaluate(() => JSON.stringify(localStorage));
  await page.goto(site + '?test=other#type=invite&access_token=mock-link');
  await waitForLaunch(page);
  await page.getByLabel('New password').fill('demo-password');
  await page.getByLabel('Confirm password').fill('demo-password');
  await click('Set password');
  await page.getByText(/linked to another account/).waitFor();
  assert.equal(await page.evaluate(() => JSON.stringify(localStorage)), saved);
  assert.deepEqual(errors, []);
  console.log('Mobile workout, settings, statistics, backup, history and mock sync checks passed.');
}
(async () => {
  const browser = await chromium.launch({ channel: process.env.CHANNEL || 'chrome', headless: true });
  try {
    await run(browser);
  } finally {
    await browser.close();
  }
})().catch(require('./mobile-failure.cjs'));
