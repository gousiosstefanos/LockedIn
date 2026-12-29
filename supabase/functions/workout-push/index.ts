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

const messages: Record<number, string> = {
  14: '💪 Ready for another workout? Even a short session counts.',
  30: '🔥 A fresh start is always possible. One workout is all it takes.',
  60: '🏋️ Your training journey is still here. Come back whenever you’re ready.',
};

type Job = {
  device: string;
  revision: number;
  milestone: number;
  subscription: { endpoint: string; keys: { auth: string; p256dh: string } };
};

Deno.serve(async (req) => {
  const secret = req.headers.get('x-rest-secret');
  if (req.method !== 'POST' || !secret || !/^[a-f0-9-]{36}$/.test(secret))
    return new Response(null, { status: 403 });

  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  async function rpc(name: string, args = {}) {
    const response = await fetch(Deno.env.get('SUPABASE_URL') + '/rest/v1/rpc/' + name, {
      method: 'POST',
      headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ dispatch_secret: secret, ...args }),
    });
    if (!response.ok) throw Error('Reminder dispatch unavailable');
    return response;
  }

  try {
    const batch = await (await rpc('take_workout_push')).json();
    if (!batch) return Response.json({ sent: 0 });
    const expired: Array<Pick<Job, 'device' | 'revision'>> = [];
    const results = await Promise.allSettled(
      batch.jobs.map(async ({ device, revision, subscription, milestone }: Job) => {
        if (!messages[milestone] || !allowed(subscription.endpoint)) throw Error('Invalid job');
        const payload = JSON.stringify({
          web_push: 8030,
          notification: {
            title: 'LockedIn',
            body: messages[milestone],
            navigate: 'https://lockedin-two-xi.vercel.app/#workout',
            tag: 'lockedin-workout',
          },
        });
        const message = webpush.generateRequestDetails(subscription, payload, {
          TTL: 1800,
          urgency: 'normal',
          vapidDetails: { subject: 'https://lockedin-two-xi.vercel.app', ...batch.keys },
        });
        const response = await fetch(subscription.endpoint, {
          method: 'POST',
          redirect: 'error',
          headers: message.headers,
          body: message.body,
          signal: AbortSignal.timeout(8000),
        });
        if (response.status === 404 || response.status === 410) expired.push({ device, revision });
        if (!response.ok) throw Error('Push rejected');
      })
    );
    if (expired.length) await rpc('retire_workout_push', { expired });
    const failed = results.filter((r) => r.status === 'rejected').length;
    if (failed) console.warn('Workout reminders not delivered:', failed);
    return Response.json({ sent: results.length - failed, failed });
  } catch {
    return new Response(null, { status: 503 });
  }
});
