const { chromium } = require('playwright'),
  fs = require('fs'),
  http = require('http'),
  path = require('path');
const assert = require('node:assert/strict');
const server = http.createServer((req, res) => {
  let f = path.basename(new URL(req.url, 'http://127.0.0.1').pathname) || 'index.html';
  if (
    !/^[\w.-]+\.(js|html|css|json|png)$/.test(f) ||
    !fs.existsSync(f) ||
    !['png', 'css', 'js', 'json', 'html'].includes(path.extname(f).slice(1))
  )
    return res.writeHead(404).end();
  res.setHeader(
    'content-type',
    {
      js: 'text/javascript',
      css: 'text/css',
      html: 'text/html',
      png: 'image/png',
      json: 'application/json',
    }[f.split('.').pop()]
  );
  res.end(
    f === 'cloud-config.js'
      ? "window.LOCKEDIN_CONFIG={url:'https://test.supabase.co',key:'sb_publishable_fake'}"
      : fs.readFileSync(f)
  );
});
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const site = 'http://127.0.0.1:' + server.address().port + '/';
  const b = await chromium.launch({ channel: process.env.CHANNEL || 'chrome', headless: true });
  try {
    let row = null;
    const errors = [];
    const p = await b.newPage({
      viewport: { width: 375, height: 760 },
      hasTouch: true,
      isMobile: true,
      reducedMotion: 'reduce',
    });
    p.on('pageerror', (e) => errors.push(e.message));
    p.setDefaultTimeout(15000);
    await p.route('https://test.supabase.co/**', (r) => {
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
      if (q.method() !== 'GET') row = q.postDataJSON();
      return r.fulfill({ json: row ? [row] : [] });
    });
    const ev = (x) => p.evaluate(x),
      click = (name) => p.getByRole('button', { name, exact: true }).first().click();
    const login = async () => {
      await p.goto(site);
      assert.equal(await p.locator('#launch').count(), 0, 'Skip launch animation with reduced motion');
      await p.fill('[name=email]', 'demo@example.org');
      await p.fill('[name=password]', 'example-123');
      await click('Sign in');
      await p.waitForSelector('#first-run');
      await ev(() => navigator.serviceWorker.ready.then(() => true));
    };
    await login();
    await p.context().setOffline(true);
    await p.reload();
    await click('Continue');
    await p.waitForSelector('.first-routine');
    assert.deepEqual(await ev(() => [db.setupComplete, db.weekTarget, db.body]), [true, 3, []]);
    await p.reload();
    await p.waitForSelector('.first-routine');
    assert.equal(await p.locator('#first-run').count(), 0);

    await p.locator('.week-target').tap();
    await p.fill('[name=frequency]', '1');
    await click('Save targets');
    await click('+ Create routine');
    await p.fill('#editor [name=name]', 'Offline routine');
    await p.locator('.routine-chooser .list-item').filter({ hasText: 'Pull-ups' }).tap();
    await p.locator('.routine-chooser .list-item').filter({ hasText: 'Seated Cable Row' }).tap();
    await click('Review routine (2)');
    await click('Save routine');
    await click('Start workout');
    await p.locator('.weight-tip').click();
    await p.locator('#editor [name=weight]').fill('80,5');
    await click('Save bodyweight');
    assert.equal(await p.locator('.weight-tip').count(), 0);
    assert.deepEqual(await ev(() => db.body), [{ date: await ev(() => day()), v: 80.5 }]);
    await click('Complete set 1');
    await click('Settings');
    await p.getByRole('switch', { name: 'LockedIn Coach', exact: true }).tap();
    await p.reload();
    await p.waitForSelector('#timer');
    assert.equal(await ev(() => count(db.active)), 1);
    assert.equal(await ev(() => coachEnabled()), false);
    assert.equal(await ev(() => navigator.onLine), false);
    await click('Complete set 2');
    await click('Finish workout');
    await p.click('#notice button[value=accept]');
    await p.waitForSelector('.summary');
    assert.match(await p.innerText('.streak-reward'), /Weekly goal reached/);
    await click('Save as routine');
    await p.fill('#editor [name=name]', 'Short workout');
    await click('Save routine');
    await click('Statistics');
    await click('Exercise');
    assert.equal(await p.innerText('#progress-choice'), 'Pull-ups');
    await p.click('#progress-choice');
    await click('Seated Cable Row');
    await p.reload();
    await click('Statistics');
    await click('Exercise');
    assert.equal(await p.innerText('#progress-choice'), 'Seated Cable Row');
    await click('Settings');
    const { open, menu } = require('./picker.cjs')(p);
    await p.locator('#settings-rest summary').tap();
    await open('Default rest duration');
    await p.touchscreen.tap(2, 2);
    assert.ok(await menu.isHidden());
    await p.locator('#settings-routines summary').tap();
    await click('Explore starter routines');
    await click('View Full Body');
    await click('Add 2 routines');
    await click('Close');
    assert.ok(await ev(() => !db.rotation));
    await p.getByRole('switch', { name: 'Routine rotation' }).check();
    await click('Workout');
    await click('Skip Offline routine');
    await p.reload();
    await p.waitForSelector('.routine');
    assert.equal(await ev(() => db.routines[2].name), 'Full Body A');
    assert.equal(await p.innerText('.rotation-next h2'), 'Short workout');
    await click('Settings');
    await p.click('#settings-backups summary');
    await p.waitForFunction(async () => (await copiesFor(archiveOwner())).length > 0);
    await click('Automatic backups');
    await p.waitForSelector('#editor .list-item');
    await click('Close');
    await p.context().setOffline(false);
    await p.waitForFunction(() => document.querySelector('#sync-status').textContent.includes('Synced'));
    assert.equal(row.data.workouts.length, 1);
    assert.equal(row.data.setupComplete, true);
    assert.equal(row.data.routines[3].name, 'Full Body B');
    assert.equal(row.data.routines[3].plans.e38.rest, 120);
    assert.equal(row.data.coachEnabled, false);
    assert.equal(row.data.body[0].v, 80.5);
    assert.equal(row.data.routines[0].name, 'Offline routine');
    assert.equal(row.data.routines[1].name, 'Short workout');
    assert.equal(row.data.rotation[0], row.data.routines[1].id);
    assert.deepEqual(row.data.routines[1].ids, ['e0']);

    // The local checkpoint must still include the plan and rotation after their references are pruned.
    await p.context().setOffline(true);
    const beforeDeletion = await ev(() => db);
    await p.click('#settings-library summary');
    await click('Pull-ups');
    await click('Delete exercise');
    await p.click('#notice button[value=accept]');
    await p.waitForFunction(() => db.exercises[0].deleted);
    assert.deepEqual(await ev(() => db.routines[1].ids), []);
    assert.ok(await ev(() => !db.rotation.includes(db.routines[1].id)));
    assert.deepEqual(await ev(() => db.workouts), beforeDeletion.workouts);
    const checkpoint = await ev(async () => (await copiesFor(archiveOwner()))[0].data);
    assert.deepEqual(checkpoint, beforeDeletion);
    assert.ok(await p.evaluate((log) => validBackup(log), checkpoint));
    await p.context().setOffline(false);
    await p.waitForFunction(() => document.querySelector('#sync-status').textContent.includes('Synced'));
    assert.deepEqual(row.data.routines[1].ids, []);
    assert.deepEqual(errors, []);
    console.log('Service worker offline reopening and reconnect passed.');
  } finally {
    await b.close();
  }
})()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => server.close());
