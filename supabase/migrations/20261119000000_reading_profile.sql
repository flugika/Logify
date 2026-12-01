-- Reading profile: เก็บ "รสนิยมการอ่าน" ต่อผู้ใช้ (mood + category, ระยะยาว vs ช่วงนี้) แล้วใช้แนะนำ
--
-- ปัญหาเดิม
--  * refresh_user_mood_affinity() อ่านจาก events ซึ่งว่างและเลิกใช้แล้ว (ดู trend_v2) → user_mood_affinity ว่างมาตลอด
--  * ไม่มี category affinity, ไม่มีมิติเวลา
--
-- แหล่งสัญญาณ (ไม่ต้องมีตารางดิบใหม่): article_views (actor_key = 'u:<uid>'), likes, saves
--   view 1 · อ่านจบ +2 · like 3 · save 4 (สัดส่วนเดียวกับ trend v2)
-- สองมุมมอง: long = ครึ่งชีวิต 60 วัน (หน้าต่าง 180 วัน), recent = ครึ่งชีวิต 7 วัน
-- ทุกบทความนับน้ำหนักรวม "1 หน่วย" แบ่งให้ mood ตามสัดส่วน weight (บทความ 3 mood ไม่ได้แต้ม x3)
-- เพดานต่อบทความ (อ่านซ้ำหลายวัน) = 6 กันเรื่องเดียวครอบโปรไฟล์
--
-- ความเป็นส่วนตัว: user_settings.personalize (default true = opt-out; ถ้าต้องการ opt-in ให้เปลี่ยน default เป็น false)
--   ปิด = ลบข้อมูลที่คำนวณไว้ทันที, "ล้าง" = profile_reset_at ทำให้สัญญาณก่อนหน้านั้นไม่ถูกนับอีก
--   (ไม่แตะ article_views เพราะสถิติผู้เขียนใช้ร่วมกัน)

-- ───────────── 1) ตั้งค่าผู้ใช้ ─────────────
alter table public.user_settings
  add column if not exists personalize       boolean not null default true,
  add column if not exists profile_reset_at  timestamptz;

-- ───────────── 2) ตาราง ─────────────
alter table public.user_mood_affinity
  add column if not exists long_share   numeric(6,5) not null default 0,
  add column if not exists recent_share numeric(6,5) not null default 0;
comment on column public.user_mood_affinity.score is 'ส่วนผสมของ long/recent (0.5/0.5; ถ้าไม่มีกิจกรรมช่วงนี้ใช้ long ล้วน) — ใช้เรียงฟีด';

create table if not exists public.user_category_affinity (
  user_id      uuid not null references public.users(id) on delete cascade,
  category_id  smallint not null references public.categories(id) on delete cascade,
  long_share   numeric(6,5) not null default 0,
  recent_share numeric(6,5) not null default 0,
  score        numeric(6,5) not null default 0,
  updated_at   timestamptz not null default now(),
  primary key (user_id, category_id)
);

create table if not exists public.user_reading_profile (
  user_id       uuid primary key references public.users(id) on delete cascade,
  mass_long     double precision not null default 0,   -- ผลรวมน้ำหนักสัญญาณ (ใช้วัดว่ามีข้อมูลพอไหม)
  mass_recent   double precision not null default 0,
  articles_30d  integer not null default 0,
  completed_30d integer not null default 0,
  updated_at    timestamptz not null default now()
);

alter table public.user_category_affinity enable row level security;
alter table public.user_reading_profile   enable row level security;
revoke all on public.user_category_affinity, public.user_reading_profile from anon, authenticated;
grant select on public.user_category_affinity, public.user_reading_profile to authenticated;
drop policy if exists category_affinity_read on public.user_category_affinity;
create policy category_affinity_read on public.user_category_affinity for select using (user_id = (select auth.uid()));
drop policy if exists reading_profile_read on public.user_reading_profile;
create policy reading_profile_read on public.user_reading_profile for select using (user_id = (select auth.uid()));

-- ใช้ค้นสัญญาณของผู้ใช้ (text_pattern_ops รองรับทั้ง = และ like 'u:%')
create index if not exists article_views_actor_idx
  on public.article_views (actor_key text_pattern_ops, first_at);

-- ขั้นต่ำของ "มวล" สัญญาณที่ถือว่าโปรไฟล์น่าเชื่อถือ (~ อ่านจบ 3 เรื่อง)
create or replace function public._reading_min_mass() returns double precision
language sql immutable as $$ select 8.0::double precision $$;

-- ───────────── 3) แกนคำนวณ ─────────────
create or replace function public._rebuild_reading_profile(p_users uuid[])
returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_now     timestamptz := now();
  v_since   timestamptz := now() - interval '180 days';
  c_long_d  constant double precision := 60;   -- ครึ่งชีวิต (วัน) มุมมองระยะยาว
  c_rec_d   constant double precision := 7;    -- ครึ่งชีวิต (วัน) มุมมอง "ช่วงนี้"
  c_cap     constant double precision := 6;    -- เพดานน้ำหนักต่อบทความ
  c_rec_min constant double precision := 0.5;  -- มวล recent ขั้นต่ำก่อนจะเอามาผสม
  v_done    integer;
begin
  if p_users is null or cardinality(p_users) = 0 then return; end if;

  delete from user_mood_affinity     where user_id = any (p_users);
  delete from user_category_affinity where user_id = any (p_users);
  delete from user_reading_profile   where user_id = any (p_users);

  with
  eligible as (
    select s.user_id, greatest(v_since, coalesce(s.profile_reset_at, '-infinity'::timestamptz)) as since
      from user_settings s
     where s.user_id = any (p_users) and s.personalize
  ),
  sig as (
    select e.user_id, v.article_id, 1 as kind, 1.0::float8 as w, v.first_at as at
      from eligible e
      join article_views v on v.actor_key = 'u:' || e.user_id::text and v.first_at > e.since
    union all
    select e.user_id, v.article_id, 2, 2.0::float8, v.updated_at
      from eligible e
      join article_views v on v.actor_key = 'u:' || e.user_id::text and v.completed and v.updated_at > e.since
    union all
    select e.user_id, l.article_id, 3, 3.0::float8, l.created_at
      from eligible e join likes l on l.user_id = e.user_id and l.created_at > e.since
    union all
    select e.user_id, sv.article_id, 4, 4.0::float8, sv.created_at
      from eligible e join saves sv on sv.user_id = e.user_id and sv.created_at > e.since
  ),
  ua as (   -- ต่อ (ผู้ใช้, บทความ): ผลรวมแบบ decay + เพดาน
    select g.user_id, g.article_id,
           least(c_cap, sum(g.w * power(0.5, extract(epoch from v_now - g.at) / 86400.0 / c_long_d)))::float8 as w_long,
           least(c_cap, sum(g.w * power(0.5, extract(epoch from v_now - g.at) / 86400.0 / c_rec_d)))::float8  as w_rec,
           bool_or(g.at > v_now - interval '30 days')                  as in30,
           bool_or(g.kind = 2 and g.at > v_now - interval '30 days')   as done30
      from sig g
      join articles a on a.id = g.article_id
     where a.status = 'published' and a.deleted_at is null and a.author_id <> g.user_id
     group by g.user_id, g.article_id
  ),
  mw as (   -- mood ต่อบทความ: ซ้ำข้าม source ให้เอา weight สูงสุด, ไม่นับ crowd
    select am.article_id, am.mood_id, max(am.weight) as w
      from article_moods am
     where am.source in ('owner', 'ai', 'admin') and am.article_id in (select article_id from ua)
     group by am.article_id, am.mood_id
  ),
  mn as (select article_id, mood_id, w / sum(w) over (partition by article_id) as share from mw),
  mood_raw as (
    select u.user_id, n.mood_id, sum(u.w_long * n.share) as l, sum(u.w_rec * n.share) as r
      from ua u join mn n using (article_id)
     group by u.user_id, n.mood_id
  ),
  mood_tot as (select user_id, sum(l) as tl, sum(r) as tr from mood_raw group by user_id),
  mood_norm as (
    select m.user_id, m.mood_id,
           case when t.tl > 0 then m.l / t.tl else 0 end as ls,
           case when t.tr > 0 then m.r / t.tr else 0 end as rs,
           t.tr
      from mood_raw m join mood_tot t using (user_id)
  ),
  ins_m as (
    insert into user_mood_affinity (user_id, mood_id, long_share, recent_share, score, updated_at)
    select n.user_id, n.mood_id, n.ls, n.rs,
           case when n.tr >= c_rec_min then 0.5 * n.ls + 0.5 * n.rs else n.ls end, v_now
      from mood_norm n
     where greatest(n.ls, n.rs) >= 0.01
  ),
  cat_raw as (
    select u.user_id, a.category_id, sum(u.w_long) as l, sum(u.w_rec) as r
      from ua u join articles a on a.id = u.article_id
     where a.category_id is not null
     group by u.user_id, a.category_id
  ),
  cat_tot as (select user_id, sum(l) as tl, sum(r) as tr from cat_raw group by user_id),
  cat_norm as (
    select c.user_id, c.category_id,
           case when t.tl > 0 then c.l / t.tl else 0 end as ls,
           case when t.tr > 0 then c.r / t.tr else 0 end as rs,
           t.tr
      from cat_raw c join cat_tot t using (user_id)
  ),
  ins_c as (
    insert into user_category_affinity (user_id, category_id, long_share, recent_share, score, updated_at)
    select n.user_id, n.category_id, n.ls, n.rs,
           case when n.tr >= c_rec_min then 0.5 * n.ls + 0.5 * n.rs else n.ls end, v_now
      from cat_norm n
     where greatest(n.ls, n.rs) >= 0.01
  ),
  ins_p as (
    insert into user_reading_profile (user_id, mass_long, mass_recent, articles_30d, completed_30d, updated_at)
    select e.user_id, coalesce(sum(u.w_long), 0), coalesce(sum(u.w_rec), 0),
           count(*) filter (where u.in30), count(*) filter (where u.done30), v_now
      from eligible e left join ua u on u.user_id = e.user_id
     group by e.user_id
  )
  select 1 into v_done;
end $$;
revoke all on function public._rebuild_reading_profile(uuid[]) from public, anon, authenticated;

-- ทุกคนที่มีกิจกรรมใน 180 วัน (+ คนที่มีโปรไฟล์อยู่แล้ว เพื่อให้ decay/ล้างข้อมูลที่หมดอายุ) — รันกลางคืน
create or replace function public.refresh_reading_profile_all() returns integer
language plpgsql security definer set search_path = public, extensions as $$
declare v_ids uuid[]; v_i int := 1; v_n int; c_batch constant int := 500;
begin
  select coalesce(array_agg(x.u), '{}') into v_ids from (
    select substr(actor_key, 3)::uuid as u from article_views
     where actor_key ~ '^u:[0-9a-f-]{36}$' and updated_at > now() - interval '180 days'
    union select user_id from likes where created_at > now() - interval '180 days'
    union select user_id from saves where created_at > now() - interval '180 days'
    union select user_id from user_reading_profile
  ) x;
  v_n := coalesce(array_length(v_ids, 1), 0);
  while v_i <= v_n loop
    perform public._rebuild_reading_profile(v_ids[v_i : v_i + c_batch - 1]);
    v_i := v_i + c_batch;
  end loop;
  return v_n;
end $$;
revoke all on function public.refresh_reading_profile_all() from public, anon, authenticated;

-- เฉพาะคนที่เพิ่งมีกิจกรรม (ทุก 15 นาที)
create or replace function public.refresh_reading_profile_recent(p_minutes int default 40) returns integer
language plpgsql security definer set search_path = public, extensions as $$
declare v_ids uuid[]; v_i int := 1; v_n int; c_batch constant int := 500;
begin
  select coalesce(array_agg(distinct x.u), '{}') into v_ids from (
    select substr(actor_key, 3)::uuid as u from article_views
     where first_at > now() - make_interval(mins => p_minutes) and actor_key ~ '^u:[0-9a-f-]{36}$'
    union all
    select substr(actor_key, 3)::uuid from article_views
     where completed and updated_at > now() - make_interval(mins => p_minutes) and actor_key ~ '^u:[0-9a-f-]{36}$'
    union all select user_id from likes where created_at > now() - make_interval(mins => p_minutes)
    union all select user_id from saves where created_at > now() - make_interval(mins => p_minutes)
  ) x;
  v_n := coalesce(array_length(v_ids, 1), 0);
  while v_i <= v_n loop
    perform public._rebuild_reading_profile(v_ids[v_i : v_i + c_batch - 1]);
    v_i := v_i + c_batch;
  end loop;
  return v_n;
end $$;
revoke all on function public.refresh_reading_profile_recent(int) from public, anon, authenticated;

-- ชื่อเดิม (cron 'refresh-affinity' จาก init ยังเรียกอยู่) → ชี้ไปตัวใหม่
create or replace function public.refresh_user_mood_affinity() returns void
language plpgsql security definer set search_path = public, extensions as $$
begin perform public.refresh_reading_profile_all(); end $$;
revoke all on function public.refresh_user_mood_affinity() from public, anon, authenticated;

-- ───────────── 4) RPC ฝั่งผู้ใช้ ─────────────
create or replace function public.my_reading_profile() returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then return null; end if;
  return (
    select jsonb_build_object(
      'personalize',   coalesce(s.personalize, true),
      'reset_at',      s.profile_reset_at,
      'mass_long',     coalesce(p.mass_long, 0),
      'mass_recent',   coalesce(p.mass_recent, 0),
      'articles_30d',  coalesce(p.articles_30d, 0),
      'completed_30d', coalesce(p.completed_30d, 0),
      'confident',     coalesce(p.mass_long, 0) >= public._reading_min_mass(),
      'updated_at',    p.updated_at,
      'moods', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'slug', m.slug, 'token', m.color_token, 'name_th', m.name_th, 'name_en', m.name_en,
                 'long', u.long_share, 'recent', u.recent_share) order by u.score desc)
          from (select * from user_mood_affinity where user_id = v_uid order by score desc limit 8) u
          join moods m on m.id = u.mood_id), '[]'::jsonb),
      'categories', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'slug', c.slug, 'token', c.color_token, 'name_th', c.name_th, 'name_en', c.name_en,
                 'long', u.long_share, 'recent', u.recent_share) order by u.score desc)
          from (select * from user_category_affinity where user_id = v_uid order by score desc limit 6) u
          join categories c on c.id = u.category_id), '[]'::jsonb)
    )
    from (select 1) d
    left join user_settings s on s.user_id = v_uid
    left join user_reading_profile p on p.user_id = v_uid
  );
end $$;

create or replace function public.set_reading_personalization(p_on boolean) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'code', 'login'); end if;
  if _rl_over('rprof:' || v_uid, 6, 30) then return jsonb_build_object('ok', false, 'code', 'rate_limited'); end if;

  insert into user_settings (user_id, personalize) values (v_uid, p_on)
  on conflict (user_id) do update set personalize = excluded.personalize, updated_at = now();

  if p_on then
    perform public._rebuild_reading_profile(array[v_uid]);
  else
    delete from user_mood_affinity     where user_id = v_uid;
    delete from user_category_affinity where user_id = v_uid;
    delete from user_reading_profile   where user_id = v_uid;
  end if;
  return jsonb_build_object('ok', true, 'on', p_on);
end $$;

create or replace function public.reset_reading_profile() returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'code', 'login'); end if;
  if _rl_over('rprof:' || v_uid, 6, 30) then return jsonb_build_object('ok', false, 'code', 'rate_limited'); end if;

  insert into user_settings (user_id, profile_reset_at) values (v_uid, now())
  on conflict (user_id) do update set profile_reset_at = now(), updated_at = now();
  perform public._rebuild_reading_profile(array[v_uid]);   -- ได้โปรไฟล์ว่าง (ถ้ายังเปิดใช้อยู่)
  return jsonb_build_object('ok', true);
end $$;

-- ───────────── 5) ฟีด "สำหรับคุณ" v2 ─────────────
-- security definer เพราะต้องอ่าน article_views (client ไม่มีสิทธิ์) แต่ผูกกับ auth.uid() เสมอและกรองแบบ LIVE เอง
-- คะแนน = conf·(0.55·moodMatch + 0.20·catMatch) + (0.15 + 0.20·(1-conf))·trend + 0.10·fresh + 0.10·noise(คงที่ต่อวัน)
-- หักความซ้ำ: อันดับที่ n ของ mood หลักเดียวกันโดน -0.03·(n-1) · ตัดเรื่องที่อ่านจบแล้ว/ของตัวเองออก
drop function if exists public.feed_for_you(int, int, text);
create function public.feed_for_you(p_limit int default 24, p_offset int default 0, p_lang text default null)
returns table (article_id uuid, feed_score double precision, reason text, mood_id smallint)
language plpgsql stable security definer set search_path = public, extensions as $$
#variable_conflict use_column
declare
  v_uid   uuid := auth.uid();
  v_mass  double precision;
  v_conf  double precision;
  v_max_m double precision;
  v_max_c double precision;
  v_day   text := to_char((now() at time zone 'utc')::date, 'YYYY-MM-DD');
begin
  if v_uid is null then return; end if;

  select p.mass_long into v_mass
    from user_reading_profile p join user_settings s using (user_id)
   where p.user_id = v_uid and s.personalize;
  if v_mass is null or v_mass <= 0 then return; end if;   -- ไม่มีข้อมูล = ให้แอปถอยไปใช้ trending

  v_conf := least(1.0, v_mass / 16.0);
  select max(score) into v_max_m from user_mood_affinity     where user_id = v_uid;
  select max(score) into v_max_c from user_category_affinity where user_id = v_uid;

  return query
  with cand as (
    select a.id, a.category_id, a.published_at, coalesce(t.score, 0)::float8 as trend
      from articles a
      left join article_trend t on t.article_id = a.id
     where a.status = 'published' and a.visibility = 'public' and a.deleted_at is null
       and a.author_id <> v_uid
       and a.published_at > now() - interval '120 days'
       and (p_lang is null or a.lang = p_lang)
       and not exists (select 1 from article_views v
                        where v.article_id = a.id and v.actor_key = 'u:' || v_uid::text and v.completed)
     order by a.published_at desc
     limit 800
  ),
  scored as (
    select c.id, c.published_at, c.trend, m.m_sum, m.best_mood, coalesce(uc.score, 0)::float8 as c_score
      from cand c
      left join lateral (
        select sum(x.share * coalesce(u.score, 0))::float8 as m_sum,
               (array_agg(x.mood_id order by x.share * coalesce(u.score, 0) desc))[1] as best_mood
          from (
            select d.mood_id, d.w / sum(d.w) over () as share
              from (select am.mood_id, max(am.weight) as w
                      from article_moods am
                     where am.article_id = c.id and am.source in ('owner', 'ai', 'admin')
                     group by am.mood_id) d
          ) x
          left join user_mood_affinity u on u.user_id = v_uid and u.mood_id = x.mood_id
      ) m on true
      left join user_category_affinity uc on uc.user_id = v_uid and uc.category_id = c.category_id
  ),
  maxt as (select greatest(max(trend), 0.0001) as mt from scored),
  fin as (
    select s.id, s.best_mood, coalesce(s.m_sum, 0) as m_sum, s.c_score,
           (v_conf * 0.55 * case when v_max_m > 0 then coalesce(s.m_sum, 0) / v_max_m else 0 end)::float8 as mp,
           (v_conf * 0.20 * case when v_max_c > 0 then s.c_score / v_max_c else 0 end)::float8           as cp,
           ((0.15 + 0.20 * (1 - v_conf)) * (s.trend / mt.mt))::float8                                    as tp,
           (0.10 * exp(-extract(epoch from now() - s.published_at) / 86400.0 / 14.0))::float8            as fr,
           (0.10 * ((hashtext(v_uid::text || s.id::text || v_day)::bigint & 1023) / 1024.0))::float8     as nz
      from scored s cross join maxt mt
  ),
  ranked as (
    select f.*, (f.mp + f.cp + f.tp + f.fr + f.nz) as fs,
           row_number() over (partition by f.best_mood order by (f.mp + f.cp + f.tp + f.fr + f.nz) desc) as rn
      from fin f
  )
  select r.id,
         (r.fs - 0.03 * (r.rn - 1))::float8,
         case when r.m_sum > 0 and r.mp >= r.cp and r.mp >= r.tp then 'mood'
              when r.c_score > 0 and r.cp >= r.tp then 'category'
              else 'trending' end,
         r.best_mood
    from ranked r
   order by 2 desc, r.id
   limit least(p_limit, 200) offset greatest(p_offset, 0);
end $$;

-- ───────────── 6) สิทธิ์ ─────────────
revoke all on function public.my_reading_profile()                  from public, anon;
revoke all on function public.set_reading_personalization(boolean)  from public, anon;
revoke all on function public.reset_reading_profile()               from public, anon;
revoke all on function public.feed_for_you(int, int, text)          from public, anon;
grant execute on function public.my_reading_profile()                 to authenticated;
grant execute on function public.set_reading_personalization(boolean) to authenticated;
grant execute on function public.reset_reading_profile()              to authenticated;
grant execute on function public.feed_for_you(int, int, text)         to authenticated;

-- ───────────── 7) pg_cron ─────────────
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'refresh-reading-recent') then
      perform cron.unschedule('refresh-reading-recent');
    end if;
    perform cron.schedule('refresh-reading-recent', '*/15 * * * *', 'select public.refresh_reading_profile_recent(40)');
    -- 'refresh-affinity' (ตี 3 เวลาไทย) ของเดิมยังอยู่ และตอนนี้เรียกตัวใหม่ผ่าน wrapper
  end if;
end $$;

-- backfill ครั้งแรก
select public.refresh_reading_profile_all();
