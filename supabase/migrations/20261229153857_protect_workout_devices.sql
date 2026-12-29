-- Even a future table grant must not expose push subscriptions to clients.
create policy block_direct_client_access on rest_private.workout_devices
  as restrictive for all to anon, authenticated using (false) with check (false);
