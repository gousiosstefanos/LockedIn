-- Synthetic local dates only. This never dispatches a push or edits a real log.
do $test$
declare
  log jsonb := '{"workouts":[{"date":"2026-03-16","items":[{"sets":[{"done":true}]}]}]}';
  start_day date := date '2026-03-16';
  i int;
  answer integer;
begin
  for i in 0..120 loop
    answer := rest_private.workout_milestone(log, (start_day+i) + time '18:00');
    if answer is distinct from (case when i in (14,30,60) then i end) then
      raise exception 'Unexpected milestone at % days', i;
    end if;
  end loop;
  if rest_private.workout_milestone('{"workouts":[]}',timestamp '2026-03-30 18:00') is not null
     or rest_private.workout_milestone(log,timestamp '2026-03-30 17:59') is not null
     or rest_private.workout_milestone(log,timestamp '2026-03-30 18:30') is not null
     or rest_private.workout_milestone(log,timestamptz '2026-03-30 15:00Z' at time zone 'Europe/Athens') is distinct from 14
     or rest_private.workout_milestone(log,timestamptz '2026-03-30 12:15Z' at time zone 'Asia/Kathmandu') is distinct from 14
  then raise exception 'Unexpected eligibility or local time'; end if;
  log := jsonb_set(log, '{workouts}', '[{"date":"2026-03-28","items":[{}]},{"date":"2026-03-16","items":[{}]}]');
  if rest_private.workout_milestone(log,timestamp '2026-03-30 18:00') is not null
    or rest_private.workout_milestone(log,timestamp '2026-04-11 18:00') is distinct from 14
  then raise exception 'Most recent completed workout must reset the schedule'; end if;
  if has_function_privilege('anon','public.set_workout_reminders(uuid,bigint,jsonb,text)','execute')
    or has_function_privilege('authenticated','public.take_workout_push(uuid)','execute')
    or has_table_privilege('authenticated','rest_private.workout_devices','select')
  then raise exception 'Unexpected privileges'; end if;
end $test$;
select 'Workout reminder checks passed' as result;
