-- Device opt-in is separate from both the training log and short-lived rest timers.
create table rest_private.workout_devices (
  owner uuid references auth.users(id) on delete cascade,
  device uuid,
  revision bigint not null,
  subscription jsonb,
  zone text not null,
  sent_on date,
  primary key (owner, device)
);
alter table rest_private.workout_devices enable row level security;
revoke all on rest_private.workout_devices from public, anon, authenticated;

create function rest_private.set_workout_reminders(device_id uuid, version_ms bigint, sub jsonb, tz text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  account uuid := auth.uid();
begin
  if account is null or device_id is null or version_ms is null or version_ms < 1
     or version_ms > extract(epoch from clock_timestamp()) * 1000 + 300000 then
    raise exception 'Invalid reminder settings';
  end if;
  if sub is not null then
    if length(sub::text) > 4096 or jsonb_typeof(sub) <> 'object'
       or coalesce(sub->>'endpoint','') !~ '^https://(web[.]push[.]apple[.]com|fcm[.]googleapis[.]com|updates[.]push[.]services[.]mozilla[.]com)/'
       or coalesce(sub#>>'{keys,auth}','') = '' or coalesce(sub#>>'{keys,p256dh}','') = ''
       or not exists(select 1 from pg_timezone_names where name = tz)
       or not exists(select 1 from rest_private.config where keys is not null) then
      raise exception 'Invalid or unavailable notification subscription';
    end if;
  end if;
  -- Keep the revision and last send date on opt-out so late requests cannot re-enable alerts.
  insert into rest_private.workout_devices as d (owner, device, revision, subscription, zone)
    values (account, device_id, version_ms, sub, case when sub is null then 'UTC' else tz end)
  on conflict (owner, device) do update set
    revision = excluded.revision, subscription = excluded.subscription, zone = excluded.zone
    where d.revision < excluded.revision;
end $$;

-- Pre-resolved invoker entry point. The private schema stays outside the Data API.
create function public.set_workout_reminders(device_id uuid, version_ms bigint, sub jsonb, tz text)
returns void language sql security invoker set search_path = ''
begin atomic
  select rest_private.set_workout_reminders(device_id, version_ms, sub, tz);
end;
revoke all on function rest_private.set_workout_reminders(uuid,bigint,jsonb,text),
  public.set_workout_reminders(uuid,bigint,jsonb,text) from public, anon, authenticated;
grant execute on function rest_private.set_workout_reminders(uuid,bigint,jsonb,text),
  public.set_workout_reminders(uuid,bigint,jsonb,text) to authenticated;

-- Only finished sessions appear in workouts. Calendar dates follow the user's local day,
-- including DST transitions. Never send earlier milestones as a catch-up batch.
create function rest_private.workout_milestone(log jsonb, local_now timestamp)
returns integer language plpgsql stable strict set search_path = '' as $$
declare
  last_day text;
  today date := local_now::date;
begin
  if local_now::time < time '18:00' or local_now::time >= time '18:30'
     or jsonb_typeof(log->'workouts') is distinct from 'array' then
    return null;
  end if;
  select max(w->>'date') into last_day
  from jsonb_array_elements(log->'workouts') w
  where w->>'date' <= to_char(today,'YYYY-MM-DD')
    and jsonb_typeof(w->'items'->0) = 'object';
  return case last_day
    when to_char(today - 14, 'YYYY-MM-DD') then 14
    when to_char(today - 30, 'YYYY-MM-DD') then 30
    when to_char(today - 60, 'YYYY-MM-DD') then 60
  end;
end $$;

create view rest_private.due_workouts with (security_invoker = true) as
select d.owner, d.device, d.revision, local_time::date as today, milestone
from rest_private.workout_devices d
join public.gym_data g on g.user_id = d.owner
cross join lateral (select now() at time zone d.zone as local_time) t
cross join lateral (select rest_private.workout_milestone(g.data, local_time) as milestone) m
where d.subscription is not null and d.sent_on is distinct from local_time::date
  and local_time::time >= time '18:00' and local_time::time < time '18:30'
  and milestone is not null;

-- The edge worker must present the dispatch token as well as a service credential.
-- Re-evaluate the synced log at claim time, before sending any messages.
create function rest_private.take_workout_push(dispatch_secret uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  signing jsonb;
  jobs jsonb;
begin
  select keys into signing from rest_private.config where secret = dispatch_secret;
  if signing is null then raise exception 'Unauthorized'; end if;
  with claimed as (
    update rest_private.workout_devices d set sent_on = q.today
    from rest_private.due_workouts q
    where d.owner = q.owner and d.device = q.device and d.revision = q.revision
      and d.subscription is not null and d.sent_on is distinct from q.today
    returning d.device, d.revision, d.subscription, q.milestone
  ) select jsonb_agg(to_jsonb(c)) into jobs from claimed c;
  if jobs is null then return null; end if;
  return jsonb_build_object('keys', signing, 'jobs', jobs);
end $$;

create function rest_private.retire_workout_push(dispatch_secret uuid, expired jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists(select 1 from rest_private.config where secret = dispatch_secret) then
    raise exception 'Unauthorized';
  end if;
  update rest_private.workout_devices d set subscription = null
    from jsonb_to_recordset(expired) as x(device uuid, revision bigint)
    where d.device = x.device and d.revision = x.revision;
end $$;

create function public.take_workout_push(dispatch_secret uuid)
returns jsonb language sql security invoker set search_path = ''
begin atomic
  select rest_private.take_workout_push(dispatch_secret);
end;
create function public.retire_workout_push(dispatch_secret uuid, expired jsonb)
returns void language sql security invoker set search_path = ''
begin atomic
  select rest_private.retire_workout_push(dispatch_secret, expired);
end;
revoke all on function rest_private.take_workout_push(uuid), public.take_workout_push(uuid),
  rest_private.retire_workout_push(uuid,jsonb), public.retire_workout_push(uuid,jsonb)
  from public, anon, authenticated;
grant execute on function rest_private.take_workout_push(uuid), public.take_workout_push(uuid),
  rest_private.retire_workout_push(uuid,jsonb), public.retire_workout_push(uuid,jsonb)
  to service_role;

create function rest_private.workout_tick() returns void language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from rest_private.due_workouts) then
    perform net.http_post(
      url := 'https://pskptuzmwwvgariqpeea.supabase.co/functions/v1/workout-push',
      headers := jsonb_build_object('Content-Type','application/json','x-rest-secret',
        (select secret from rest_private.config)),
      body := '{}'::jsonb, timeout_milliseconds := 20000);
  end if;
end $$;
revoke all on function rest_private.workout_milestone(jsonb,timestamp), rest_private.workout_tick()
  from public, anon, authenticated;
select cron.schedule('lockedin-workout-push', '*/15 * * * *', 'select rest_private.workout_tick()');
