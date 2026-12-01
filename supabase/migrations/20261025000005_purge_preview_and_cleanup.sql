-- 1) ดูก่อนว่าจะลบกี่แถว (ไม่ลบอะไร) รันใน SQL Editor: select * from public.purge_preview();
create or replace function public.purge_preview(p_deleted_days int default 30)
returns table (item text, rows_to_delete bigint)
language sql security definer set search_path = public, extensions as $$
  select 'events เก่ากว่า 90 วัน', count(*) from public.events where at < now() - interval '90 days'
  union all
  select 'rate_limits เก่ากว่า 2 วัน', count(*) from public.rate_limits where window_start < now() - interval '2 days'
  union all
  select 'ai_cache เก่ากว่า 30 วัน', count(*) from public.ai_cache where created_at < now() - interval '30 days'
  union all
  select 'articles ที่ลบแล้วเกิน ' || p_deleted_days || ' วัน', count(*)
    from public.articles where deleted_at < now() - make_interval(days => p_deleted_days)
  union all
  select 'series ที่ลบแล้วเกิน ' || p_deleted_days || ' วัน', count(*)
    from public.series where deleted_at < now() - make_interval(days => p_deleted_days)
$$;
revoke execute on function public.purge_preview(int) from public, anon, authenticated;

-- 2) purge_old_data: เพิ่มลบบทความ/ซีรีส์ที่ soft delete เกิน 30 วัน (mood, books, likes, saves ตาม cascade)
create or replace function public.purge_old_data() returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  delete from public.events       where at < now() - interval '90 days';
  delete from public.rate_limits  where window_start < now() - interval '2 days';
  delete from public.ai_cache     where created_at < now() - interval '30 days';
  delete from public.articles     where deleted_at < now() - interval '30 days';
  delete from public.series       where deleted_at < now() - interval '30 days';
end $$;

-- 3) affinity: ไม่นับ mood ของบทความที่ลบ/ไม่ได้เผยแพร่
create or replace function public.refresh_user_mood_affinity() returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  delete from public.user_mood_affinity;
  insert into public.user_mood_affinity(user_id, mood_id, score)
  select a.user_id, am.mood_id, sum(a.w * am.weight)
    from (
      select user_id, article_id, 2.0 as w from public.likes  where created_at > now() - interval '30 days'
      union all
      select user_id, article_id, 3.0 from public.saves where created_at > now() - interval '30 days'
      union all
      select user_id, article_id, 1.0 from public.events
       where type = 'read_complete' and user_id is not null and article_id is not null and at > now() - interval '30 days'
    ) a
    join public.articles ar on ar.id = a.article_id and ar.status = 'published' and ar.deleted_at is null
    join public.article_moods am on am.article_id = a.article_id and am.source in ('owner','ai')
   group by 1, 2;
end $$;
