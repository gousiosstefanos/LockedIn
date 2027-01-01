'use strict';
function startCloud(meta) {
  const cfg = window.LOCKEDIN_CONFIG || {},
    root = String(cfg.url || '').replace(/\/$/, ''),
    key = String(cfg.key || '');
  const panel = document.querySelector('#cloud-panel');
  const prefix = syncPrefix;
  const get = (k) => {
    try {
      return JSON.parse(localStorage.getItem(prefix + k));
    } catch {
      return null;
    }
  };
  const put = (k, v) => localStorage.setItem(prefix + k, JSON.stringify(v));
  let session = get('session'),
    checkPendingSetup = db.setupComplete === false && navigator.onLine,
    busy = false,
    conflict = null,
    changedTimer,
    message = '',
    stopped = false;
  if (session && meta?.owner && meta.owner !== session.user?.id) session = null;
  const configured =
    /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(root) &&
    key.startsWith('sb_publishable_') &&
    !key.includes('REPLACE_ME');
  // Email links never sign a different user into this browser's local log.
  if (configured && handleEmailLink()) return;
  let recoveryRequired = storageProblem === 'unreadable' || (storageProblem === 'missing' && !!meta);
  let recoveredRow = null;
  function recoveryPanel() {
    panel.innerHTML =
      '<section><h2>Recover your training log</h2><p>The saved log is missing or unreadable. Uploads are paused. ' +
      esc(message) +
      '</p><div class="cloud-actions"><button id="retry-recovery">Check cloud</button><button id="copies">Automatic backups</button></div><label>Restore from backup (JSON)<input type="file" accept=".json"></label></section>';
    if (recoveredRow && !busy) {
      const use = document.createElement('button');
      use.textContent = 'Restore cloud · ' + recoveredRow.data.workouts.length + ' workouts';
      use.onclick = async () => {
        try {
          await apply(recoveredRow.data, recoveredRow.updated_at);
          recoveryRequired = false;
          message = '';
          show();
          sync();
        } catch {
          showNotice(
            'Could not restore',
            'Free up browser storage and retry. The cloud copy has not been changed.'
          );
        }
      };
      panel.querySelector('.cloud-actions').prepend(use);
    }
    panel.querySelector('input').disabled = busy;
    panel.querySelector('#retry-recovery').disabled = busy || !navigator.onLine;
    panel.querySelector('#retry-recovery').onclick = () => sync();
    panel.querySelector('#copies').onclick = viewCopies;
    panel.querySelector('input').onchange = async (e) => {
      await importJSON(e.target);
      if (!storageProblem) {
        recoveryRequired = false;
        show();
        sync();
      }
    };
  }

  function handleEmailLink() {
    const params = new URLSearchParams(location.hash.slice(1));
    const type = params.get('type');
    const access = params.get('access_token');
    const supported = type === 'invite' || type === 'recovery';
    if (!access && !params.has('error') && !supported && !params.has('invite')) return false;
    history.replaceState(null, '', location.pathname + location.search);
    if (params.get('invite')) {
      manualInvite(params.get('invite'));
      return true;
    }
    if (!access || !supported || params.has('error')) {
      linkMessage('Link unavailable', 'This link is invalid or has expired. Ask for a new link.');
    } else setupPassword(access, type);
    return true;
  }
  function manualInvite(tokenHash) {
    panel.innerHTML = `<section class="cloud-login"><h1>You’re invited.</h1>
      <p>Continue to confirm your LockedIn invitation and choose a password.</p>
      <p class="cloud-error" role="alert"></p>
      <button class="primary full">Continue</button>
      <button class="plain full">Cancel</button></section>`;
    const [accept, cancel] = panel.querySelectorAll('button');
    cancel.onclick = () => location.reload();
    accept.onclick = async () => {
      if (accept.disabled) return;
      accept.disabled = cancel.disabled = true;
      accept.textContent = 'Checking invitation…';
      try {
        const result = await request('/auth/v1/verify', 'POST', {
          type: 'invite',
          token_hash: tokenHash,
        });
        if (!result?.access_token || !result.user?.email || !result.user.id) throw Error();
        setupPassword(result.access_token, 'invite', result.user);
      } catch (e) {
        if ([400, 401, 403, 422].includes(e.status)) {
          linkMessage(
            'Invitation unavailable',
            'This link has expired or was already used. Ask for a new invitation.'
          );
          return;
        }
        panel.querySelector('[role=alert]').textContent =
          'Could not check the invitation. Please try again.';
        accept.textContent = 'Continue';
        accept.disabled = cancel.disabled = false;
      }
    };
  }
  function linkMessage(title, detail) {
    panel.innerHTML = `<section class="cloud-login"><h1>${esc(title)}</h1>
      <p role="status">${esc(detail)}</p>
      <button class="full">Return to LockedIn</button></section>`;
    panel.querySelector('button').onclick = () => location.reload();
  }
  async function setupPassword(access, type, verifiedUser) {
    panel.innerHTML = '<p role="status">Checking your link…</p>';
    let user;
    try {
      user = verifiedUser || (await request('/auth/v1/user', 'GET', undefined, access));
      if (!user?.id || !user.email) throw Error();
    } catch (error) {
      linkMessage(
        'Could not verify this link',
        error.status
          ? 'Ask for a new link if this one has expired.'
          : 'Check your connection and open the email link again.'
      );
      return;
    }
    panel.innerHTML = `<section class="cloud-login">
      <h1>${type === 'invite' ? 'Welcome to LockedIn' : 'Reset your password'}</h1>
      <p>Set a password for <strong>${esc(user.email)}</strong>.</p>
      <form method="post">
        <label>New password<input type="password" name="password" autocomplete="new-password" minlength="8" required></label>
        <small>Use at least 8 characters.</small>
        <label>Confirm password<input type="password" name="confirmation" autocomplete="new-password" required></label>
        <p class="cloud-error" role="alert"></p>
        <button class="primary full">Set password</button>
      </form>
      <button class="plain full" type="button">Cancel</button>
    </section>`;
    const form = panel.querySelector('form');
    const error = form.querySelector('[role=alert]');
    const submit = form.querySelector('button');
    const cancel = panel.querySelector('.plain');
    cancel.onclick = () => location.reload();
    form.onsubmit = async (event) => {
      event.preventDefault();
      if (submit.disabled) return;
      const password = form.elements.password.value;
      if (password !== form.elements.confirmation.value) {
        error.textContent = 'Passwords don’t match. Please try again.';
        return;
      }
      error.textContent = '';
      submit.disabled = cancel.disabled = true;
      submit.textContent = 'Saving…';
      try {
        await request('/auth/v1/user', 'PUT', { password }, access);
      } catch (e) {
        error.textContent =
          e.status === 401 || e.status === 403
            ? 'This link has expired. Request a new one.'
            : e.status
              ? e.message
              : 'Check your connection and try again.';
        submit.disabled = cancel.disabled = false;
        submit.textContent = 'Set password';
        return;
      }
      const owner = meta?.owner || session?.user?.id;
      linkMessage(
        'Password saved',
        owner && owner !== user.id
          ? 'This browser is linked to another account. Sign in on your own device with your email and new password.'
          : 'You can now sign in with your email and new password.'
      );
    };
  }
  const snapshot = () => JSON.stringify(db);
  // Canonical comparisons survive PostgreSQL JSONB key reordering.
  const canonical = (x) =>
    Array.isArray(x)
      ? '[' + x.map(canonical).join(',') + ']'
      : x && typeof x === 'object'
        ? '{' +
          Object.keys(x)
            .sort()
            .map((k) => JSON.stringify(k) + ':' + canonical(x[k]))
            .join(',') +
          '}'
        : JSON.stringify(x);
  const equal = (a, b) => canonical(a) === canonical(b);
  const meaningful = (x) => !equal(x, initial());
  const good = validBackup;
  function recoveryRecord(x) {
    return JSON.stringify({ date: new Date().toISOString(), data: x });
  }
  async function updateMeta(base, stamp, install = false) {
    const next = { owner: session.user.id, base, stamp };
    const records = { [metaKey]: JSON.stringify(next), [ownerKey]: next.owner };
    if (install) {
      if (!storageProblem) {
        archiveCopy(db, 'Before cloud update');
        records[recoveryKey] = recoveryRecord(db);
      }
      await replaceLocalLog(structuredClone(base), records);
    } else {
      await writeRecords(records);
    }
    meta = next;
  }
  async function apply(x, stamp) {
    if (!good(x)) throw Error('Cloud data has an unexpected format. No data replaced.');
    await updateMeta(x, stamp, true);
    resetView();
  }
  function setSession(s) {
    session = {
      access_token: s.access_token,
      refresh_token: s.refresh_token,
      expires_at: s.expires_at || Math.floor(Date.now() / 1000) + s.expires_in,
      user: s.user || session?.user,
    };
    if (!session.user?.id) throw Error('Missing account identifier');
    put('session', session);
  }
  async function request(path, method = 'GET', body, token, extra = {}) {
    const headers = { apikey: key, 'Content-Type': 'application/json', ...extra };
    if (token) headers.Authorization = 'Bearer ' + token;
    const r = await fetch(root + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
    });
    const raw = await r.text();
    let data;
    try {
      data = raw ? JSON.parse(raw) : null;
    } catch {
      data = null;
    }
    if (!r.ok) {
      const e = Error(
        data?.msg || data?.message || data?.error_description || 'Request failed (' + r.status + ')'
      );
      e.status = r.status;
      throw e;
    }
    return data;
  }
  let refreshing;
  function token() {
    return (refreshing ??= getToken().finally(() => {
      refreshing = null;
    }));
  }
  async function getToken() {
    if (!session) throw Error('Sign in first');
    if (session.expires_at > Date.now() / 1000 + 60) return session.access_token;
    try {
      setSession(
        await request('/auth/v1/token?grant_type=refresh_token', 'POST', {
          refresh_token: session.refresh_token,
        })
      );
      return session.access_token;
    } catch (e) {
      if ([400, 401, 403].includes(e.status)) {
        session = null;
        put('session', null);
        show();
      }
      throw e;
    }
  }
  const path = (owner = session.user.id) => '/rest/v1/gym_data?user_id=eq.' + encodeURIComponent(owner);
  async function read(t, checkVersion = false, owner = session.user.id) {
    // The same version used for conditional writes also lets us reuse the
    // last confirmed log instead of downloading every workout on each poll.
    if (
      checkVersion &&
      !recoveryRequired &&
      meta?.stamp &&
      meta.owner === session.user.id &&
      good(meta.base)
    ) {
      const versions = await request(path() + '&select=updated_at', 'GET', undefined, t);
      if (!versions.length) return null;
      if (versions[0].updated_at === meta.stamp) return { data: meta.base, updated_at: meta.stamp };
    }
    const rows = await request(path(owner) + '&select=data,updated_at', 'GET', undefined, t);
    repairDurations(rows[0]?.data);
    upgradeLog(rows[0]?.data);
    return rows[0] || null;
  }
  async function write(t, x, row, install = false) {
    const stamp = new Date(Math.max(Date.now(), row ? Date.parse(row.updated_at) + 1 : 0)).toISOString();
    const value = { user_id: session.user.id, data: x, updated_at: stamp };
    const result = await request(
      row
        ? path() + '&updated_at=eq.' + encodeURIComponent(row.updated_at) + '&select=updated_at'
        : '/rest/v1/gym_data?select=updated_at',
      row ? 'PATCH' : 'POST',
      value,
      t,
      { Prefer: 'return=representation' }
    );
    if (!Array.isArray(result) || result.length !== 1 || !result[0]?.updated_at)
      throw Error('Cloud changed during sync. Retry to compare both versions.');
    await updateMeta(x, result[0].updated_at, install);
  }
  async function finishSetup(weekTarget, weight) {
    if (!session || stopped || conflict || recoveryRequired || db.setupComplete !== false) return;
    const next = { ...db, weekTarget, setupComplete: true };
    if (weight != null) next.body = [...db.body, { date: day(), v: weight }];
    try {
      await replaceLocalLog(next);
    } catch {
      return showNotice('Could not save setup', 'Free up storage on this device and try again.');
    }
    message = 'Changes pending';
    changeTab('Workout');
    const heading = app.querySelector('h1');
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    if (busy) schedule();
    else sync();
  }
  function show() {
    // A blank device may belong to a returning user. Wait for the first cloud read.
    const checking =
      session &&
      !conflict &&
      !recoveryRequired &&
      !meta?.damaged &&
      ((!meta?.stamp && !meaningful(db)) ||
        (checkPendingSetup && navigator.onLine && db.setupComplete === false));
    const locked = recoveryRequired || !session || !configured || stopped || checking;
    const badge = document.querySelector('#sync-status');
    document.body.classList.toggle('cloud-locked', locked);
    showFirstRun(!locked && !conflict && db.setupComplete === false, finishSetup);
    if (locked) {
      refreshScreenLock();
      badge.hidden = true;
      closePicker();
      dialog.close();
      if (notice.open) notice.close('cancel');
      document.querySelector('#toast').hidden = true;
      document.querySelector('#timer').hidden = true;
    }
    if (!configured) {
      panel.innerHTML =
        '<section class="cloud-login"><h2>Connect LockedIn</h2><p>Enter your project URL and publishable key in cloud-config.js, then refresh.</p></section>';
      return;
    }
    if (stopped) {
      panel.innerHTML =
        '<section><p>Another tab changed LockedIn. Reload this tab before continuing.</p><button onclick="location.reload()">Reload</button></section>';
      return;
    }
    if (!session) {
      panel.innerHTML = `<section class="cloud-login"><h1>Welcome back.</h1><p class="muted">Sign in to your private training log.</p><form id="cloud-login"><label>Email<input type="email" name="email" autocomplete="username" required></label><label>Password<input type="password" name="password" autocomplete="current-password" required></label><button class="primary full" ${busy ? 'disabled' : ''}>${busy ? 'Signing in…' : 'Sign in'}</button></form><button class="plain full" id="forgot">Forgot password?</button><p class="cloud-error" role="status">${esc(message)}</p></section>`;
      panel.querySelector('form').onsubmit = login;
      panel.querySelector('#forgot').onclick = requestReset;
      return;
    }
    if (recoveryRequired) {
      recoveryPanel();
      return;
    }
    if (checking) {
      if (busy) {
        panel.innerHTML = '<p class="muted" role="status">Loading your training log…</p>';
        return;
      }
      panel.innerHTML = `<section class="cloud-login"><h2>Connect to load your training log</h2>
        <p class="muted" role="status">${navigator.onLine ? esc(message) : 'Check your connection and try again.'}</p>
        <button class="primary full" id="retry-load">Try again</button>
        <button class="plain full" id="sign-out">Sign out</button></section>`;
      panel.querySelector('#retry-load').onclick = () => sync();
      panel.querySelector('#sign-out').onclick = logout;
      return;
    }
    const status = saveFailed
      ? 'Not synced. Changes are only in memory. Retry saving or download a backup.'
      : navigator.onLine
        ? message || 'Checking cloud…'
        : 'Offline · changes saved on this device';
    const synced = navigator.onLine && !conflict && status.startsWith('Synced');
    const state = saveFailed
      ? 'Not synced'
      : conflict
        ? 'Conflict'
        : !navigator.onLine
          ? 'Offline'
          : busy
            ? 'Syncing'
            : synced
              ? 'Synced'
              : status.startsWith('Not synced')
                ? 'Not synced'
                : 'Pending';
    badge.textContent = '● ' + state;
    badge.setAttribute('aria-label', state + ' · Open account and sync');
    badge.hidden = !['Offline', 'Not synced', 'Conflict'].includes(state);
    badge.classList.toggle('offline', state === 'Offline');
    badge.title = status;
    const showStatus =
      !saveFailed &&
      !busy &&
      !synced &&
      navigator.onLine &&
      status !== 'Changes pending' &&
      status !== 'Checking cloud…';
    panel.innerHTML = conflict
      ? `<section><h2>Sync conflict</h2>
      <p class="notice">Both versions differ. Export a backup before choosing. This replaces one entire version.</p>
      <p class="cloud-error">${esc(status)}</p>
      <div class="cloud-actions"><button id="keep-local">Keep this device</button>
        <button id="keep-cloud">Use cloud version</button><button id="save-cloud">Export cloud backup</button>
        <button id="save-local">Export local backup</button></div></section>`
      : showStatus
        ? `<p role="status" class="notice">${esc(status)}</p>`
        : '';
    if (conflict) {
      panel.querySelector('#keep-local').disabled = saveFailed;
      panel.querySelector('#keep-cloud').disabled = saveFailed;
      panel.querySelector('#keep-local').onclick = () => resolve('local');
      panel.querySelector('#keep-cloud').onclick = () => resolve('cloud');
      panel.querySelector('#save-local').onclick = exportJSON;
      panel.querySelector('#save-cloud').onclick = () =>
        download(
          'LockedIn-cloud-backup.json',
          JSON.stringify(conflict.data, null, 2),
          'application/json'
        );
    }
    const account = document.querySelector('#account');
    if (!account) return;
    document.querySelector('#account-state').textContent = state;
    if (!account.hasChildNodes())
      account.innerHTML = `<strong>${esc(session.user.email || 'Signed in')}</strong>
      <p class="muted">Your changes sync automatically across devices when you’re online.</p>
      <p class="cloud-status" role="status"></p>
      <div class="cloud-actions"><button id="sync-now">Sync now</button>
        <button id="sign-out">Sign out</button>
        <button id="recover">Export recovery copy</button></div>`;
    const detail = account.querySelector('.cloud-status');
    detail.dataset.state = state;
    detail.textContent =
      conflict && !saveFailed ? 'Sync conflict. Choose which version to keep above.' : status;
    account.querySelector('#sync-now').disabled =
      busy || (!saveFailed && (!navigator.onLine || !!conflict));
    account.querySelector('#sync-now').textContent = saveFailed ? 'Retry save' : 'Sync now';
    account.querySelector('#sign-out').disabled = busy || saveFailed;
    account.querySelector('#sync-now').onclick = () => (saveFailed ? save() : sync());
    account.querySelector('#sign-out').onclick = logout;
    account.querySelector('#recover').onclick = async () => {
      try {
        const [raw] = await readRecords(recoveryKey);
        if (!raw)
          return showNotice('No recovery copy', 'There’s no recovery copy available to export yet.');
        download(
          'LockedIn-recovery.json',
          JSON.stringify(JSON.parse(raw).data, null, 2),
          'application/json'
        );
      } catch {
        showNotice('Recovery copy unavailable', 'Could not read the recovery copy on this device.');
      }
    };
  }
  async function requestReset() {
    const email = panel.querySelector('[name=email]'),
      button = panel.querySelector('#forgot'),
      status = panel.querySelector('[role=status]');
    if (!email.reportValidity()) return;
    button.disabled = true;
    try {
      await request(
        '/auth/v1/recover?redirect_to=' + encodeURIComponent(location.origin + location.pathname),
        'POST',
        { email: email.value.trim() }
      );
      status.textContent = 'If your account exists, check your email for a password reset link.';
    } catch {
      status.textContent = 'Could not request an email. Try later or contact the owner.';
    } finally {
      button.disabled = false;
    }
  }
  async function login(e) {
    e.preventDefault();
    if (busy) return;
    const f = new FormData(e.target);
    busy = true;
    message = '';
    show();
    try {
      const s = await request('/auth/v1/token?grant_type=password', 'POST', {
        email: f.get('email'),
        password: f.get('password'),
      });
      if (meta?.damaged && !meta.owner) {
        // A signed-out legacy install may have lost its only account identifier.
        // Verify a matching copy before exposing the local log to a new session.
        const row = await read(s.access_token, false, s.user.id);
        if (storageProblem || !row || !good(row.data) || !equal(db, row.data))
          throw Error('Could not verify the owner of the saved log. Sign in with the original account or contact support.');
        meta.owner = s.user.id;
      }
      if (meta && meta.owner !== s.user.id)
        throw Error(
          'This device is linked to a different account. Export its data before switching accounts.'
        );
      setSession(s);
      checkPendingSetup = db.setupComplete === false;
      message = 'Signed in. Checking cloud…';
    } catch (e) {
      message = e.message;
    } finally {
      busy = false;
      show();
    }
    if (session) sync();
  }
  function flagConflict(row, detail) {
    conflict = row;
    message = detail;
  }
  async function downloadLatest(row) {
    if (
      pickerDialog.open ||
      dialog.open ||
      notice.open ||
      document.activeElement?.matches('#app input,#app textarea,#app select')
    ) {
      message = 'Cloud download deferred until you finish editing.';
      return false;
    }
    // Dismissing a phone keyboard blurs the input without saving it. Keep the
    // original controls (including the date and optional fields) across this refresh.
    const measurements = app.querySelector('#measurement-form');
    await apply(row.data, row.updated_at);
    if (measurements) app.querySelector('#measurement-form')?.replaceWith(measurements);
    return true;
  }
  // An absent or unreadable local log is never a request to delete cloud data.
  async function reconcile(t, row) {
    if (meta && meta.owner !== session.user.id)
      throw Error('Local data belongs to a different account.');
    if (recoveryRequired) {
      recoveredRow = row && good(row.data) ? row : null;
      message = recoveredRow
        ? 'Choose a copy to restore.'
        : 'No usable cloud copy. Select a local backup.';
      return false;
    }
    const local = JSON.parse(snapshot());
    if (!good(local)) throw Error('Local log needs review. Export a backup.');
    if (!row) {
      if (meta)
        throw Error('Cloud row is missing. Local data preserved. Contact support before restoring.');
      // Only a newly created, pristine account opts in. Older logs have no setup flag.
      const newAccount = !meaningful(local);
      if (newAccount) local.setupComplete = false;
      await write(t, local, null, newAccount);
      return true;
    }
    if (!good(row.data)) throw Error('Unexpected cloud format. Local data preserved.');
    if (equal(local, row.data)) {
      if (storageProblem === 'missing') await apply(local, row.updated_at);
      else if (meta?.stamp !== row.updated_at || !equal(local, meta?.base))
        await updateMeta(local, row.updated_at);
      return true;
    }
    if (meta?.damaged)
      return flagConflict(row, 'The last sync record is damaged. Your device and cloud logs differ. Choose which copy to keep.');
    if (!meta?.stamp) {
      if (!meaningful(local)) return downloadLatest(row);
      return flagConflict(row, 'Existing local and cloud data differ.');
    }
    const localChanged = !equal(local, meta.base),
      remoteChanged = row.updated_at !== meta.stamp;
    if (localChanged && remoteChanged) return flagConflict(row, 'Both devices changed since last sync.');
    if (remoteChanged) return downloadLatest(row);
    if (localChanged) {
      if (row.data.workouts.length && !local.workouts.length)
        return flagConflict(row, 'Confirm before replacing the cloud history with an empty log.');
      await write(t, local, row);
    }
    return true;
  }
  async function sync() {
    if (!configured || !session || busy || stopped || !navigator.onLine || saveFailed || replacingLog)
      return;
    if (conflict) {
      message = 'Conflict. Choose a version before syncing.';
      show();
      return;
    }
    busy = true;
    message = 'Synchronising…';
    show();
    try {
      const t = await token(),
        row = await read(t, true);
      await waitForSave();
      if (!stopped && (await reconcile(t, row))) message = 'Synced · ' + new Date().toLocaleTimeString();
    } catch (e) {
      message = 'Not synced: ' + e.message + ' — local data retained.';
    } finally {
      checkPendingSetup = false;
      busy = false;
      if (session && meta && !equal(db, meta.base) && !conflict && message.startsWith('Synced')) {
        message = 'Changes pending';
        schedule();
      }
      show();
    }
  }
  async function resolve(choice) {
    if (busy || !conflict || !session || saveFailed) return;
    const localWins = choice === 'local';
    const target = localWins ? 'cloud data' : 'local data';
    const source = localWins ? 'this device' : 'the cloud';
    if (
      !(await showNotice(
        'Replace ' + target + '?',
        'Use the version from ' +
          source +
          ' instead. A backup of the current version will be downloaded.',
        'Replace data',
        true
      ))
    )
      return;
    if (stopped || busy || !conflict || !session) return;
    busy = true;
    const original = conflict;
    try {
      const t = await token(),
        row = await read(t);
      await waitForSave();
      if (stopped) return;
      if (!row || row.updated_at !== original.updated_at) {
        conflict = row;
        throw Error('Cloud changed again. Review the latest version.');
      }
      const local = JSON.parse(snapshot());
      if (!good(local)) throw Error('Check the local log first.');
      if (choice === 'local') {
        await writeRecords({ [recoveryKey]: recoveryRecord(local) });
        download(
          'LockedIn-cloud-before-replace.json',
          JSON.stringify(row.data, null, 2),
          'application/json'
        );
        await write(t, local, row);
      } else {
        download(
          'LockedIn-local-before-replace.json',
          JSON.stringify(local, null, 2),
          'application/json'
        );
        await apply(row.data, row.updated_at);
      }
      conflict = null;
      message = 'Conflict resolved.';
    } catch (e) {
      message = e.message;
    } finally {
      busy = false;
      show();
    }
    if (!conflict) sync();
  }
  async function logout() {
    if (busy) return;
    if (
      !(await showNotice(
        'Sign out?',
        'Your data stays on this device. If changes haven’t synced, export a backup before signing out.',
        'Sign out'
      ))
    )
      return;
    if (stopped || busy || !session || saveFailed) return;
    busy = true;
    try {
      await restPush.logout();
      if (navigator.onLine) {
        const t = await token();
        await request('/auth/v1/logout?scope=local', 'POST', undefined, t);
      }
    } catch {
      /* Always clear this device's session, even offline. */
    } finally {
      session = null;
      put('session', null);
      conflict = null;
      busy = false;
      message = 'Signed out.';
      show();
    }
  }
  function schedule() {
    clearTimeout(changedTimer);
    changedTimer = setTimeout(() => sync(), 1800);
  }
  window.lockedInCloud = {
    refresh: show,
    owner: () => session?.user?.id,
    async restRequest(name, body) {
      if (
        stopped ||
        !session ||
        !['rest_push_key', 'schedule_rest', 'set_workout_reminders'].includes(name)
      )
        throw Error();
      const bearer = await token();
      const response = await fetch(root + '/rest/v1/rpc/' + name, {
        method: 'POST',
        keepalive: true,
        cache: 'no-store',
        signal: AbortSignal.timeout(10000),
        headers: { apikey: key, Authorization: 'Bearer ' + bearer, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!response.ok) throw Error();
      if (name === 'rest_push_key') return response.json();
    },
    changed() {
      if (!session || stopped) return;
      if (!conflict && message.startsWith('Synced')) {
        message = 'Changes pending';
        show();
      }
      schedule();
      restPush.sync();
    },
  };
  window.addEventListener('online', () => sync());
  window.addEventListener('offline', () => {
    message = 'Offline · changes saved on this device';
    show();
  });
  window.addEventListener('focus', () => sync());
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) sync();
  });
  window.addEventListener('storage', (e) => {
    if (e.key === revisionKey || e.key === KEY || e.key === prefix + 'session' || e.key === metaKey) {
      stopped = true;
      show();
    }
  });
  setInterval(() => {
    if (!document.hidden) sync();
  }, 30000);
  show();
  updateTimer();
  refreshScreenLock();
  if (!document.hidden) restPush.resume();
  if (session && configured) sync();
}
