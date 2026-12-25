-- Only the signed-in user can replace their own pending reminder.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
create schema if not exists rest_private;
revoke all on schema rest_private from public, anon, authenticated;
create table rest_private.config (
  singleton boolean primary key default true check(singleton),
  secret uuid not null default gen_random_uuid(),
  keys jsonb, last_call timestamptz
);
insert into rest_private.config default values;
create table rest_private.reminders (
  owner uuid references auth.users(id) on delete cascade,
  device uuid, revision bigint not null, due timestamptz, subscription jsonb,
  primary key(owner,device)
);

create function public.rest_push_key() returns text
language sql security definer set search_path='' as $$
  select keys->>'publicKey' from rest_private.config
$$;

create function public.schedule_rest(device_id uuid, version_ms bigint, end_ms bigint, sub jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare
  deadline timestamptz := to_timestamp(end_ms / 1000.0);
begin
  if auth.uid() is null or version_ms is null or device_id is null or
     version_ms > extract(epoch from now())*1000 + 300000 then
    raise exception 'Invalid reminder';
  end if;
  if deadline is null or deadline<=now() then
    deadline:=null;
    sub:=null;
  elsif deadline>now()+interval '24 hours' or sub is null or
    length(sub::text)>4096 or jsonb_typeof(sub)<>'object' or
    (select keys is null from rest_private.config) then
    raise exception 'Invalid or unavailable reminder';
  end if;
  -- Serialize starting the clock with its idle shutdown.
  perform 1 from rest_private.config for update;
  if deadline is not null and not exists(select 1 from cron.job where jobname='lockedin-rest-push') then
    perform cron.schedule('lockedin-rest-push','2 seconds','select rest_private.tick()');
  end if;
  insert into rest_private.reminders as r values(auth.uid(),device_id,version_ms,deadline,sub)
    on conflict(owner,device) do update set
    revision=excluded.revision,due=excluded.due,subscription=excluded.subscription
    where r.revision<excluded.revision;
end $$;

-- Only the dispatcher can claim due jobs or read the signing key.
create function public.take_rest_push(dispatch_secret uuid, initial_keys jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  signing jsonb;
  jobs jsonb;
begin
  update rest_private.config set keys=coalesce(keys,initial_keys)
    where secret=dispatch_secret returning keys into signing;
  if not found then raise exception 'Unauthorized'; end if;
  if signing is null then return null; end if;
  with claimed as (
    select owner,device,subscription,due from rest_private.reminders
      where due<=now() for update skip locked
  ), cleared as (
    update rest_private.reminders r set due=null,subscription=null from claimed c
      where r.owner=c.owner and r.device=c.device
      returning c.subscription,c.due
  )
  select coalesce(jsonb_agg(subscription),'[]'::jsonb) into jobs
    from cleared where due>now()-interval '30 seconds';
  return jsonb_build_object('keys',signing,'jobs',jobs);
end $$;

revoke all on function public.rest_push_key(),public.schedule_rest(uuid,bigint,bigint,jsonb),
  public.take_rest_push(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.rest_push_key(),public.schedule_rest(uuid,bigint,bigint,jsonb) to authenticated;
grant execute on function public.take_rest_push(uuid,jsonb) to service_role;

create function rest_private.tick() returns void language plpgsql set search_path='' as $$
declare token uuid;
begin
  perform 1 from rest_private.config for update;
  update rest_private.reminders set due=null,subscription=null where due<now()-interval '30 seconds';
  if not exists(select 1 from rest_private.reminders where due is not null)
    and (select keys is not null from rest_private.config) then
    perform cron.unschedule('lockedin-rest-push');
    return;
  end if;
  update rest_private.config set last_call=now()
    where (keys is null and (last_call is null or last_call<now()-interval '1 minute'))
       or (exists(select 1 from rest_private.reminders where due<=now())
           and (last_call is null or last_call<now()-interval '1 second'))
    returning secret into token;
  if found then
    perform net.http_post(
      url:='https://pskptuzmwwvgariqpeea.supabase.co/functions/v1/rest-push',
      headers:=jsonb_build_object('Content-Type','application/json','x-rest-secret',token),
      body:='{}'::jsonb,timeout_milliseconds:=10000);
  end if;
end $$;
select cron.schedule('lockedin-rest-push','2 seconds','select rest_private.tick()');
