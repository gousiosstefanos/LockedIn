'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { generateInvite } = require('../tools/invite.cjs');

const email = 'friend@example.org',
  key = 'sb_secret_mock';
test('create an invite with no email delivery or admin credentials in the link', async () => {
  const link = await generateInvite(email, key, async (url, options) => {
    assert.equal(url, 'https://pskptuzmwwvgariqpeea.supabase.co/auth/v1/admin/generate_link');
    assert.equal(options.headers.apikey, key);
    assert.equal(options.redirect, 'error');
    assert.equal(options.method, 'POST');
    assert.deepEqual(JSON.parse(options.body), {
      type: 'invite',
      email,
      redirect_to: 'https://lockedin-two-xi.vercel.app/',
    });
    return Response.json({
      email,
      verification_type: 'invite',
      hashed_token: 'mock+token',
      email_otp: 'unused',
    });
  });
  assert.equal(link, 'https://lockedin-two-xi.vercel.app/#invite=mock%2Btoken');
});
test('reject invalid inputs before sending a request', async () => {
  const never = () => assert.fail('Unexpected request');
  await assert.rejects(generateInvite('invalid', key, never), /valid email/);
  await assert.rejects(generateInvite(email, 'sb_publishable_fake', never), /secret key/);
});
test('never return a recovery link or a link for a different email', async () => {
  for (const reply of [
    { email, verification_type: 'recovery' },
    { email: 'other@example.org', verification_type: 'invite' },
  ]) {
    await assert.rejects(
      generateInvite(email, key, async () => Response.json({ ...reply, hashed_token: 'mock' })),
      /Unexpected/
    );
  }
  await assert.rejects(
    generateInvite(email, key, async () => new Response(null, { status: 422 })),
    /already has an account/
  );
});
