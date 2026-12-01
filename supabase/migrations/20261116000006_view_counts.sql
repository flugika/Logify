-- ยอด view ที่ denormalize ไว้บนบทความ (เขียนผ่าน record_view เท่านั้น: ไม่มี column grant ให้ client)
alter table public.articles add column if not exists view_count integer not null default 0;
alter table public.articles add constraint articles_view_count_pos check (view_count >= 0);

update public.articles a set view_count = s.n
  from (select article_id, count(*)::int n from public.article_views group by 1) s
 where s.article_id = a.id;

-- record_view: เหมือนเดิม + เพิ่ม view_count เมื่อเป็น "คน-วัน" ใหม่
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
  v_new    boolean;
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
  returning (xmax = 0) into v_new;

  if coalesce(v_new, false) then
    update articles set view_count = view_count + 1 where id = p_article_id;
  end if;
  return coalesce(v_new, false);
end $$;

-- ภาพรวมของผู้เขียน (หน้าโปรไฟล์ของตัวเอง): 28 วัน = 14 ล่าสุด + 14 ก่อนหน้า (ไว้เทียบ) + 3 เรื่องยอดสูงสุด
create or replace function public.author_view_stats() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_today date := (now() at time zone 'utc')::date;
begin
  if v_uid is null then return null; end if;
  return jsonb_build_object(
    'total', (select coalesce(sum(view_count), 0)::int from articles
               where author_id = v_uid and deleted_at is null),
    'days', (
      select jsonb_agg(jsonb_build_object('day', d::date,
               'views', coalesce(c.views, 0), 'reads', coalesce(c.reads, 0)) order by d)
      from generate_series(v_today - 27, v_today, interval '1 day') d
      left join (
        select v.day, count(*)::int as views, (count(*) filter (where v.completed))::int as reads
          from article_views v join articles a on a.id = v.article_id
         where a.author_id = v_uid and v.day >= v_today - 27
         group by v.day
      ) c on c.day = d::date
    ),
    'top', coalesce((
      select jsonb_agg(t) from (
        select id, slug, title, view_count as views
          from articles
         where author_id = v_uid and status = 'published' and deleted_at is null and view_count > 0
         order by view_count desc, published_at desc
         limit 3
      ) t
    ), '[]'::jsonb)
  );
end $$;
revoke all on function public.author_view_stats() from public, anon;
grant execute on function public.author_view_stats() to authenticated;