-- Articles are purged by the purge-articles cron after 30 days (files first). This is only a 60-day fallback.
create or replace function public.purge_old_data() returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  delete from public.events       where at < now() - interval '90 days';
  delete from public.rate_limits  where window_start < now() - interval '2 days';
  delete from public.ai_cache     where created_at < now() - interval '30 days';
  delete from public.articles     where deleted_at < now() - interval '60 days';
  delete from public.series       where deleted_at < now() - interval '30 days';
end $$;