'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');

// Use a clean origin and a fake account throughout, including during migration.
module.exports = async function checkPersistence(browser, site, serve) {
  const page = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  const errors = [];
  const transfers = [];
  let row,
    writes = 0;
  page.on('pageerror', (error) => errors.push(error.message));
  page.setDefaultTimeout(15000);
  await page.route(site + '**', serve);
  await page.route('https://test.supabase.co/**', (route) => {
    const request = route.request();
    if (request.method() !== 'GET') {
      writes++;
      row = request.postDataJSON();
    }
    if (!row) return route.fulfill({ json: [] });
    const select = new URL(request.url()).searchParams.get('select');
    const response = select === 'updated_at' ? { updated_at: row.updated_at } : row;
    transfers.push({
      method: request.method(),
      select,
      bytes: Buffer.byteLength(JSON.stringify([response])),
    });
    return route.fulfill({ json: [response] });
  });
  const ev = (fn) => page.evaluate(fn);
  const synced = () =>
    page.waitForFunction(() => document.querySelector('#sync-status').textContent.includes('Synced'));
  const download = async (selector) => {
    const [file] = await Promise.all([page.waitForEvent('download'), page.click(selector)]);
    return JSON.parse(await fs.readFile(await file.path(), 'utf8'));
  };
  const failCommit = () =>
    ev(() => {
      const commit = IDBTransaction.prototype.commit;
      IDBTransaction.prototype.commit = function () {
        if (this.db !== logStore) return commit.call(this);
        IDBTransaction.prototype.commit = commit;
        this.abort();
      };
    });
  try {
    await page.goto(site);
    await page.waitForSelector('#cloud-login');
    row = await ev(() => {
      const log = initial();
      log.setupComplete = true;
      log.weekTarget = 3;
      log.workouts = [
        {
          id: 'existing',
          name: 'First workout',
          date: day(),
          started: Date.now() - 600000,
          duration: -90,
          items: [{ id: 'e0', sets: [{ done: true, kg: 0, reps: 6 }] }],
        },
      ];
      const stamp = '2025-01-01T00:00:00Z';
      localStorage.setItem(KEY, JSON.stringify(log));
      localStorage.setItem(metaKey, JSON.stringify({ owner: 'tester', base: log, stamp }));
      localStorage.setItem(recoveryKey, JSON.stringify({ data: { ...log, weekTarget: 2 } }));
      localStorage.setItem(
        syncPrefix + 'session',
        JSON.stringify({
          access_token: 'mock',
          expires_at: Date.now() / 1000 + 3600,
          user: { id: 'tester' },
        })
      );
      return { data: log, updated_at: stamp };
    });
    // Interrupt the first migration. The old records must survive intact and
    // the app must not try to upload a new log.
    await page.addInitScript(() => {
      if (sessionStorage.getItem('interrupted')) return;
      sessionStorage.setItem('interrupted', '1');
      IDBTransaction.prototype.commit = function () {
        this.abort();
      };
    });
    await page.reload();
    await page.getByText('Could not open device storage').waitFor();
    assert.ok(await ev(() => [KEY, metaKey, recoveryKey].every((k) => localStorage.getItem(k))));
    assert.equal(writes, 0);
    await page.reload();
    await synced();
    assert.equal(writes, 0);
    assert.ok(await ev(() => [KEY, metaKey, recoveryKey].every((k) => !localStorage.getItem(k))));
    assert.equal(await ev(async () => JSON.parse((await readRecords(KEY))[0]).workouts[0].duration), 0);
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.click('#settings-account summary');
    assert.equal((await download('#recover')).weekTarget, 2);

    // A failed local transaction preserves the last good record and exposes
    // the current in-memory log for export. Retry must commit before syncing.
    await failCommit();
    await page.getByRole('switch', { name: 'LockedIn Coach' }).click();
    await page.waitForSelector('#save-warning');
    assert.equal(await page.innerText('#account-state'), 'Not synced');
    assert.equal(await ev(async () => JSON.parse((await readRecords(KEY))[0]).coachEnabled), undefined);
    assert.equal((await download('#save-warning button:last-child')).coachEnabled, false);
    await ev(() => window.dispatchEvent(new Event('focus')));
    assert.equal(writes, 0);
    await page.click('#save-warning button:first-child');
    await page.waitForSelector('#save-warning', { state: 'hidden' });
    await page.click('#sync-now');
    await synced();
    assert.equal(row.data.coachEnabled, false);
    assert.equal(writes, 1);
    assert.equal(transfers.find((t) => t.method === 'PATCH').select, 'updated_at');

    // A broken sync record cannot invalidate the log or justify an upload.
    // With equal copies, rebuild the baseline from a full read, even if its old stamp matched.
    for (const damaged of [
      '{"owner":"tester",',
      JSON.stringify({ owner: 'tester', stamp: row.updated_at, base: { version: 1 } }),
    ]) {
      await page.evaluate((value) => writeRecords({ [metaKey]: value }), damaged);
      const before = transfers.length;
      await page.reload();
      await synced();
      assert.equal(transfers[before].select, 'data,updated_at');
      assert.deepEqual(await ev(async () => JSON.parse((await readRecords(metaKey))[0]).base), row.data);
      assert.deepEqual(await ev(() => db), row.data);
      assert.equal(writes, 1);
    }

    // Dismissing the keyboard leaves an unfinished measurement while another device syncs.
    await page.getByRole('button', { name: 'Statistics', exact: true }).click();
    await page.getByRole('button', { name: 'Body', exact: true }).click();
    const form = page.locator('#measurement-form');
    await form.locator('[name=date]').fill('2025-01-03');
    await form.locator('[name=weight]').fill('82,1');
    await form.locator('summary').click();
    await form.locator('[name=arm]').fill('34');
    await form.locator('[name=arm]').blur();
    row.data.body = [{ date: '2025-01-02', v: 75 }];
    row.updated_at = new Date(Date.parse(row.updated_at) + 1000).toISOString();
    await ev(() => window.dispatchEvent(new Event('focus')));
    await page.waitForFunction(() => db.body.some((entry) => entry.v === 75));
    await synced();
    assert.deepEqual(await ev(() => db.body), row.data.body);
    assert.equal(await form.locator('[name=date]').inputValue(), '2025-01-03');
    assert.equal(await form.locator('[name=weight]').inputValue(), '82,1');
    assert.ok(await form.locator('[name=arm]').isVisible());
    assert.equal(await form.locator('[name=arm]').inputValue(), '34');
    assert.equal(writes, 1);

    // A second account cannot see the log even if the baseline is unreadable.
    const session = await ev(async () => {
      const key = syncPrefix + 'session';
      const current = localStorage.getItem(key);
      localStorage.setItem(key, JSON.stringify({ ...JSON.parse(current), user: { id: 'other' } }));
      await writeRecords({ [metaKey]: '{broken' });
      return current;
    });
    await page.reload();
    await page.waitForSelector('#cloud-login');
    assert.ok(await page.locator('#app').isHidden());
    await page.evaluate((current) => localStorage.setItem(syncPrefix + 'session', current), session);

    // Keep local editing available offline and require a decision when the two copies differ.
    await page.context().setOffline(true);
    await page.reload();
    await page.waitForSelector('.week-target');
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('switch', { name: 'LockedIn Coach' }).click();
    await ev(() => waitForSave());
    const savedRow = row;
    row = null;
    await page.context().setOffline(false);
    await page.getByText(/Cloud row is missing/).first().waitFor();
    assert.equal(writes, 1);
    assert.equal(await ev(() => db.coachEnabled), true);
    row = savedRow;
    await page.reload();
    await page.waitForSelector('#keep-cloud');
    assert.equal((await download('#save-local')).coachEnabled, true);
    assert.equal((await download('#save-cloud')).coachEnabled, false);
    assert.equal(writes, 1);
    await page.click('#keep-cloud');
    await page.click('#notice button[value=accept]');
    await synced();
    assert.deepEqual(await ev(() => db), row.data);
    assert.equal(writes, 1);
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.click('#settings-account summary');

    // A normal-sized routine repeated 1,000 times exceeds the old quota when
    // all three copies are present. Exercise two real download transactions.
    const sample = await ev(() => {
      const routine = { id: 'upper', ...starterDraft('Upper A').routine };
      db.routines.push(routine);
      const w = { ...db.workouts[0], routineId: routine.id };
      w.items = routine.ids.map((id) => {
        const item = newItem(id, w);
        for (const set of item.sets) Object.assign(set, { kg: 40, done: true, sid: uid() });
        return item;
      });
      db.routines.pop();
      return { routine, w };
    });
    row.data.routines = [sample.routine];
    row.data.workouts = Array.from({ length: 1000 }, (_, i) => ({
      ...sample.w,
      id: 'w' + i,
      started: sample.w.started - i * 86400000,
      date: new Date(sample.w.started - (i + 1) * 86400000).toISOString().slice(0, 10),
    }));
    const advance = () => {
      row.updated_at = new Date(Date.parse(row.updated_at) + 1000).toISOString();
    };
    advance();
    await page.click('#sync-now');
    await synced();
    assert.equal(await ev(() => db.workouts.length), 1000);
    const fullSize = transfers.at(-1).bytes;
    assert.ok(fullSize > 1024 * 1024);
    row.data.weekTarget = 6;
    advance();
    await failCommit();
    await page.click('#sync-now');
    await page.getByText('Not synced', { exact: true }).waitFor();
    assert.deepEqual(
      await ev(async () => {
        const [local, meta, recovery] = await readRecords(KEY, metaKey, recoveryKey);
        return [
          db.weekTarget,
          JSON.parse(local).weekTarget,
          JSON.parse(meta).base.weekTarget,
          JSON.parse(recovery).data.workouts.length,
        ];
      }),
      [3, 3, 3, 1]
    );
    await page.click('#sync-now');
    await synced();
    assert.ok(
      await ev(async () => {
        const records = await readRecords(KEY, metaKey, recoveryKey);
        return (
          records.join('').length > 5 * 1024 * 1024 &&
          JSON.parse(records[2]).data.workouts.length === 1000
        );
      })
    );
    const beforeReload = transfers.length;
    await page.reload();
    await synced();
    const checks = transfers.slice(beforeReload);
    assert.ok(checks.length && checks.every((t) => t.select === 'updated_at' && t.bytes < 100));
    console.log(
      `Unchanged log check used ${checks[0].bytes} bytes instead of ${fullSize} in the mock response.`
    );
    assert.deepEqual(await ev(() => [db.workouts.length, db.weekTarget, validBackup(db)]), [
      1000,
      6,
      true,
    ]);
    assert.equal(writes, 1);
    assert.deepEqual(errors, []);
    console.log('Migration, save failures, recovery, retry and 1,000-workout sync passed.');
  } finally {
    await page.close();
  }
};
