'use strict';
// Owner-only CLI. All destinations are fixed, including for credentialed requests.
const { createInterface } = require('node:readline/promises');
const { Writable } = require('node:stream');
const site = 'https://lockedin-two-xi.vercel.app/';
const auth = 'https://pskptuzmwwvgariqpeea.supabase.co/auth/v1';

async function generateInvite(email, key, send = fetch) {
  if (!/^\S+@[^\s@]+\.[^\s@]+$/.test(email) || email.split('@').length !== 2)
    throw Error('Enter one valid email address.');
  if (!/^sb_secret_[\w-]+$/.test(key))
    throw Error('Use a Supabase secret key beginning with sb_secret_.');
  const res = await send(auth + '/admin/generate_link', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
    headers: { apikey: key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'invite', email, redirect_to: site }),
  });
  if (res.status === 401 || res.status === 403)
    throw Error('Check the secret key for the LockedIn project.');
  if (res.status === 422 || res.status === 400)
    throw Error('Check the email and whether this person already has an account.');
  if (!res.ok) throw Error('Supabase could not create the invitation (HTTP ' + res.status + ').');
  const result = await res.json();
  if (
    result.verification_type !== 'invite' ||
    typeof result.hashed_token !== 'string' ||
    !result.hashed_token ||
    result.email?.toLowerCase() !== email.toLowerCase()
  )
    throw Error('Unexpected invitation response. No link displayed.');
  return site + '#invite=' + encodeURIComponent(result.hashed_token);
}

async function main() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw Error('Use an interactive terminal.');
  const app = await fetch(site + 'cloud.js', {
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
  });
  if (!app.ok || !(await app.text()).includes('function manualInvite('))
    throw Error('The live app does not yet support manual invitations. No invitation created.');
  let hidden = false;
  const output = new Writable({
    write(chunk, encoding, done) {
      if (!hidden) process.stdout.write(chunk);
      done();
    },
  });
  const rl = createInterface({ input: process.stdin, output, terminal: true, historySize: 0 });
  try {
    const email = (await rl.question('Guest email: ')).trim();
    if (
      (await rl.question('Create a private invitation for ' + email + '? [y/N] '))
        .trim()
        .toLowerCase() !== 'y'
    )
      return;
    process.stdout.write('Supabase secret key (hidden): ');
    hidden = true;
    const key = (await rl.question('')).trim();
    console.log();
    const link = await generateInvite(email, key);
    console.log(
      'Share only with the intended recipient. Anyone with this link can claim the account.\n' + link
    );
  } finally {
    rl.close();
  }
}
if (require.main === module)
  main().catch((error) => {
    console.error(
      error instanceof SyntaxError || error instanceof TypeError
        ? 'Check the connection and Supabase project.'
        : error.message
    );
    process.exitCode = 1;
  });
module.exports = { generateInvite };
