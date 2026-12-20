-- Automatic cleanup. Devices already cascade-delete with their room; the second delete catches stray old devices.
create or replace function public.cleanup_karaoke() returns void language sql as $$
  delete from public.rooms where expires_at < now();
  delete from public.devices where created_at < now() - interval '12 hours';
$$;
-- Scheduled job (needs the pg_cron extension; if this errors, enable it in Supabase: Database > Extensions > pg_cron, then re-run).
create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('cleanup-karaoke','*/15 * * * *','select public.cleanup_karaoke()');
-- Lock the function down so the browser (anon key) can't call it.
revoke execute on function public.cleanup_karaoke() from public, anon, authenticated;
