-- record_view: ไม่เขียนทับถ้าไม่มีอะไรดีขึ้น (เวลา +3 วิ, เลื่อนลึกขึ้น, หรือเพิ่งอ่านจบ)
create or replace function public.record_view(
  p_article_id uuid, p_actor text, p_dwell_ms integer, p_scroll_pct integer
) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_uid    uuid := auth.uid();
  v_actor  text;
  v_author uuid;
  v_min    int;
  v_dwell  int := least(greatest(coalesce(p_dwell_ms, 0), 0), 1800000);
  v_scroll int := least(greatest(coalesce(p_scroll_pct, 0), 0), 100);
  v_today  date := (now() at time zone 'utc')::date;
  v_done   boolean;
  v_new    boolean := false;
begin
  if v_dwell < 4000 then return false; end if;

  if v_uid is not null then v_actor := 'u:' || v_uid::text;
  elsif p_actor ~ '^a:[0-9a-f]{16,64}$' then v_actor := p_actor;
  else return false; end if;

  select author_id, reading_minutes into v_author, v_min
    from articles
   where id = p_article_id and status = 'published' and visibility = 'public' and deleted_at is null;
  if not found then return false; end if;
  if v_author = v_uid then return false; end if;

  if v_uid is null
     and not exists (select 1 from article_views
                      where article_id = p_article_id and day = v_today and actor_key = v_actor)
     and (select count(*) from article_views
           where article_id = p_article_id and day = v_today and actor_key like 'a:%') >= 3000 then
    return false;
  end if;

  v_done := v_scroll >= 90 and v_dwell >= greatest(10000, (coalesce(v_min, 1) * 60000 * 0.3)::int);

  insert into article_views (article_id, actor_key, day, dwell_ms, scroll_pct, completed)
  values (p_article_id, v_actor, v_today, v_dwell, v_scroll, v_done)
  on conflict (article_id, day, actor_key) do update set
    dwell_ms   = greatest(article_views.dwell_ms, excluded.dwell_ms),
    scroll_pct = greatest(article_views.scroll_pct, excluded.scroll_pct),
    completed  = article_views.completed or excluded.completed,
    updated_at = now()
  where excluded.dwell_ms   >= article_views.dwell_ms + 3000
     or excluded.scroll_pct >  article_views.scroll_pct
     or (excluded.completed and not article_views.completed)
  returning (xmax = 0) into v_new;

  if coalesce(v_new, false) then
    update articles set view_count = view_count + 1 where id = p_article_id;
  end if;
  return coalesce(v_new, false);
end $$;