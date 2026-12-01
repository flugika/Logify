-- สถิติการเข้าชมบทความ: 1 คน × 1 บทความ × 1 วัน(UTC) = 1 แถว
-- "อ่านจบ" = เลื่อนถึง >= 90% และอยู่นานพอ (>= 30% ของเวลาอ่านโดยประมาณ, ขั้นต่ำ 10 วินาที)
-- เขียนผ่าน record_view เท่านั้น, อ่านผ่าน article_stats (เฉพาะเจ้าของบทความ)

create table public.article_views (
  article_id uuid not null references public.articles(id) on delete cascade,
  actor_key  text not null check (char_length(actor_key) between 3 and 80),
  day        date not null default ((now() at time zone 'utc')::date),
  dwell_ms   integer  not null default 0 check (dwell_ms between 0 and 1800000),
  scroll_pct smallint not null default 0 check (scroll_pct between 0 and 100),
  completed  boolean  not null default false,
  first_at   timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (article_id, day, actor_key)
);

alter table public.article_views enable row level security;
revoke all on public.article_views from anon, authenticated;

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
  -- client ต้องอยู่หน้านี้ราว 5 วินาทีก่อนส่ง; เผื่อเวลาเหลื่อมไว้ 1 วินาที
  if v_dwell < 4000 then return false; end if;

  -- ล็อกอิน: ใช้ id จริงเสมอ / ไม่ล็อกอิน: ต้องเป็นรูปแบบแฮชจาก actorKey()
  if v_uid is not null then v_actor := 'u:' || v_uid::text;
  elsif p_actor ~ '^a:[0-9a-f]{16,64}$' then v_actor := p_actor;
  else return false; end if;

  select author_id, reading_minutes into v_author, v_min
    from articles
   where id = p_article_id and status = 'published' and visibility = 'public' and deleted_at is null;
  if not found then return false; end if;
  if v_author = v_uid then return false; end if;  -- ไม่นับเจ้าของบทความ

  -- เพดานกันปั่นด้วยตัวตนปลอม: ผู้ไม่ล็อกอินที่เพิ่งมาใหม่ นับได้ไม่เกิน 3000 คน/บทความ/วัน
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
    dwell_ms   = greatest(article_views.dwell_ms, excluded.dwell_ms),   -- เก็บ "ครั้งที่อ่านนานสุดของวัน" (ยิงซ้ำไม่เพี้ยน)
    scroll_pct = greatest(article_views.scroll_pct, excluded.scroll_pct),
    completed  = article_views.completed or excluded.completed,
    updated_at = now()
  returning (xmax = 0) into v_new;   -- true = แถวใหม่ (นับ view ใหม่)

  return coalesce(v_new, false);
end $$;
revoke all on function public.record_view(uuid, text, integer, integer) from public;
grant execute on function public.record_view(uuid, text, integer, integer) to anon, authenticated;

create or replace function public.article_stats(p_article_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null
     or not exists (select 1 from articles where id = p_article_id and author_id = auth.uid()) then
    return null;
  end if;
  return jsonb_build_object(
    'totals', (
      select jsonb_build_object(
        'views',  count(*),
        'people', count(distinct actor_key),
        'reads',  count(*) filter (where completed),
        'avg_dwell_ms', coalesce(avg(dwell_ms)::int, 0))
      from article_views where article_id = p_article_id
    ),
    'days', (
      select jsonb_agg(jsonb_build_object('day', d::date,
               'views', coalesce(c.views, 0), 'reads', coalesce(c.reads, 0)) order by d)
      from generate_series((now() at time zone 'utc')::date - 13, (now() at time zone 'utc')::date, interval '1 day') d
      left join (
        select day, count(*) as views, count(*) filter (where completed) as reads
        from article_views where article_id = p_article_id group by day
      ) c on c.day = d::date
    )
  );
end $$;
revoke all on function public.article_stats(uuid) from public, anon;
grant execute on function public.article_stats(uuid) to authenticated;