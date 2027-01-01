const { chromium } = require('playwright'),
  path = require('path');
const assert = require('node:assert/strict');
(async () => {
  const site = 'http://localhost:34861/';
  const b = await chromium.launch({ channel: process.env.CHANNEL || 'chrome', headless: true });
  try {
    let row = null,
      fail = false,
      requests = [];
    const p = await b.newPage({
      viewport: { width: 375, height: 760 },
      serviceWorkers: 'block',
      hasTouch: true,
      isMobile: true,
      reducedMotion: 'reduce',
    });
    const { menu, trigger, pick } = require('./picker.cjs')(p);
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.setDefaultTimeout(15000);
    const cloud = (r) => {
      let q = r.request(),
        url = new URL(q.url());
      if (url.pathname.startsWith('/auth/'))
        return r.fulfill({
          json: {
            access_token: 'mock',
            refresh_token: 'mock',
            expires_in: 3600,
            user: { id: 'tester', email: 'demo@example.org' },
          },
        });
      if (fail) return r.fulfill({ status: 503, json: { message: 'unavailable' } });
      if (q.method() !== 'GET') row = q.postDataJSON();
      requests.push([q.method(), JSON.stringify(row).length]);
      return r.fulfill({ json: row ? [row] : [] });
    };
    await p.route('https://test.supabase.co/**', cloud);
    const ev = (x) => p.evaluate(x),
      click = (name) => p.getByRole('button', { name, exact: true }).first().click();
    const login = async () => {
      await p.goto(site);
      // Simulate an existing account signing in on a device with no cached data.
      row = {
        data: {
          version: 1, exercises: require('./legacy-exercises.cjs'), routines: require('./legacy-routines.json'),
          workouts: [], body: [], active: null, timer: null,
        },
        updated_at: '2025-01-01T00:00:00Z',
      };
      await p.fill('[name=email]', 'demo@example.org');
      await p.fill('[name=password]', 'example-123');
      await click('Sign in');
      await p.waitForSelector('.routine');
      await p.waitForFunction(() =>
        document.querySelector('#sync-status').textContent.includes('Synced')
      );
    };
    const serve = (r) => {
      let f = path.basename(new URL(r.request().url()).pathname) || 'index.html';
      if (f === 'cloud-config.js')
        return r.fulfill({
          contentType: 'text/javascript',
          body: "window.LOCKEDIN_CONFIG={url:'https://test.supabase.co',key:'sb_publishable_fake'}",
        });
      return r.fulfill({ path: path.resolve(__dirname, '..', f) });
    };
    await p.route(site + '**', serve);
    await login();
    assert.deepEqual(await ev(() => db.exercises.slice(0, 20)), require('./legacy-exercises.cjs'));
    assert.equal(await ev(() => db.exercises.length), 44);
    assert.deepEqual(await ev(() => db.routines), require('./legacy-routines.json'));
    assert.ok(requests.every(([method]) => method === 'GET'));

    const sync = () =>
      p.waitForFunction(() => document.querySelector('#sync-status').textContent.includes('Synced'));
    const fit = async () =>
      assert.ok(await ev(() => document.documentElement.scrollWidth <= innerWidth));
    const answer = async () => {
      await p.click('#notice button[value=accept]');
      await p.waitForSelector('#notice', { state: 'hidden' });
    };
    const field = (name) => p.locator('#editor [name="' + name + '"]').first();
    // Both cached copies predate the new library. A real remote edit still wins.
    await p.evaluate(async (oldLog) => {
      const meta = JSON.parse((await readRecords(metaKey))[0]);
      await writeRecords({
        [KEY]: JSON.stringify(oldLog),
        [metaKey]: JSON.stringify({ ...meta, base: oldLog }),
      });
    }, row.data);
    row.data.weekTarget = 3;
    row.updated_at = '2025-01-02T00:00:00Z';
    await p.reload();
    await sync();
    assert.deepEqual(await ev(() => [db.exercises.length, db.weekTarget]), [44, 3]);
    assert.ok(requests.every(([method]) => method === 'GET'));
    assert.ok(await p.locator('#home-date').isVisible());
    const weeklyTarget = p.getByRole('button', { name: /Edit weekly targets/ });
    assert.equal(await weeklyTarget.innerText(), '0 / 3 workouts');
    await weeklyTarget.tap();
    assert.equal(await p.innerText('#editor-title'), 'Weekly targets');
    const muscleSummary = p.locator('#editor .optional-fields summary');
    assert.ok(await field('sets').isHidden());
    await click('Increase weekly goal');
    assert.equal(await field('frequency').inputValue(), '4');
    await click('Decrease weekly goal');
    assert.equal(await field('frequency').inputValue(), '3');
    const beforeTargets = await ev(() => db);
    await field('deloadWeek').check();
    await field('frequency').fill('3.00000001');
    await click('Save targets');
    await answer();
    assert.deepEqual(await ev(() => db), beforeTargets);
    await field('frequency').fill('5');
    await muscleSummary.tap();
    await field('sets').fill('6.00000001');
    await click('Save targets');
    await answer();
    assert.deepEqual(await ev(() => db), beforeTargets);
    await field('deloadWeek').uncheck();
    await field('sets').fill('6');
    await muscleSummary.tap();
    await click('Save targets');
    assert.equal(await weeklyTarget.innerText(), '0 / 5 workouts');
    assert.equal(await p.innerText('nav [aria-current]'), 'Workout');
    await sync();
    await p.reload();
    await sync();
    await weeklyTarget.press('Enter');
    assert.match(await muscleSummary.innerText(), /1 active/i);
    assert.equal(await field('frequency').inputValue(), '5');
    await field('frequency').fill('2');
    await click('Close');
    assert.equal(await weeklyTarget.innerText(), '0 / 5 workouts');
    await click('Preview');
    const preview = p.locator('.preview-list');
    const previewActions = p.locator('#editor .routine-actions');
    assert.deepEqual(await previewActions.locator('button').allInnerTexts(), ['Start workout']);
    const editFirstRoutine = p.locator('.routine .routine-edit').first();
    assert.equal(await preview.locator('li').count(), 7);
    assert.equal(await preview.locator('b').first().innerText(), '2 × 6');
    assert.match(await preview.locator('small').first().innerText(), /Back ·\s+2:00 rest/);
    assert.equal(await p.innerText('.preview-summary'), await p.locator('.routine p').first().innerText());
    await p.setViewportSize({ width: 320, height: 600 });
    const footer = await previewActions.boundingBox();
    assert.ok(footer.y + footer.height <= 600);
    assert.ok(await preview.evaluate((el) => el.scrollWidth <= el.clientWidth));
    await preview.evaluate((el) => (el.scrollTop = el.scrollHeight));
    assert.ok(await preview.evaluate((el) => el.scrollTop > 0));
    assert.deepEqual(await previewActions.boundingBox(), footer);
    await p.setViewportSize({ width: 375, height: 760 });
    await click('Close');
    await editFirstRoutine.tap();
    const optionsFor = (name) => click('Options for ' + name);
    const plan = p.locator('.routine-order .plan');
    const summaries = p.locator('.routine-order .plan-summary:visible');
    assert.equal(await plan.count(), 0);
    assert.equal(await summaries.count(), 0);
    await click('Customize Pull ups');
    assert.ok(await plan.getByText('Only applies to this routine').isVisible());
    await field('sets').fill('2');
    await pick('Set 1', 'Failure');
    assert.equal(await trigger('Set 1').innerText(), 'Failure');
    await pick('Set 1', 'Normal');
    assert.equal(await field('rir').count(), 0);
    await field('increment').fill('1.5');
    await field('rest').fill('45');
    await click('Done');
    assert.equal(await plan.count(), 0);
    const pullTarget = p.locator('.routine-target').first();
    assert.equal(await pullTarget.innerText(), '2 sets · 6 reps · 45s rest');
    const reorderPullUps = p.getByRole('button', { name: 'Reorder Pull ups' });
    await reorderPullUps.press('ArrowDown');
    assert.match(
      await p.locator('.routine-order').nth(1).locator('.routine-target').innerText(),
      /45s rest/
    );
    await reorderPullUps.press('ArrowUp');
    await optionsFor('Seated rows');
    await click('Superset with Pull ups');
    assert.equal(await summaries.last().innerText(), 'Superset with Pull ups');
    await click('Save routine');
    assert.equal(await ev(() => db.routines[0].plans.e0.rest), 45);
    assert.equal(await ev(() => ex('e0').rest), 120);
    await click('Preview');
    assert.match(await preview.locator('small').first().innerText(), /0:45 rest · Superset/);
    await click('Close');
    await editFirstRoutine.tap();
    assert.equal(await plan.count(), 0);
    assert.deepEqual(await summaries.allInnerTexts(), [
      'Superset with Pull ups',
    ]);
    await click('Customize Pull ups');
    assert.equal(await field('rest').inputValue(), '45');
    await field('rest').fill('75');
    await click('+ Add exercises');
    const choices = p.locator('.routine-chooser .list-item');
    await choices.filter({ hasText: 'Machine leg press' }).tap();
    await choices.filter({ hasText: 'Hammer curls' }).tap();
    await choices.filter({ hasText: /^\s*Shoulder press/ }).tap();
    await click('Review routine (10)');
    assert.deepEqual((await p.locator('.routine-name').allTextContents()).slice(-3), [
      'Machine leg press',
      'Hammer curls',
      'Shoulder press',
    ]);
    assert.equal(await field('rest').inputValue(), '75');
    await click('Cancel');
    assert.equal(await plan.count(), 0);
    assert.equal(await pullTarget.innerText(), '2 sets · 6 reps · 45s rest');
    await click('Customize Pull ups');
    assert.equal(await field('rest').inputValue(), '45');
    await plan.locator('.help-button').click();
    assert.match(await p.innerText('#notice-message'), /weight by this amount/);
    await click('Got it');
    assert.equal(await plan.count(), 1);
    await click('Cancel');
    await optionsFor('Pull ups');
    await click('Use exercise defaults');
    assert.equal(await summaries.innerText(), 'Superset with Pull ups');
    await optionsFor('Seated rows');
    await click('Remove superset');
    assert.equal(await summaries.count(), 0);
    // Closing the routine without saving discards additions and plan changes.
    await click('Close');
    assert.equal(await ev(() => db.routines[0].ids.length), 7);
    await click('Preview');
    await previewActions.getByRole('button', { name: 'Start workout' }).click();
    assert.ok(await preview.isHidden());
    assert.match(await p.innerText('.current .card-title > span'), /0 \/ 2 sets/);
    const nextCard = p.locator('.up-next + .exercise .card-title');
    assert.match(await nextCard.innerText(), /Seated rows/);
    const originalSession = await ev(() => db.active);
    const savedRoutine = await ev(() => db.routines[0]);
    await click('Swap');
    const swapResults = p.locator('.swap-results');
    const swapNames = () => swapResults.locator('button span').allTextContents();
    assert.match(await p.innerText('#editor-title'), /Swap Pull ups/);
    assert.equal(await swapResults.locator('#swap-suggested').textContent(), 'Suggested · Back');
    assert.equal(await swapResults.locator('.swap-other').textContent(), 'Other exercises');
    const alternatives = ['Barbell Row', 'Chest-Supported Row', 'Deadlift', 'Dumbbell Row', 'Lat pulldown'];
    assert.deepEqual(await swapResults.locator('.muscle-match span').allTextContents(), alternatives);
    assert.deepEqual((await swapNames()).slice(0, alternatives.length), alternatives);
    assert.ok((await swapNames()).includes('Squat'));
    const swapSearch = p.getByLabel('Search exercises', { exact: true });
    await swapSearch.fill('quads');
    assert.ok((await swapNames()).includes('Squat'));
    assert.equal(await swapResults.locator('#swap-suggested, .swap-other').count(), 0);
    assert.deepEqual(await swapNames(), ['Bulgarian Split Squat', 'Hack Squat', 'Leg extensions', 'Machine leg press', 'Squat']);
    await swapSearch.fill('');
    const allNames = await swapNames();
    const groups = await swapResults.locator('.exercise-group').evaluateAll((sections) =>
      sections.map((section) => [...section.querySelectorAll('button span')].map((span) => span.textContent))
    );
    for (const group of groups)
      assert.deepEqual(group, [...group].sort((a, b) => a.localeCompare(b, 'en')));
    assert.equal(allNames.length, 37);
    assert.equal(new Set(allNames).size, allNames.length);
    assert.ok(!allNames.includes('Pull ups') && !allNames.includes('Seated rows'));
    await p.setViewportSize({ width: 320, height: 600 });
    assert.ok(await swapResults.evaluate((el) => el.scrollWidth <= el.clientWidth));
    await swapResults.getByText('Squat', { exact: true }).click();
    assert.equal(await ev(() => db.active.items[0].id), 'e16');
    assert.equal(await ev(() => db.active.items[0].group), originalSession.items[0].group);
    assert.deepEqual(await ev(() => db.routines[0]), savedRoutine);
    assert.ok(await ev(() => validBackup(db)));
    await p.click('.undo-action');
    assert.deepEqual(await ev(() => db.active), originalSession);
    await p.setViewportSize({ width: 375, height: 760 });
    const completionIcon = (n) =>
      p
        .getByRole('button', { name: 'Complete set ' + n, exact: true })
        .evaluate((el) => (el.querySelector('svg').getClientRects().length ? 'check' : 'circle'));
    assert.equal(await completionIcon(1), 'circle');
    await click('Complete set 1');
    assert.equal(await ev(() => expanded), 'e1');
    assert.match(await nextCard.innerText(), /Pull ups/);
    assert.equal(await ev(() => db.timer), null);
    await ev(() => waitForSave());
    await p.reload();
    await sync();
    assert.equal(await ev(() => expanded), 'e1');
    assert.match(await p.innerText('.current .card-title'), /Seated rows/);
    assert.equal(await ev(() => db.timer), null);
    await p.fill('.current [name=kg]', '50');
    await click('Set 1 options');
    await p.locator('.set-types label').filter({ hasText: 'Failure' }).click();
    await click('Apply');
    await click('Complete set 1');
    assert.equal(await ev(() => expanded), 'e0');
    assert.ok(await ev(() => !!db.timer));
    assert.equal(await completionIcon(1), 'check');
    assert.equal(await completionIcon(2), 'circle');
    assert.match(await nextCard.innerText(), /Seated rows/);
    const loggedItems = await ev(() => db.active.items);
    await click('More ⋯');
    assert.doesNotMatch(await p.innerText('#editor'), /Equipment profiles|Move exercise/i);
    assert.deepEqual(await p.locator('.exercise-tools > *').evaluateAll((buttons) => {
      const boxes = buttons.map((button) => button.getBoundingClientRect());
      return boxes.slice(1).map((box, i) => box.top - boxes[i].bottom);
    }), [12, 12]);
    await click('About Supersets');
    assert.match(await p.innerText('#notice-message'), /one set of each/);
    await click('Got it');
    assert.deepEqual(await ev(() => db.active.items), loggedItems);
    await click('Equipment notes');
    await field('machine').fill('Rack 3');
    await click('Save notes');
    assert.deepEqual(await ev(() => db.active.items), loggedItems);
    assert.match(await p.innerText('.current'), /Rack 3/);
    await p.click('.undo-action');
    assert.equal(await ev(() => expanded), 'e1');
    assert.equal(await ev(() => db.timer), null);
    assert.equal(await ev(() => db.active.items[1].sets[0].rir), 0);
    await click('Complete set 1');
    const activeRest = await ev(() => db.timer);
    assert.ok(activeRest);
    const beforeMove = await ev(() => db.active.items);
    const exerciseGrips = p.locator('.workout-list .reorder-grip');
    const firstGrip = exerciseGrips.first();
    await firstGrip.tap();
    assert.ok(await menu.getByText('Move up').isDisabled());
    await menu.getByText('Move down').tap();
    assert.deepEqual(await ev(() => db.active.items), [beforeMove[1], beforeMove[0], ...beforeMove.slice(2)]);
    assert.equal(await ev(() => expanded), 'e0');
    assert.deepEqual(await ev(() => db.timer), activeRest);
    assert.deepEqual(await ev(() => db.routines[0]), savedRoutine);
    await firstGrip.press('ArrowDown');
    assert.deepEqual(await ev(() => db.active.items), beforeMove);
    const touchDrag = await p.context().newCDPSession(p);
    async function dragFirst(end) {
      await firstGrip.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      const box = await firstGrip.boundingBox();
      for (const [type, dy] of [['touchStart', 0], ['touchMove', 10], ['touchMove', 130], [end, 0]]) {
        await touchDrag.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: type === end ? [] : [{ x: box.x + 20, y: box.y + 20 + dy }],
        });
      }
    }
    await dragFirst('touchCancel');
    assert.deepEqual(await ev(() => db.active.items), beforeMove);
    await dragFirst('touchEnd');
    assert.equal(await ev(() => db.active.items[2].id), 'e0');
    assert.deepEqual(await ev(() => db.timer), activeRest);
    assert.deepEqual(await ev(() => db.active.items[2]), beforeMove[0]);
    await p.click('.undo-action');
    assert.deepEqual(await ev(() => db.active.items), beforeMove);
    assert.deepEqual(await ev(() => db.timer), activeRest);
    await touchDrag.detach();
    const completedReps = p.getByLabel('Set 1 reps');
    await completedReps.fill('');
    assert.ok(await ev(async () => validBackup(JSON.parse((await readRecords(KEY))[0]))));
    await completedReps.fill('7');
    await completedReps.blur();
    assert.equal(await completionIcon(1), 'check');
    assert.equal(await ev(() => db.active.items[0].sets[0].reps), '7');
    await click('Decrease reps for set 1');
    assert.equal(await ev(() => db.active.items[0].sets[0].reps), '6');
    assert.deepEqual(await ev(() => db.timer), activeRest);
    assert.equal(await ev(() => count(db.active)), 2);
    await click('Finish workout');
    await answer();
    await p.waitForSelector('.summary');
    assert.ok(await ev(() => !('supersetNext' in db.workouts.at(-1))));
    await click('Done');
    await p.locator('.history-card summary').first().click();
    await click('Edit');
    const originalDate = await ev(() => db.active.date);
    await p.getByLabel('Workout date').fill('2099-01-01');
    await answer();
    assert.equal(await ev(() => db.active.date), originalDate);
    await click('History');
    await p.locator('.history-card>details').evaluate((x) => (x.open = true));
    await click('Delete');
    await answer();
    assert.equal(await ev(() => db.workouts.length), 1);
    await click('Workout');
    await click('Discard changes');
    await answer();
    await p.waitForSelector('.routine');
    // Editing a saved set must not require checking it off again after clearing the input.
    await click('History');
    await click('Edit');
    await p.locator('.card-title').filter({ hasText: 'Seated rows' }).click();
    const completedWeight = p.getByLabel('Set 1 weight');
    await completedWeight.press('End');
    await completedWeight.press('Backspace');
    await completedWeight.press('Backspace');
    assert.equal(await completedWeight.inputValue(), '');
    await completedWeight.blur();
    assert.equal(await completedWeight.inputValue(), '50');
    assert.match(await p.innerText('#toast'), /Invalid entry/);
    // Wait for the app's focus handler to finish positioning the caret before clearing.
    await completedWeight.focus();
    await completedWeight.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
    await completedWeight.fill('');
    await completedWeight.pressSequentially('52,5');
    await click('Save edited workout');
    await p.waitForSelector('.summary');
    assert.equal(await ev(() => count(db.workouts[0])), 2);
    assert.equal(await ev(() => db.workouts[0].items[1].sets[0].kg), '52.5');
    await click('Workout');
    await click('+ Empty workout');
    await click('+ Add exercise');
    await click('+ Create exercise');
    await field('name').fill('Side plank');
    await pick('Primary muscle', 'Core');
    await pick('Exercise type', 'Timed exercise');
    await field('sets').fill('1');
    await click('Create exercise');
    assert.equal(await nextCard.count(), 0);
    assert.equal(await p.locator('.rep-stepper').count(), 0);
    await click('Exercise history');
    assert.match(await p.innerText('#editor'), /No previous working sets yet/);
    await click('Close');
    assert.equal(await completionIcon(1), 'circle');
    await click('Start stopwatch');
    await p.locator('.stopwatch').click();
    assert.equal(await ev(() => db.timer), null);
    assert.ok(await p.locator('#timer').isHidden());
    await p.click('.card-title');
    await click('Complete set 1');
    assert.equal(await ev(() => db.timer), null);
    const seconds = p.getByLabel('Set 1 seconds');
    await seconds.fill('30');
    await click('Complete set 1');
    await p.click('.card-title');
    await seconds.fill('');
    await seconds.fill('42');
    await click('Finish workout');
    await p.waitForSelector('.summary');
    assert.equal(await ev(() => volumeTotals([db.workouts.at(-1)]).kg), 0);
    assert.ok(await ev(() => validBackup(db)));
    await click('Statistics');
    assert.doesNotMatch(await p.innerText('#app'), /Failure training|Failure rate/i);
    assert.doesNotMatch(await p.innerText('#app'), /RIR|reps in reserve/i);
    await pick('Volume period', 'Last week');
    await pick('Volume period', 'This week');
    await click('Targets');
    assert.equal(await field('frequency').inputValue(), '5');
    assert.equal(await field('sets').inputValue(), '6');
    await field('frequency').fill('4');
    await muscleSummary.tap();
    await field('sets').fill('8');
    await click('Save targets');
    assert.equal(await ev(() => db.weekTarget), 4);
    await click('Exercise');
    const metricOptions = menu.locator('.picker-list button');
    assert.equal(await p.innerText('#progress-choice'), 'Side plank');
    await trigger('Metric').tap();
    assert.ok(!(await metricOptions.allTextContents()).includes('Working sets'));
    await p.touchscreen.tap(2, 2);
    await p.click('#progress-choice');
    await p.getByRole('button', { name: /Side plank/ }).click();
    assert.equal(await p.innerText('.chart-value'), '42 s');
    await trigger('Metric').tap();
    assert.deepEqual(await metricOptions.allTextContents(), ['Longest set', 'Total time']);
    await p.touchscreen.tap(2, 2);
    assert.equal(await p.getByRole('button', { name: 'Expand chart' }).count(), 0);
    assert.equal(await p.getByLabel(/3-entry average/).count(), 0);
    assert.equal(await p.locator('.progress-chart polyline').count(), 1);
    assert.equal(await p.locator('.chart-wrap input[type=range]').count(), 0);
    await p.locator('.progress-chart').tap();
    assert.match(await p.innerText('.chart-detail'), /42 s/);
    const originalLog = await ev(() => ({ workouts: db.workouts, period }));
    await ev(() => {
      const session = db.workouts.at(-1);
      db.workouts = [65, 40, 4, 2, 0].map((days) => ({
        ...session,
        id: uid(),
        date: shiftDate(day(), -days),
        deload: days === 0,
        items: session.items.map((item) => ({ ...item, note: 'Plank note ' + days })),
      }));
      period = '30';
      render();
    });
    assert.match(await p.innerText('.chart-detail'), /Deload/);
    assert.equal(await p.locator('.progress-chart rect').count(), 1);
    const hide = p.getByLabel('Hide deloads on chart');
    await hide.check();
    assert.equal(await p.locator('.progress-chart').getAttribute('aria-valuemax'), '2');
    assert.equal(await p.locator('.session-record .deload').count(), 1);
    await hide.uncheck();
    assert.equal(await p.locator('.progress-chart').getAttribute('aria-valuemax'), '3');
    const records = p.locator('#app .session-record');
    assert.equal(await records.count(), 3);
    assert.equal(await p.locator('.history-latest button').count(), 0);
    await pick('Period', 'All time');
    assert.equal(await records.count(), 3);
    assert.match(await records.first().innerText(), /Plank note 0/);
    assert.match(await records.last().innerText(), /Plank note 4/);
    await click('View all');
    const sessionList = p.locator('#editor .history-list');
    assert.equal(await sessionList.locator('.session-record').count(), 5);
    assert.match(await sessionList.innerText(), /42 s/);
    assert.match(await sessionList.innerText(), /Plank note 65/);
    assert.deepEqual(await sessionList.locator('h3').allTextContents(), await ev(() =>
      [...new Set(completedLog().reverse().map((w) => monthName(w.date.slice(0, 7))))]
    ));
    await p.touchscreen.tap(2, 2);
    await p.evaluate((saved) => {
      db.workouts = saved.workouts;
      period = saved.period;
      render();
    }, originalLog);
    await ev(() => {
      const points = [40, 42, 44].map((v, i) => ({ d: day(), v, pr: i === 2 }));
      const box = document.querySelector('.chart-wrap');
      box.outerHTML = graph(points, 'kg', 50);
      bindChart(document.querySelector('.chart-wrap'));
    });
    const plot = p.locator('.progress-chart');
    assert.equal(await plot.locator('[stroke-dasharray="4 3"]').count(), 1);
    await plot.press('ArrowLeft');
    assert.equal(await p.innerText('.chart-value'), '42 kg');
    await plot.scrollIntoViewIfNeeded();
    const rect = await plot.boundingBox();
    const y = rect.y + rect.height / 2;
    await p.touchscreen.tap(rect.x + rect.width * 0.16, y);
    assert.equal(await p.innerText('.chart-value'), '40 kg');
    await p.mouse.move(rect.x + rect.width * 0.16, y);
    await p.mouse.down();
    await p.mouse.move(rect.x + rect.width * 0.97, y, { steps: 6 });
    await p.mouse.up();
    assert.equal(await p.innerText('.chart-value'), '44 kg');
    assert.equal(await p.innerText('.chart-change'), '+10%');
    await click('Overview');
    assert.equal(await p.locator('#timeline').count(), 0);
    await p.getByText('Sets by muscle', { exact: true }).first().waitFor();
    const overview = await p.innerText('#app');
    const order = [
      'Training summary',
      'Weekly goal streak',
      'LockedIn Coach',
      'Training goals',
      'Latest personal bests',
      'Sets by muscle',
    ];
    let previous = -1;
    for (const heading of order) {
      const current = overview.indexOf(heading);
      assert.ok(current > previous, heading);
      previous = current;
    }
    await fit();
    assert.equal(await p.locator('.monthly-report').count(), 0);
    const training = p.getByRole('region', { name: 'Training summary' });
    for (const period of ['Week', 'Year', 'Month']) {
      await training.getByRole('button', { name: period, exact: true }).click();
      assert.equal(await training.locator('#report-date').count(), 1);
      assert.doesNotMatch(await training.innerText(), /LockedIn Coach|Training goals/);
      assert.equal(await p.locator('.overview-report details:not(.bodyweight-details), .overview-report details[open]').count(), 0);
      const content = await p.innerText('#app');
      assert.doesNotMatch(content, /Save report image/);
      assert.equal(await training.locator('.metric').count(), 6);
      assert.equal(await training.locator('.tiles .help-button').count(), 0);
      assert.match(await training.innerText(), /Training volume/);
      assert.match(await training.innerText(), /Working sets/);
      assert.doesNotMatch(content, /Activity calendar/);
      assert.ok(content.indexOf('Sets by muscle') > content.indexOf('Latest personal bests'), period);
    }
    assert.equal(await p.locator('.overview-report .metric').first().innerText(), '2');
    assert.match(await p.locator('#report-date').innerText(), /[A-Za-z]+ \d{4}/);
    await click('Week');
    await click('Workout');
    assert.equal(await weeklyTarget.innerText(), '2 / 4 workouts');
    await click('Start workout');
    await click('Exercise history');
    assert.match(await p.innerText('#editor'), /Rack 3/);
    await click('Close');
    await click('Discard workout');
    await answer();
    await p.waitForSelector('.routine');
    await sync();
    assert.equal(row.data.workouts.length, 2);
    // A previous app version stored a second machine as a linked exercise.
    row.data.exercises.push({
      ...row.data.exercises[0],
      id: 'gym-b',
      name: 'Pull ups · Gym B',
      machine: 'Rack 5',
      profileOf: 'e0',
    });
    const dataBefore = JSON.stringify(row);
    for (const value of [null, '{invalid']) {
      await p.evaluate((value) => new Promise((resolve, reject) => {
        const tx = logStore.transaction('records', 'readwrite');
        const store = tx.objectStore('records');
        if (value) store.put(value, KEY);
        else store.delete(KEY);
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
      }), value);
      await p.reload();
      await p.waitForSelector('#retry-recovery');
      await p.getByRole('button', { name: /Restore cloud/ }).waitFor();
      assert.equal(JSON.stringify(row), dataBefore);
      await p.getByRole('button', { name: /Restore cloud/ }).click();
      await sync();
      assert.equal(await ev(() => db.workouts.length), 2);
      assert.equal(await ev(() => 'profileOf' in ex('gym-b')), false);
      assert.equal(JSON.stringify(row), dataBefore);
    }
    await click('Settings');
    await p.click('#settings-backups summary');
    await click('Automatic backups');
    await p.waitForSelector('#editor .list-item');
    const copies = p.locator('#editor');
    assert.equal(await ev(() => document.activeElement.id), 'editor-title');
    await p.keyboard.press('Tab');
    assert.ok(await copies.locator('[aria-label="Close"]').evaluate((el) => el.matches(':focus-visible')));
    await copies.tap({ position: { x: 8, y: 40 } });
    assert.ok(await copies.isVisible());
    await p.touchscreen.tap(2, 2);
    assert.ok(await copies.isHidden());
    await p.click('#settings-library summary');
    await p.locator('#settings-library .list-item').filter({ hasText: /^Pull ups$/ }).click();
    assert.doesNotMatch(await p.innerText('#editor'), /Equipment profile/i);
    assert.equal(await field('machine').inputValue(), 'Rack 3');
    await click('Close');
    await p.locator('#settings-library .list-item').filter({ hasText: 'Gym B' }).click();
    assert.equal(await field('machine').inputValue(), 'Rack 5');
    await p.locator('.exercise-options summary').click();
    await field('machine').fill('Rack 6');
    await click('Save exercise');
    assert.equal(await ev(() => ex('e0').machine), 'Rack 3');
    assert.ok(await ev(() => validBackup(db)));
    await sync();
    assert.equal(row.data.exercises.at(-1).machine, 'Rack 6');
    assert.ok(!('profileOf' in row.data.exercises.at(-1)));
    const second = await b.newPage({ serviceWorkers: 'block' });
    await second.route('https://test.supabase.co/**', cloud);
    await second.route(site + '**', serve);
    await second.goto(site);
    await second.locator('#launch').waitFor({ state: 'detached' });
    await second.fill('[name=email]', 'demo@example.org');
    await second.fill('[name=password]', 'example-123');
    await second.click('#cloud-login button');
    await second.waitForFunction(() => db.workouts.length === 2);
    await second.context().setOffline(true);
    await second.evaluate(() => {
      db.workouts[0].name = 'Other device';
      save();
    });
    fail = true;
    await ev(() => {
      db.workouts[1].name = 'My device';
      save();
    });
    await p.waitForFunction(() =>
      document.querySelector('#sync-status').textContent.includes('Not synced')
    );
    assert.equal(await ev(async () => JSON.parse((await readRecords(KEY))[0]).workouts[1].name), 'My device');
    fail = false;
    await ev(() => window.dispatchEvent(new Event('online')));
    await sync();
    await second.context().setOffline(false);
    await second.waitForSelector('#keep-cloud');
    assert.equal(row.data.workouts[1].name, 'My device');
    assert.equal(await second.evaluate(() => db.workouts[0].name), 'Other device');
    await second.close();
    const writes = () => requests.filter(([method]) => method !== 'GET').length;
    const before = writes();
    await ev(() => {
      db.workouts = [];
      save();
    });
    await p.waitForSelector('#keep-cloud');
    assert.equal(writes(), before);
    assert.equal(row.data.workouts.length, 2);
    await p.click('#keep-cloud');
    await answer();
    await sync();
    assert.equal(await ev(() => db.workouts.length), 2);
    await ev(() => {
      const sample = db.workouts[0];
      db.workouts = Array.from({ length: 500 }, (_, i) => ({
        ...sample,
        date: shiftDate(day(), -i),
        id: uid(),
        started: i,
      }));
      changeTab('Statistics');
    });
    await fit();
    assert.equal(await ev(() => completedLog().length), 500);
    await p.clock.setFixedTime(await ev(() => new Date(2025, 11, 29, 12).getTime()));
    await ev(() => {
      const sample = db.workouts[0];
      db.weekTarget = 1;
      delete db.weekTargetHistory;
      db.workouts = ['2025-12-28', '2025-12-29', '2025-12-30', '2025-11-02', '2024-12-01'].map(
        (date) => ({
          ...sample,
          date,
          id: uid(),
        })
      );
      render();
    });
    await p.getByText('29 Dec 2025 – 4 Jan 2026', { exact: true }).waitFor();
    const summary = p.locator('.tiles').first().locator('.metric');
    assert.equal(await summary.first().innerText(), '1');
    assert.equal(await summary.nth(3).innerText(), '2 wk');
    assert.match(await p.innerText('.streak-best'), /2 wk/);
    await click('Month');
    assert.equal(await summary.first().innerText(), '2');
    const dateButton = p.locator('#report-date');
    await click('Previous month');
    assert.equal(await dateButton.innerText(), 'November 2025');
    await click('Next month');
    assert.ok(await p.getByRole('button', { name: 'Next month' }).isDisabled());
    await dateButton.click();
    await pick('Month', 'November');
    await click('Apply');
    assert.equal(await summary.first().innerText(), '1');
    await click('Year');
    assert.equal(await summary.first().innerText(), '3');
    await click('Previous year');
    assert.equal(await dateButton.innerText(), '2024');
    assert.equal(await summary.first().innerText(), '1');
    await dateButton.click();
    await field('year').fill('2023');
    await click('Apply');
    assert.equal(await summary.first().innerText(), '0');
    await click('Next year');
    await click('Today');
    assert.ok(await p.getByRole('button', { name: 'Next year' }).isDisabled());
    await click('Week');
    assert.equal(await summary.first().innerText(), '1');
    await ev(() => {
      db.workouts = db.workouts.slice(0, 3);
      render();
    });
    await click('Previous week');
    assert.equal(await dateButton.innerText(), '22 Dec – 28 Dec 2025');
    await dateButton.click();
    await field('date').fill('2025-11-02');
    await click('Apply');
    assert.equal(await dateButton.innerText(), '27 Oct – 2 Nov 2025');
    await click('Next week');
    await click('Today');
    assert.ok(await p.getByRole('button', { name: 'Next week' }).isDisabled());
    await click('History');
    await p.locator('.calendar').waitFor();
    assert.equal(await p.locator('.heatmap').count(), 0);
    await click('Year');
    await p.locator('.heatmap').waitFor();
    assert.equal(await p.locator('.calendar').count(), 0);
    await pick('Activity year', '2025');
    assert.deepEqual(await p.locator('.activity-summary dd').allTextContents(), [
      '2',
      '2',
      'December · 2 workouts',
    ]);
    await ev(() => {
      db.workouts[0].date = '2025-12-16';
      render();
    });
    assert.equal(await p.locator('.activity-summary dd').nth(1).innerText(), '1');
    await ev(() => {
      const sample = db.workouts[0];
      db.workouts = ['2023-02-01', '2023-02-01', '2023-01-03', '2024-02-29', '2024-03-01'].map(
        (date) => ({ ...sample, date, id: uid() })
      );
      render();
    });
    const year = trigger('Activity year');
    const metrics = p.locator('.activity-summary dd');
    await pick('Activity year', '2025');
    assert.deepEqual(await metrics.allTextContents(), ['0', '0', '—']);
    await pick('Activity year', '2023');
    assert.deepEqual(await metrics.allTextContents(), ['3', '0.06', 'February · 2 workouts']);
    await pick('Activity year', '2024');
    assert.deepEqual(await metrics.allTextContents(), ['2', '0.05', 'Feb, Mar · 1 workout each']);
    assert.equal(await p.locator('.heatmap .once').count(), 2);
    assert.doesNotMatch(await p.innerText('#app'), /of 4 full weeks/);
    await fit();
    await click('Month');
    await p.locator('.calendar').waitFor();
    await click('Year');
    assert.equal(await year.innerText(), '2024');
    await click('Statistics');
    await click('History');
    await p.locator('.calendar').waitFor();
    // A long month stays compact, with direct access to older dates.
    await ev(() => {
      const sample = db.workouts[0];
      db.workouts = [1, 3, 5, 8, 11, 12, 16, 19, 21, 22, 23, 24, 29].map((d) => ({
        ...sample, id: uid(), date: '2024-02-' + String(d).padStart(2, '0'),
      }));
      db.workouts.push({ ...sample, id: uid(), date: '2024-03-01' });
      month = '2024-02';
      render();
    });
    const dates = (root) =>
      p.locator(root + ' .history-card').evaluateAll((cards) => cards.map((x) => x.dataset.date));
    assert.deepEqual(await dates('#app'), ['2024-02-29', '2024-02-24', '2024-02-23']);
    await click('Next month');
    await click('View March workouts');
    assert.equal(await p.innerText('#editor-title small'), '1 workout');
    await click('Close');
    await click('Previous month');
    await p.setViewportSize({ width: 320, height: 640 });
    await click('View February workouts');
    assert.equal(await p.innerText('#editor-title small'), '13 workouts');
    assert.equal((await dates('#editor')).length, 13);
    assert.deepEqual(await p.locator('#editor .history-list h3').allTextContents(), [
      '26 – 29 Feb', '19 – 25 Feb', '12 – 18 Feb', '5 – 11 Feb', '1 – 4 Feb',
    ]);
    const monthList = p.locator('#editor .history-list');
    assert.ok(await monthList.evaluate((el) => el.scrollHeight > el.clientHeight && el.scrollWidth <= el.clientWidth));
    await monthList.evaluate((el) => el.scrollTop = el.scrollHeight);
    await p.touchscreen.tap(2, 2);
    assert.ok(await monthList.isHidden());
    await click('View workouts, 3 February 2024');
    assert.deepEqual(await dates('#editor'), ['2024-02-03']);
    assert.ok(await p.locator('#editor .history-card > details[open]').isVisible());
    await click('Delete');
    await p.click('#notice button[value=cancel]');
    assert.ok(await monthList.isVisible());
    await click('Delete');
    await answer();
    await monthList.waitFor({ state: 'hidden' });
    assert.equal(await p.locator('.calendar .trained').count(), 12);
    await p.setViewportSize({ width: 375, height: 760 });
    // Logs compare up to three prior sessions, but records use the full history.
    await ev(() => {
      db = initial();
      ex('e2').kind = 'timed';
      db.active = { id: uid(), date: day(), started: Date.now() };
      db.workouts = [4, 3, 2, 1].map((days) => ({
        id: uid(),
        date: shiftDate(day(), -days),
        started: Date.now() - days * 86400000,
        items: [
          {
            id: 'e1',
            note: 'Hidden note',
            sets: [
              { kg: 5, reps: 20, done: true, warmup: true },
              { kg: days === 4 ? 80 : 55, reps: 10 - days, done: true },
              { kg: 50, reps: 4, done: days === 1, tag: 'drop' },
            ],
          },
          { id: 'e0', sets: [{ kg: days === 1 ? 0 : 5, reps: 6, done: true }] },
          { id: 'e2', sets: [40, 35].map((seconds) => ({ seconds, done: true })) },
        ],
      }));
      recentLifts('e1');
    });
    const logs = p.locator('.exercise-logs');
    const totals = () => logs.locator('tfoot td').allTextContents();
    assert.deepEqual(await totals(), ['13 reps', '8 reps', '7 reps']);
    assert.equal(await logs.locator('tbody .drop').innerText(), 'Drop set');
    assert.equal(await logs.locator('tbody tr').last().locator('td').last().innerText(), '—');
    assert.equal(await logs.locator('dd').first().textContent(), '80 kg');
    assert.doesNotMatch(await logs.innerText(), /Hidden note/);
    await p.setViewportSize({ width: 320, height: 640 });
    assert.ok(await logs.evaluate((el) => el.scrollWidth <= el.clientWidth));
    await click('Close');
    await ev(() => recentLifts('e0'));
    assert.equal(await logs.locator('tbody td').first().innerText(), 'BW × 6');
    assert.equal(await logs.locator('tbody td').last().innerText(), '+5 × 6');
    await click('Close');
    await ev(() => recentLifts('e2'));
    assert.deepEqual(await totals(), ['75 s', '75 s', '75 s']);
    assert.deepEqual(await logs.locator('dd').allTextContents(), ['40 s', '75 s']);
    await click('Close');
    // Keep distinct records together under the exercise that earned them.
    await ev(() => {
      db.active = null;
      const session = {
        id: uid(), name: 'Today', date: day(), started: Date.now(), duration: 600,
        items: [
          { id: 'e0', sets: [{ kg: 7.5, reps: 6, done: true }] },
          { id: 'e2', sets: [42, 35].map((seconds) => ({ seconds, done: true })) },
        ],
      };
      db.workouts.push(session);
      openSummary(session.id);
    });
    const prGroups = p.locator('.summary-records details');
    assert.equal(await p.innerText('.summary-records h2'), '3 personal records');
    assert.deepEqual(await prGroups.locator('summary strong').allTextContents(), [
      'Pull-ups', 'Incline Machine Press',
    ]);
    assert.deepEqual(await prGroups.locator('.record-badge').allTextContents(), ['1 PR', '2 PRs']);
    assert.equal(await prGroups.locator('.best-row:visible').count(), 0);
    await prGroups.first().locator('summary').tap();
    assert.match(await prGroups.first().innerText(), /Max added weight\s+5 → 7[.,]5 kg/);
    await prGroups.last().locator('summary').tap();
    assert.match(await prGroups.last().innerText(), /Longest set\s+40 → 42 s\s+Total time\s+75 → 77 s/);
    await fit();
    await p.setViewportSize({ width: 375, height: 760 });
    // A suggested rep increase should still target working set 2 after inserting a warm-up.
    await ev(() => {
      db = initial();
      Object.assign(ex('e0'), { sets: 2, max: 6 });
      db.routines.push({ id: 'upper', name: 'Upper body', ids: ['e0', 'e1'] });
      db.workouts.push({
        id: uid(),
        name: 'Upper body',
        routineId: 'upper',
        date: shiftDate(day(), -1),
        started: Date.now() - 86400000,
        duration: 600,
        items: [{ id: 'e0', sets: [6, 5].map((reps) => ({ kg: 5, reps, done: true })) }],
      });
      start('upper');
    });
    await click('Set 1 options');
    await click('Insert warm-up before working sets');
    assert.match(await p.innerText('.coach-tip'), /Try 6 reps at \+5 kg on set 2/);
    // Drop sets have visible numbers, but don't earn Coach targets.
    await click('Set 1 options');
    await p.locator('.set-types label.drop').click();
    await click('Apply');
    assert.match(await p.innerText('.coach-tip'), /Try 6 reps at \+5 kg on set 3/);
    await p.click('.undo-action');
    assert.match(await p.innerText('.coach-tip'), /Try 6 reps at \+5 kg on set 2/);
    const reps = () => ev(() => db.active.items[0].sets.map((s) => +s.reps));
    const beforeCoach = await reps();
    assert.equal(await p.getByRole('button', { name: /^Use .* on set/ }).count(), 0);
    await p.locator('.coach-tip').tap();
    assert.deepEqual(await reps(), beforeCoach);
    for (const width of [320, 375, 381, 390, 430]) {
      await p.setViewportSize({ width, height: 800 });
      await fit();
      assert.ok(
        await ev(() =>
          [...document.querySelectorAll('.current .stepper button')].every(
            (button) => button.offsetWidth >= 24 && button.offsetHeight >= 44
          )
        )
      );
    }
    await click('Increase reps for set 3');
    assert.deepEqual(await reps(), [beforeCoach[0], 6, 6]);
    await click('Decrease reps for set 3');
    assert.deepEqual(await reps(), beforeCoach);
    await p.getByLabel('Set 1 reps').fill('1');
    await click('Decrease reps for set 1');
    assert.equal((await reps())[0], 1);
    await click('Increase reps for set 1');
    assert.equal((await reps())[0], 2);
    await p.click('.undo-action');
    assert.deepEqual(await reps(), beforeCoach);
    await p.getByLabel('Set 1 weight').fill('0');
    await click('Complete set 1');
    assert.equal(await completionIcon(1), 'check');
    assert.equal(await p.locator('.completing').count(), 0, 'Respect reduced motion');
    await p.emulateMedia({ reducedMotion: 'no-preference' });
    const toggle = (index) =>
      p.evaluate((i) => {
        document.querySelectorAll('.current .set-completion')[i].click();
        return [...document.querySelectorAll('.set-completion.completing')].map((el) => [
          el.getAttribute('aria-label'),
          !!el.closest('[inert]'),
          el.getAnimations({ subtree: true }).some((a) => a.animationName === 'draw-check'),
        ]);
      }, index);
    assert.deepEqual(await toggle(1), [['Complete set 2', false, true]]);
    assert.deepEqual(await toggle(1), []);
    assert.equal(await completionIcon(2), 'circle');
    await toggle(1);
    // Removing the only unfinished set should advance without starting a new rest.
    const removeSet = async (n) => {
      await click('Set ' + n + ' options');
      await click('Remove set');
      await p.locator('.exercise-body[inert]').waitFor({ state: 'detached' });
    };
    const timerBefore = await ev(() => db.timer);
    assert.ok(timerBefore);
    await removeSet(3);
    assert.match(await p.locator('.card-title').first().innerText(), /✓.*2 \/ 2/s);
    assert.equal(await ev(() => expanded), 'e1');
    assert.equal(await p.innerText('#exercise-count'), '1/2 exercises');
    assert.deepEqual(await ev(() => db.timer), timerBefore);
    assert.equal(await p.locator('#toast').isVisible(), false);
    await p.click('.undo-action');
    assert.equal(await ev(() => expanded), 'e0');
    assert.deepEqual(await ev(() => db.active.items[0].sets.map((s) => s.done)), [true, true, false]);
    assert.deepEqual(await ev(() => db.timer), timerBefore);
    assert.deepEqual(await toggle(2), [['Complete set 3', true, true]]);
    assert.ok(await ev(() => !!db.timer));
    await p.locator('.exercise-body[inert]').waitFor({ state: 'detached' });
    assert.equal(await p.locator('.completing').count(), 0);
    await p.emulateMedia({ reducedMotion: 'reduce' });
    await ev(() => {
      db.active.items[1].sets = [true, false, false].map((done) => ({ kg: 40, reps: 6, done }));
      render();
    });
    await removeSet(3);
    assert.equal(await ev(() => expanded), 'e1');
    await removeSet(2);
    assert.equal(await p.locator('.exercise.current').count(), 0);
    assert.equal(await ev(() => db.timer), null);
    assert.equal(await p.innerText('#exercise-count'), '2/2 exercises');
    await p.locator('.card-title').last().click();
    await removeSet(1);
    assert.equal(await ev(() => expanded), 'e1');
    assert.equal(await p.innerText('#exercise-count'), '1/2 exercises');
    // Neither failed validation nor just focusing Notes should consume Undo.
    await ev(() => {
      db = initial();
      db.routines.push({
        id: 'pair', name: 'Pair', ids: ['e1', 'e0', 'e7'], groups: { e1: 'g', e0: 'g' },
      });
      ex('e0').sets = 1;
      start('pair');
    });
    await click('+ Set');
    await click('Complete set 1');
    await click('OK');
    await click('Undo added set');
    assert.equal(await ev(() => db.active.items[0].sets.length), 3);
    await p.getByLabel('Set 1 weight').fill('40');
    await click('Notes');
    await click('Undo set edit');
    assert.equal(await p.getByLabel('Set 1 weight').inputValue(), '');
    await p.locator('.card-title').nth(1).click();
    await removeSet(1);
    assert.ok(await ev(() => db.active.items.every((item) => !item.group)));
    await p.locator('.card-title').first().click();
    await p.getByLabel('Set 1 weight').fill('40');
    await click('Complete set 1');
    assert.ok(await ev(() => expanded === 'e1' && !!db.timer));
    await ev(() => {
      db.active = db.timer = null;
      start('pair');
    });
    await p.locator('.current .tools button').last().click();
    await click('Remove from this workout');
    await answer();
    await p.waitForFunction(() => db.active.items.length === 2);
    assert.ok(await ev(() => db.active.items.every((item) => !item.group)));
    await click('Undo removed exercise');
    assert.ok(await ev(() => db.active.items[1].group === 'g'));

    // Save only the second set, with the clock behind the session start.
    await ev(() => {
      db = initial();
      db.workouts.push({
        id: 'baseline', routineId: 'bench', name: 'Bench', date: shiftDate(day(), -1),
        started: Date.now() - 86400000, duration: 600,
        items: [{ id: 'e13', sets: [10, 9, 9].map((reps) => ({ kg: 40, reps, done: true })) }],
      });
      db.routines.push({ id: 'bench', name: 'Bench', ids: ['e13'] });
      start('bench');
      db.active.started += 90000;
    });
    await p.getByLabel('Set 2 reps').fill('10');
    await click('Complete set 2');
    assert.match(await p.innerText('.coach-tip'), /Coach target reached/);
    await click('Finish workout');
    await answer();
    await p.waitForSelector('.summary-coach');
    assert.match(await p.innerText('.summary-coach'), /1 Coach target reached/);
    assert.ok(await ev(() => db.workouts.at(-1).duration === 0 && validBackup(db)));
    // A deload still counts, but cannot replace the last regular Coach baseline.
    await ev(() => editWorkout(db.workouts.at(-1).id));
    await p.getByLabel('Deload workout').check();
    await click('Save edited workout');
    await p.waitForSelector('.summary .deload');
    assert.equal(await p.locator('.summary-coach').count(), 0);
    assert.doesNotMatch(await p.innerText('#app'), /Decreased|Improved/i);
    assert.ok(await ev(() => db.workouts.at(-1).deload && validBackup(db)));
    await click('Workout');
    await weeklyTarget.tap();
    const deloadWeek = p.getByRole('checkbox', { name: 'Deload week' });
    await click('About Deload week');
    assert.match(await p.innerText('#notice-message'), /lighter weights/);
    await click('Got it');
    assert.equal(await deloadWeek.isChecked(), false);
    await deloadWeek.check();
    await click('Save targets');
    await ev(() => start('bench'));
    assert.ok(await ev(() => db.active.deload && validBackup(db)));
    assert.equal(await p.locator('.coach-tip').count(), 0);
    await ev(() => {
      db.active = null;
      db.deloadWeek = shiftDate(weekStart(day()), -7);
      start('bench');
    });
    assert.ok(await ev(() => !db.active.deload && previousPlan('e13', db.active).id === 'baseline'));
    assert.equal(await p.locator('.coach-tip').count(), 1);
    // Saving a workout creates an independent, editable draft using only completed sets.
    const original = await ev(() => {
      db = initial();
      db.workouts = [{
        id: 'source', name: 'Mixed', date: day(), started: Date.now(), duration: 720,
        items: [
          { id: 'e0', group: 'pair', sets: [6, 6].map((reps) => ({ kg: 0, reps, done: true })) },
          { id: 'e43', sets: [30, 45].map((seconds) => ({ kg: 0, reps: '', seconds, done: true })) },
          { id: 'e1', group: 'pair',
            plan: { sets: 4, min: 8, max: 12, rest: 90, customRest: true, increment: 1.25 },
            sets: [
              { kg: 10, reps: 6, done: true, warmup: true },
              { kg: 50, reps: 9, done: true, tag: 'failure', rir: 0 },
              { kg: 35, reps: 7, done: true, tag: 'drop' },
            ] },
        ],
      }];
      openSummary('source');
      return db.workouts;
    });
    await p.setViewportSize({ width: 320, height: 640 });
    assert.equal(await p.innerText('.summary .metric'), '28 reps · 75 s');
    await fit();
    await click('Save as routine');
    assert.deepEqual(await p.locator('.routine-name').allTextContents(), ['Pull-ups', 'Plank', 'Seated Cable Row']);
    await click('Close');
    assert.equal(await ev(() => db.routines.length), 0);
    await click('Save as routine');
    await field('name').fill('My circuit');
    await click('Save routine');
    const template = await ev(() => db.routines[0]);
    assert.equal(template.name, 'My circuit');
    assert.deepEqual(template.ids, ['e0', 'e43', 'e1']);
    assert.ok(template.groups.e0 && template.groups.e0 === template.groups.e1);
    assert.equal(template.groups.e43, undefined);
    assert.deepEqual(template.plans.e1.types, ['warmup', 'failure', 'drop']);
    assert.deepEqual([template.plans.e1.min, template.plans.e1.max, template.plans.e1.rest], [8, 12, 90]);
    assert.deepEqual([template.plans.e43.min, template.plans.e43.max], [30, 45]);
    assert.equal(template.plans.e1.sets, 3);
    assert.deepEqual(await ev(() => db.workouts), original);
    assert.ok(await ev(() => validBackup(db)));
    await click('Workout');
    await click('Start workout');
    assert.deepEqual(await ev(() => db.active.items.map((item) => item.sets.length)), [2, 2, 3]);
    assert.ok(await ev(() => db.active.items.every((item) => item.sets.every((set) => !set.done))));
    // A legacy category must never restrict editing or starting a routine.
    await ev(() => {
      db = initial();
      db.routines = [{ id: 'lower', name: 'Lower body', ids: [] }];
      Object.assign(ex('e0'), { category: 'upper', machine: 'Wide grip', bodyPercent: 95 });
      exerciseEditor(0);
    });
    await p.getByRole('checkbox', { name: 'Lower body' }).check();
    await click('Save exercise');
    assert.deepEqual(await ev(() => routineExercises(db.routines[0]).map((e) => e.id)), ['e0']);
    assert.deepEqual(await ev(() => [ex('e0').machine, ex('e0').bodyPercent]), ['Wide grip', 95]);
    await ev(() => start('lower'));
    assert.equal(await ev(() => db.active.items[0].id), 'e0');
    assert.ok(await ev(() => validBackup(db)));
    // Follow the suggestion, correct a completed set, then carry the next step forward.
    await p.emulateMedia({ reducedMotion: 'reduce' });
    await ev(() => {
      db = initial();
      db.routines.push({ id: 'push', name: 'Push', ids: ['e13'] });
      db.workouts.push({
        id: 'baseline', routineId: 'push', name: 'Push', date: shiftDate(day(), -1),
        started: Date.now() - 86400000, duration: 600,
        items: [{ id: 'e13', sets: [10, 10, 10].map((reps) => ({ kg: 60, reps, done: true })) }],
      });
      // Clear any lingering settings notice from the previous test.
      document.querySelector('#toast').hidden = true;
      start('push');
    });
    const coachTip = p.locator('.coach-tip');
    assert.match(await coachTip.innerText(), /Try 62[.,]5 kg on set 1/);
    await fit();
    await click('Increase weight by 2.5 kg');
    await click('Complete set 1');
    assert.match(await coachTip.innerText(), /Coach target reached/);
    const firstReps = p.getByLabel('Set 1 reps', { exact: true });
    await firstReps.fill('5');
    await firstReps.blur();
    assert.match(await coachTip.innerText(), /Try 62[.,]5 kg/);
    await firstReps.fill('10');
    await firstReps.blur();
    assert.match(await coachTip.innerText(), /Coach target reached/);
    await click('Complete set 2');
    const lastRest = await ev(() => db.timer);
    assert.ok(lastRest);
    await click('Complete set 3');
    assert.equal(await ev(() => db.timer), null);
    assert.ok(await p.locator('#timer').isHidden());
    await p.click('.undo-action');
    assert.deepEqual(await ev(() => db.timer), lastRest);
    await click('Complete set 3');
    assert.equal(await ev(() => db.timer), null);
    assert.match(await p.innerText('.coach-success'), /Coach target reached/);
    assert.ok(await p.locator('#toast').isHidden(), 'Keep PRs off the workout screen');
    await click('Finish workout');
    assert.equal(await p.innerText('.summary-records h2'), '3 personal records');
    assert.deepEqual(await p.locator('.coach-recap li').allTextContents(), [
      '✓ 1 Coach target reached', '3 personal records', '1 exercise improved',
    ]);
    const secondTarget = /Try 62[.,]5 kg on set 2/;
    assert.match(await p.innerText('.summary-coach'), secondTarget);
    await fit();
    // The calendar checks above froze the clock. Start a distinct session tomorrow.
    await p.clock.setFixedTime(await ev(() => Date.now() + 86400000));
    await click('Workout');
    await click('Start workout');
    assert.match(await coachTip.innerText(), secondTarget);
    assert.equal(await p.getByLabel('Set 2 weight', { exact: true }).inputValue(), '60');
    const coachSwitch = p.getByRole('switch', { name: 'LockedIn Coach', exact: true });
    const activeBefore = await ev(() => db.active);
    await click('Settings');
    assert.ok(await coachSwitch.isChecked());
    await coachSwitch.tap();
    assert.ok(!(await coachSwitch.isChecked()));
    await click('Workout');
    assert.equal(await coachTip.count(), 0);
    assert.deepEqual(await ev(() => db.active), activeBefore);
    await click('Statistics');
    await click('Overview');
    assert.equal(await p.locator('#app .coach-logo').count(), 0);
    await ev(() => openSummary(db.workouts.at(-1).id));
    assert.equal(await p.locator('.summary-coach').count(), 0);
    assert.equal(await p.innerText('.summary-records h2'), '3 personal records');
    await click('Settings');
    await coachSwitch.tap();
    await click('Workout');
    assert.match(await coachTip.innerText(), secondTarget);
    // A heavier set with fewer reps can hit the target even when the comparison is "Changed".
    await ev(() => {
      db = initial();
      const items = ['e22', 'e14', 'e9', 'e4', 'e12', 'e7'].map((id) => ({
        id, sets: Array.from({ length: 3 }, () => ({
          kg: id === 'e7' ? 112.5 : 20, reps: id === 'e7' ? 12 : ex(id).min, done: true,
        })),
      }));
      const baseline = {
        id: 'before', name: 'Full Body A', date: shiftDate(day(), -1),
        started: Date.now() - 86400000, duration: 1800, items,
      };
      const current = { ...structuredClone(baseline), id: 'after', date: day(), started: Date.now() };
      Object.assign(current.items.at(-1).sets[0], { kg: 117.5, reps: 8 });
      db.workouts = [baseline, current];
      openSummary(current.id);
    });
    assert.deepEqual(await p.locator('.coach-recap li').allTextContents(), [
      '✓ 1 Coach target reached', '1 personal record', '5 exercises maintained',
    ]);
    assert.equal(await p.locator('.summary-coach .insight').count(), 3);
    assert.doesNotMatch(await p.innerText('.summary-coach'), /improved on 0/i);
    await fit();
    await ev(() => {
      db.workouts.at(-1).items.at(-1).sets[0].reps = 7;
      openSummary('after');
    });
    assert.doesNotMatch(await p.innerText('.summary-coach'), /target reached/i);
    // Completing a new lift should fill only later empty working weights.
    await ev(() => {
      db = initial();
      db.coachEnabled = false;
      db.routines.push({ id: 'legs', name: 'Legs', ids: ['e16', 'e7'] });
      start('legs');
    });
    const weights = () => p.locator('.current input[name=kg]').evaluateAll(inputs =>
      inputs.map(input => input.value)
    );
    await p.getByLabel('Set 1 weight').fill('62,5');
    await click('Complete set 1');
    assert.deepEqual(await weights(), ['62.5', '62.5', '62.5']);
    assert.equal(await ev(() => count(db.active)), 1);
    assert.ok(await ev(() => db.active.items[1].sets.every(s => s.kg === '')));
    await p.click('.undo-action');
    assert.deepEqual(await weights(), ['62.5', '', '']);
    await p.getByLabel('Set 2 weight').fill('0');
    await click('Complete set 1');
    assert.deepEqual(await weights(), ['62.5', '0', '62.5']);
    await p.click('.undo-action');
    await ev(() => {
      const sets = db.active.items[0].sets;
      sets[0].warmup = true;
      sets[1].kg = '55';
      sets.push({ ...sets[2], tag: 'drop' });
      render();
    });
    await click('Complete set 1');
    assert.deepEqual(await weights(), ['62.5', '55', '', '']);
    await click('Complete set 2');
    assert.deepEqual(await weights(), ['62.5', '55', '55', '']);
    // Only a working set can earn or trigger a weekly reward.
    await ev(() => {
      db = initial();
      db.weekTarget = 1;
      db.routines.push({ id: 'single', name: 'Single', ids: ['e0'] });
      ex('e0').sets = 1;
      start('single');
    });
    const finishSingle = async (warmup) => {
      if (warmup) {
        await click('Set 1 options');
        await p.locator('input[value=warmup]').check();
        await click('Apply');
      }
      await click('Complete set 1');
      await click('Finish workout');
      await p.waitForSelector('.summary');
    };
    await finishSingle(true);
    assert.equal(await p.locator('.streak-reward').count(), 0);
    assert.equal(await ev(() => db.workouts.length), 1);
    await click('Workout');
    assert.equal(await p.innerText('.week-target'), '0 / 1 workout');
    assert.equal(await p.locator('.week-strip .trained').count(), 0);
    await click('Statistics');
    await click('Overview');
    await click('Week');
    assert.equal(await summary.first().innerText(), '0');
    assert.equal(await summary.nth(3).innerText(), '0 wk');
    await click('Workout');
    await click('Start workout');
    await finishSingle(false);
    assert.match(await p.innerText('.streak-reward'), /Weekly goal reached/);
    await click('Workout');
    await click('Start workout');
    await finishSingle(true);
    assert.equal(await p.locator('.streak-reward').count(), 0);
    await click('Workout');
    assert.equal(await p.innerText('.week-target'), '1 / 1 workout');
    assert.equal(await p.locator('.week-strip .trained').count(), 1);
    // Starter drafts stay private until Add, including when revisiting a plan.
    const beforeStarters = await ev(() => {
      db.weekTarget = 4;
      db.routines = [];
      ex('e13').sets = 5;
      ex('e13').increment = 1.25;
      render();
      return { exercises: db.exercises, workouts: db.workouts };
    });
    const explore = () => click('Explore starter routines');
    for (const [goal, matches] of [
      [1, []], [2, ['Full Body']], [3, ['Full Body', 'Push / Pull / Legs']],
      [5, ['Upper / Lower + PPL']], [6, ['Push / Pull / Legs']], [7, []], [4, ['Upper / Lower']],
    ]) {
      await p.evaluate((n) => { db.weekTarget = n; render(); }, goal);
      await explore();
      assert.equal(await p.locator('.starter-card').count(), 4);
      assert.doesNotMatch(await p.innerText('.starter-grid'), /beginner|intermediate|advanced/i);
      assert.deepEqual(await p.locator('.starter-card:has(.starter-badge) strong').allTextContents(), matches);
      assert.deepEqual(await p.locator('.starter-badge').allTextContents(), matches.map(() => 'Matches your weekly goal'));
      if (matches.length) assert.equal(await p.locator('.starter-card strong').first().innerText(), matches[0]);
      if (goal !== 4) await click('Close');
    }
    for (const [plan, sizes] of [
      ['Full Body', [6, 6]],
      ['Upper / Lower', [7, 6, 7, 6]],
      ['Push / Pull / Legs', [6, 6, 7]],
      ['Upper / Lower + PPL', [7, 6, 6, 6, 7]],
    ]) {
      await click('View ' + plan);
      assert.deepEqual(await p.locator('.starter-row').evaluateAll((rs) =>
        rs.map((r) => r.querySelectorAll('.starter-swap').length)), sizes);
      assert.equal(await p.locator('.starter-row input:checked').count(), sizes.length);
      assert.ok(await p.locator('#editor').evaluate(el => el.scrollWidth <= el.clientWidth));
      await click('Back to plans');
    }
    await click('View Upper / Lower');
    const firstStarter = p.locator('.starter-row summary').first();
    await firstStarter.tap();
    await click('Swap Lat Pulldown');
    await click('Pull-ups');
    await click('Customize Upper A');
    await click('Customize Barbell Bench Press');
    await field('sets').fill('4');
    await click('Apply changes');
    await click('Back to plans');
    await click('View Upper / Lower');
    assert.match(await firstStarter.innerText(), /19 sets/);
    assert.equal(await ev(() => db.routines.length), 0);
    await click('Add 4 routines');
    const previewNames = p.locator('.rotation-preview li b');
    assert.deepEqual(await previewNames.allTextContents(), ['Upper A', 'Lower A', 'Upper B', 'Lower B']);
    await click('Maybe later');
    assert.ok(await ev(() => !db.rotation && db.routines.length === 4));
    const starterUpper = await ev(() => db.routines[0]);
    assert.deepEqual(starterUpper.ids, ['e13', 'e0', 'e21', 'e1', 'e4', 'e19', 'e6']);
    assert.equal(starterUpper.plans.e13.sets, 4);
    assert.equal(starterUpper.plans.e13.increment, 1.25);
    assert.equal(starterUpper.plans.e13.rest, 180);
    assert.equal(starterUpper.plans.e13.customRest, true);
    assert.equal(await p.locator('.starter-link').count(), 0);
    await click('Settings');
    await p.locator('#settings-routines summary').tap();
    await explore();
    await click('View Upper / Lower + PPL');
    assert.equal(await p.locator('.starter-row input:checked').count(), 3);
    await click('Add 3 routines');
    assert.deepEqual(await previewNames.allTextContents(), ['Push', 'Pull', 'Legs']);
    await click('Enable rotation');
    const starterRotation = await ev(() => db.routines.slice(-3).map((r) => r.id));
    assert.deepEqual(await ev(() => db.rotation), starterRotation);
    await explore();
    await click('View Upper / Lower');
    assert.equal(await p.locator('.starter-row input:checked').count(), 0);
    await p.getByLabel('Include Upper A').check();
    await click('Add 1 routine');
    assert.equal(await ev(() => db.routines.at(-1).name), 'Upper A (2)');
    assert.deepEqual(await ev(() => db.routines[0]), starterUpper);
    assert.deepEqual(await ev(() => ({ exercises: db.exercises, workouts: db.workouts })), beforeStarters);
    assert.ok(await ev(() => validBackup(db)));
    await ev(() => { ex('e38').deleted = true; });
    await explore();
    await click('View Full Body');
    assert.match(await p.innerText('.starter-row .notice'), /Hack Squat/);
    await click('Close');
    assert.equal(await ev(() => db.routines.length), 8);
    await explore();
    await click('View Full Body');
    await click('Add 2 routines');
    assert.ok(await p.locator('#editor').isHidden());
    assert.deepEqual(await ev(() => db.rotation), starterRotation);
    // A rotation is opt-in. The queue is independent of the order in Settings.
    await ev(() => {
      db = initial();
      db.setupComplete = true;
      db.routines = [
        { id: 'a', name: 'Pull day', ids: ['e0'] },
        { id: 'b', name: 'Push day', ids: ['e24'] },
        { id: 'c', name: 'Leg day', ids: ['e7'] },
      ];
      for (const id of ['e0', 'e24']) ex(id).sets = 1;
      changeTab('Settings');
    });
    const rotationSwitch = p.getByRole('switch', { name: 'Routine rotation' });
    await rotationSwitch.check();
    assert.deepEqual(await ev(() => db.rotation), ['a', 'b', 'c']);
    await rotationSwitch.uncheck();
    assert.ok(await ev(() => !db.rotation));
    const rotationToggle = p.getByRole('button', { name: 'Routine rotation', exact: true });
    const options = p.locator('#rotation-options');
    await rotationSwitch.check();
    assert.ok(await options.isHidden());
    await rotationToggle.tap();
    assert.ok(await rotationSwitch.isChecked());
    assert.ok(await options.isVisible());
    await options.getByLabel('Leg day', { exact: true }).uncheck();
    await click('About Routine rotation');
    await click('Got it');
    assert.equal(await options.locator('.rotation-warning').innerText(), '');
    await options.getByLabel('Pull day', { exact: true }).tap();
    assert.ok(await options.getByLabel('Pull day', { exact: true }).isChecked());
    assert.equal(await options.locator('.rotation-warning').innerText(), 'Keep at least two routines checked.');
    await options.getByLabel('Leg day', { exact: true }).check();
    assert.ok(await options.getByLabel('Pull day', { exact: true }).isEnabled());
    await options.getByLabel('Leg day', { exact: true }).uncheck();
    await options.getByRole('button', { name: 'Reorder Push day' }).press('ArrowUp');
    await rotationToggle.tap();
    assert.ok(await options.isHidden());
    assert.deepEqual(await ev(() => db.rotation), ['b', 'a']);
    assert.ok(await ev(() => validBackup(db)));
    await click('Workout');
    const rotationCard = p.locator('.rotation-next');
    assert.equal(await rotationCard.locator('h2').innerText(), 'Push day');
    await fit();
    await click('Preview');
    assert.equal(await p.innerText('#editor-title'), 'Push day');
    await click('Close');
    await click('Skip Push day');
    assert.equal(await rotationCard.locator('h2').innerText(), 'Pull day');
    await click('Start workout');
    await finishSingle(true);
    assert.deepEqual(await ev(() => db.rotation), ['a', 'b']);
    assert.equal(await p.locator('.save-as-routine').count(), 1);
    await click('Workout');
    await click('Start workout');
    await p.getByLabel('Set 1 reps', { exact: true }).fill('9');
    await finishSingle(false);
    assert.deepEqual(await ev(() => db.rotation), ['b', 'a']);
    assert.equal(await p.locator('.save-as-routine').count(), 0);
    assert.equal(await p.locator('.volume-hint').count(), 0);
    await click('Statistics');
    await click('Overview');
    assert.equal(await p.locator('.bodyweight-details:not([open])').count(), 1);
    await ev(() => { metric = 'total'; showExercise('e0'); });
    assert.equal(await p.locator('.bodyweight-details').count(), 0);
    await ev(() => { metric = 'strength'; render(); });
    assert.equal(await p.locator('.bodyweight-details:not([open])').count(), 1);
    await p.locator('.bodyweight-details summary').tap();
    assert.match(await p.innerText('.bodyweight-details'), /measurement/);
    await ev(() => editWorkout(db.workouts.at(-1).id));
    await click('Save edited workout');
    assert.deepEqual(await ev(() => db.rotation), ['b', 'a']);
    await click('Workout');
    await rotationCard.getByRole('button', { name: 'Start workout' }).tap();
    await finishSingle(false);
    assert.deepEqual(await ev(() => db.rotation), ['a', 'b']);
    await click('Workout');
    const actions = rotationCard.locator('.rotation-actions');
    const upNext = actions.getByRole('button', { name: /Up next/ });
    await upNext.locator('svg').tap();
    assert.equal(await p.innerText('#editor-title'), 'Routine rotation');
    const popup = p.locator('#editor');
    assert.equal(await popup.locator('.rotation-warning').innerText(), '');
    await popup.getByLabel('Pull day', { exact: true }).tap();
    assert.ok(await popup.getByLabel('Pull day', { exact: true }).isChecked());
    assert.equal(await popup.locator('.rotation-warning').innerText(), 'Keep at least two routines checked.');
    await popup.getByLabel('Leg day', { exact: true }).check();
    await popup.getByRole('button', { name: 'Reorder Push day' }).press('ArrowUp');
    assert.deepEqual(await ev(() => db.rotation), ['b', 'a', 'c']);
    await click('Close');
    await rotationCard.getByRole('heading', { name: 'Push day' }).waitFor();
    await upNext.tap();
    await popup.getByLabel('Leg day', { exact: true }).uncheck();
    await popup.getByRole('button', { name: 'Reorder Pull day' }).press('ArrowUp');
    assert.deepEqual(await ev(() => db.rotation), ['a', 'b']);
    await popup.getByRole('button', { name: 'Done', exact: true }).tap();
    await rotationCard.getByRole('heading', { name: 'Pull day' }).waitFor();
    assert.deepEqual(await ev(() => db.rotation), ['a', 'b']);
    assert.ok(await actions.getByRole('button', { name: 'Skip Pull day' }).isVisible());
    await click('Settings');
    await rotationSwitch.uncheck();
    await click('Workout');
    assert.equal(await rotationCard.count(), 0);
    assert.deepEqual(await ev(() => db.routines.map((r) => r.id)), ['a', 'b', 'c']);
    await click('Settings');
    await rotationSwitch.check();
    await click('Workout');
    await click('Edit Pull day');
    await click('Delete routine');
    await answer();
    await p.getByRole('button', { name: 'Edit Pull day', exact: true }).waitFor({ state: 'detached' });
    await p.locator('#editor').waitFor({ state: 'hidden' });
    assert.deepEqual(await ev(() => db.rotation), ['b', 'c']);
    await click('Edit Push day');
    await click('Delete routine');
    await answer();
    await p.getByRole('button', { name: 'Edit Push day', exact: true }).waitFor({ state: 'detached' });
    await p.locator('#editor').waitFor({ state: 'hidden' });
    assert.ok(await ev(() => !db.rotation && validBackup(db)));
    // Resuming on Monday must update the week without a tab change or cloud edit.
    const sunday = await ev(() => new Date(2026, 0, 4, 23, 59).getTime());
    await p.clock.setFixedTime(sunday);
    await ev(() => {
      db.workouts = [{ ...db.workouts.at(-1), date: day() }];
      db.weekTarget = 3;
      changeTab('Workout');
      window.dispatchEvent(new Event('focus'));
    });
    assert.equal(await weeklyTarget.innerText(), '1 / 3 workouts');
    await p.clock.setFixedTime(sunday + 120000);
    await ev(() => document.dispatchEvent(new Event('visibilitychange')));
    assert.equal(await p.getAttribute('#home-date', 'datetime'), '2026-01-05');
    assert.equal(await weeklyTarget.innerText(), '0 / 3 workouts');
    assert.equal(await p.locator('.week-strip .trained').count(), 0);

    // A visible page also rolls over without any lifecycle event.
    await p.clock.setFixedTime(sunday + 86400000 + 120000);
    await p.waitForSelector('#home-date[datetime="2026-01-06"]');
    await click('Start workout');
    const activeAtMidnight = await ev(() => db.active);
    await p.clock.setFixedTime(sunday + 2 * 86400000 + 120000);
    await ev(() => window.dispatchEvent(new Event('pageshow')));
    assert.deepEqual(await ev(() => db.active), activeAtMidnight);
    assert.deepEqual(errors, []);
    await require('./persistence.cjs')(b, site, serve);
    console.log(
      'Routine plans, supersets, undo, timers, equipment notes, recovery, reporting and history passed.'
    );
  } finally {
    await b.close();
  }
})().catch(require('./mobile-failure.cjs'));
