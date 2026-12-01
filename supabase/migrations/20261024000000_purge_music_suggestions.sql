create or replace function public.purge_music_suggestions() returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  delete from public.music_suggestions
   where (status = 'rejected'  and coalesce(reviewed_at, created_at) < now() - interval '30 days')
      or (status = 'approved'  and coalesce(reviewed_at, created_at) < now() - interval '90 days')
      or (status = 'duplicate' and created_at < now() - interval '30 days');
end $$;

revoke execute on function public.purge_music_suggestions() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('purge-music-suggestions')
      where exists (select 1 from cron.job where jobname = 'purge-music-suggestions');
    perform cron.schedule('purge-music-suggestions', '50 20 * * *',
                          'select public.purge_music_suggestions()');  -- UTC = ตี 3:50 เวลาไทย
  end if;
end $$;