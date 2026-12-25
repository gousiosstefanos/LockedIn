import webpush from 'npm:web-push@3.6.7';

// Never send a server request to an arbitrary URL supplied by a client.
function allowed(endpoint: string) {
  const u = new URL(endpoint);
  return (
    u.protocol === 'https:' &&
    !u.port &&
    !u.username &&
    !u.password &&
    ['web.push.apple.com', 'fcm.googleapis.com', 'updates.push.services.mozilla.com'].includes(
      u.hostname
    )
  );
}

// iOS 18.4+ can display this even when the service worker cannot run.
const notification = JSON.stringify({
  web_push: 8030,
  notification: {
    title: 'Rest complete',
    body: 'Ready for your next set?',
    navigate: 'https://lockedin-two-xi.vercel.app/',
    silent: false,
  },
});

Deno.serve(async (req) => {
  const secret = req.headers.get('x-rest-secret');
  if (req.method !== 'POST' || !secret || !/^[a-f0-9-]{36}$/.test(secret))
    return new Response(null, { status: 403 });
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  async function take(initial_keys: unknown) {
    const result = await fetch(Deno.env.get('SUPABASE_URL') + '/rest/v1/rpc/take_rest_push', {
      method: 'POST',
      headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ dispatch_secret: secret, initial_keys }),
    });
    if (!result.ok) throw Error('Could not claim reminders');
    return result.json();
  }
  try {
    const batch = (await take(null)) ?? (await take(webpush.generateVAPIDKeys()));
    const results = await Promise.allSettled(
      batch.jobs.map(async (sub: { endpoint: string; keys: { auth: string; p256dh: string } }) => {
        if (!sub.endpoint || !allowed(sub.endpoint)) throw Error('Unsupported push provider');
        const message = webpush.generateRequestDetails(sub, notification, {
          TTL: 30,
          urgency: 'high',
          vapidDetails: { subject: 'https://lockedin-two-xi.vercel.app', ...batch.keys },
        });
        const response = await fetch(sub.endpoint, {
          method: 'POST',
          redirect: 'error',
          headers: message.headers,
          body: message.body,
          signal: AbortSignal.timeout(8000),
        });
        if (!response.ok) throw Error('Push rejected');
      })
    );
    const failed = results.filter((r) => r.status === 'rejected').length;
    if (failed) console.warn('Rest reminders not delivered:', failed);
    return Response.json({ sent: results.length - failed, failed });
  } catch {
    return new Response(null, { status: 503 });
  }
});
