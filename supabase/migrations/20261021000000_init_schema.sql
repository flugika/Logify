-- =====================================================================
-- Storylog / Logify : schema v1  (Next.js + Supabase, free tier)
-- Postgres 15+ (Supabase ใช้ 15/17)  |  วางที่ supabase/migrations/
--
-- แนวคิดหลัก
--  * public.users = โปรไฟล์ (id = auth.users.id) เก็บ username + pen_name
--  * บทความและเพลงมี mood เหมือนกัน (valence/arousal) จับคู่กันได้ตรงขึ้น
--  * เพลง = track (ตัวเพลง) + clip (ช่วง hot range ที่คนเลือก แบบ IG)
--    หนึ่งเพลงมีหลาย clip ได้ จึงแนะนำได้หลากหลาย
--  * counter ทุกตัวอัปเดตด้วย trigger ใน DB ไม่ใช่ในแอป
--  * client เขียนได้เฉพาะ column ที่ grant ไว้ (กัน user ปรับ count/role เอง)
--  * ใช้ฟีเจอร์ที่มีใน free tier: RLS, Storage, pg_cron, pg_trgm, citext
-- =====================================================================

create extension if not exists citext  with schema extensions;
create extension if not exists pg_trgm with schema extensions;

-- ---------------------------------------------------------------------
-- 1. ENUMS
-- ---------------------------------------------------------------------
create type public.user_role           as enum ('user','moderator','admin');
create type public.content_status      as enum ('draft','published','hidden','removed');
create type public.article_visibility  as enum ('public','followers','subscribers'); -- subscribers สำหรับ MVP2
create type public.mood_source         as enum ('owner','ai','admin','crowd');
create type public.mood_role           as enum ('primary','secondary');
create type public.track_status        as enum ('approved','hidden');
create type public.track_availability  as enum ('available','unavailable','unknown');
create type public.clip_status         as enum ('active','hidden');
create type public.suggestion_status   as enum ('pending','approved','rejected','duplicate');
create type public.book_status         as enum ('active','hidden');
create type public.report_target       as enum ('article','user','music_suggestion','music_clip');
create type public.report_status       as enum ('open','reviewing','resolved','dismissed');
create type public.event_type          as enum
  ('impression','view','read_complete','like','save','share','follow','music_play','music_pause');

-- ---------------------------------------------------------------------
-- 2. TABLES
-- ---------------------------------------------------------------------

-- 2.1 ผู้ใช้ (เดิมชื่อ profiles) ------------------------------------
create table public.users (
  id               uuid primary key references auth.users(id) on delete cascade,
  username         extensions.citext not null unique,   -- ใช้ login + URL (/@username)
  pen_name         extensions.citext not null unique,   -- นามปากกา แสดงผล
  tagline          text,
  bio              text,
  avatar_path      text,                                -- path ใน bucket avatars
  links            jsonb not null default '[]'::jsonb,
  role             public.user_role not null default 'user',
  follower_count   int not null default 0,
  following_count  int not null default 0,
  username_changed_at timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  deleted_at       timestamptz,
  constraint users_username_format check (username::text ~ '^[a-z0-9_]{3,20}$'),
  constraint users_pen_name_len    check (char_length(pen_name::text) between 2 and 40
                                          and pen_name::text = btrim(pen_name::text)),
  constraint users_tagline_len     check (char_length(tagline) <= 80),
  constraint users_bio_len         check (char_length(bio) <= 500),
  constraint users_links_shape     check (jsonb_typeof(links) = 'array' and jsonb_array_length(links) <= 6),
  constraint users_counts_pos      check (follower_count >= 0 and following_count >= 0)
);

-- การตั้งค่าส่วนตัว + consent (PDPA) แยกจากข้อมูลสาธารณะ
create table public.user_settings (
  user_id              uuid primary key references public.users(id) on delete cascade,
  locale               text not null default 'th' check (locale in ('th','en')),
  theme                text not null default 'system' check (theme in ('system','light','dark')),
  analytics_consent_at timestamptz,
  terms_accepted_at    timestamptz,
  updated_at           timestamptz not null default now()
);

-- เก็บ username เก่า ไว้ redirect และกันคนอื่นสวมรอย
create table public.user_name_history (
  old_username extensions.citext primary key,
  user_id      uuid not null references public.users(id) on delete cascade,
  changed_at   timestamptz not null default now()
);

create table public.reserved_names (
  name extensions.citext primary key
);

-- 2.2 taxonomy -------------------------------------------------------
create table public.categories (            -- ประเภทงาน: ตอบว่า "เป็นงานแบบไหน"
  id          smallint generated always as identity primary key,
  slug        text not null unique,
  name_th     text not null,
  name_en     text not null,
  color_token text not null default 'accent',   -- ชื่อ token สี ไม่ใช่ hex
  sort_order  smallint not null default 0,
  is_active   boolean not null default true
);

create table public.moods (                 -- ความรู้สึก: ตอบว่า "อ่านแล้วรู้สึกอย่างไร"
  id          smallint generated always as identity primary key,
  slug        text not null unique,
  name_th     text not null,
  name_en     text not null,
  valence     numeric(3,2) not null check (valence between -1 and 1),  -- ลบ=หม่น บวก=สดใส
  arousal     numeric(3,2) not null check (arousal between -1 and 1),  -- ลบ=นิ่ง บวก=ตื่นเต้น
  color_token text not null default 'accent',
  sort_order  smallint not null default 0,
  is_active   boolean not null default true
);

-- 2.3 หนังสือ / ซีรีส์ ---------------------------------------------
create table public.books (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references public.users(id) on delete cascade,
  title       text not null check (char_length(btrim(title)) between 1 and 150),
  cover_path  text,
  blurb       text check (char_length(blurb) <= 1000),
  buy_links   jsonb not null default '[]'::jsonb,   -- [{"label":"MEB","url":"https://..."}]
  status      public.book_status not null default 'active',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint books_links_shape check (jsonb_typeof(buy_links) = 'array' and jsonb_array_length(buy_links) <= 5)
);

create table public.series (                -- บทความหลายตอนเป็นเรื่องเดียวกัน
  id          uuid primary key default gen_random_uuid(),
  author_id   uuid not null default auth.uid() references public.users(id) on delete cascade,
  slug        text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title       text not null check (char_length(btrim(title)) between 1 and 120),
  description text check (char_length(description) <= 500),
  cover_path  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  unique (author_id, slug),
  unique (id, author_id)                    -- ให้ articles ใช้ FK คู่ กันผูกซีรีส์ของคนอื่น
);

-- 2.4 เพลง : track -> clip (hot range) -------------------------------
create table public.music_tracks (
  id               uuid primary key default gen_random_uuid(),
  provider         text not null default 'youtube' check (provider in ('youtube')),
  provider_track_id text not null,
  title            text not null,
  artist           text,
  thumb_url        text,
  duration_sec     int not null check (duration_sec > 0),
  embeddable       boolean not null default true,
  availability     public.track_availability not null default 'available',
  last_checked_at  timestamptz,
  status           public.track_status not null default 'approved',
  suggested_by     uuid references public.users(id) on delete set null,
  approved_by      uuid references public.users(id) on delete set null,
  approved_at      timestamptz,
  valence          numeric(4,3),            -- สรุปจาก music_track_moods (trigger)
  arousal          numeric(4,3),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (provider, provider_track_id)
);

create table public.music_clips (           -- "hot range" ช่วงที่ดีของเพลง เลือกโดยคนใช้
  id          uuid primary key default gen_random_uuid(),
  track_id    uuid not null references public.music_tracks(id) on delete cascade,
  created_by  uuid default auth.uid() references public.users(id) on delete set null,
  start_ms    int not null check (start_ms >= 0),     -- start_ms คือ hook time
  end_ms      int not null,
  label       text check (char_length(label) <= 40),  -- เช่น "ท่อนฮุก", "อินโทร"
  is_default  boolean not null default false,         -- clip ตั้งต้นของเพลง (admin/ผู้เสนอ)
  status      public.clip_status not null default 'active',
  use_count   int not null default 0,                 -- จำนวนบทความที่ใช้ (trigger)
  created_at  timestamptz not null default now(),
  constraint clip_len check (end_ms - start_ms between 5000 and 60000),
  unique (track_id, start_ms, end_ms)
);
create unique index music_clips_one_default on public.music_clips(track_id) where is_default;

create table public.music_suggestions (     -- คิวรอ admin อนุมัติ (insert ผ่าน server เท่านั้น)
  id                 uuid primary key default gen_random_uuid(),
  suggested_by       uuid not null references public.users(id) on delete cascade,
  url                text not null,
  provider           text not null default 'youtube',
  provider_track_id  text not null,
  title              text, artist text, thumb_url text,
  duration_sec       int,
  embeddable         boolean,
  clip_start_ms      int not null check (clip_start_ms >= 0),
  clip_end_ms        int not null,
  suggested_mood_ids smallint[] not null,
  note               text check (char_length(note) <= 200),
  status             public.suggestion_status not null default 'pending',
  ai_verdict         jsonb,                    -- คำแนะนำของ AI (ไม่ approve เอง)
  reviewed_by        uuid references public.users(id) on delete set null,
  reviewed_at        timestamptz,
  reason             text,
  track_id           uuid references public.music_tracks(id) on delete set null,
  clip_id            uuid references public.music_clips(id) on delete set null,
  created_at         timestamptz not null default now(),
  constraint sug_clip_len  check (clip_end_ms - clip_start_ms between 5000 and 60000),
  constraint sug_moods_len check (cardinality(suggested_mood_ids) between 1 and 3)
);
create unique index music_suggestions_one_pending
  on public.music_suggestions(provider, provider_track_id) where status = 'pending';

-- 2.5 บทความ -----------------------------------------------------------
create table public.articles (
  id            uuid primary key default gen_random_uuid(),
  author_id     uuid not null default auth.uid() references public.users(id) on delete cascade,
  slug          text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  title         text not null check (char_length(btrim(title)) between 1 and 150),
  cover_path    text,                                   -- path ใน bucket covers (ไม่ใช้ URL ภายนอก)
  lang          text not null default 'th' check (lang ~ '^[a-z]{2}(-[A-Z]{2})?$'),
  content       jsonb not null default '{"type":"doc","content":[]}'::jsonb,  -- TipTap JSON
  content_hash  text,                                   -- cache key ของ AI
  plain_text    text not null default '',
  excerpt       text check (char_length(excerpt) <= 300),
  word_count    int not null default 0 check (word_count >= 0),
  reading_minutes smallint not null default 1,
  category_id   smallint references public.categories(id),
  series_id     uuid,
  episode_no    int check (episode_no > 0),
  music_clip_id uuid references public.music_clips(id) on delete set null,
  pending_suggestion_id uuid references public.music_suggestions(id) on delete set null,
  visibility    public.article_visibility not null default 'public',
  status        public.content_status not null default 'draft',
  ownership_confirmed_at timestamptz,                   -- ผู้เขียนติ๊กยืนยันความเป็นเจ้าของ
  needs_review  boolean not null default false,         -- trigger ตั้งธงเอง (url/เลขยาว)
  review_reasons text[] not null default '{}',
  valence       numeric(4,3),                           -- สรุปจาก article_moods (trigger)
  arousal       numeric(4,3),
  like_count    int not null default 0,
  save_count    int not null default 0,
  share_count   int not null default 0,
  published_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  unique (author_id, slug),
  constraint articles_series_fk foreign key (series_id, author_id)
    references public.series(id, author_id) on delete set null (series_id),
  constraint articles_content_shape check (jsonb_typeof(content) = 'object' and pg_column_size(content) <= 500000),
  constraint articles_publish_needs_ownership check (status <> 'published' or ownership_confirmed_at is not null),
  constraint articles_one_music check (music_clip_id is null or pending_suggestion_id is null),
  constraint articles_counts_pos check (like_count >= 0 and save_count >= 0 and share_count >= 0)
);
create unique index articles_series_episode
  on public.articles(series_id, episode_no)
  where series_id is not null and episode_no is not null and deleted_at is null;

create table public.article_books (          -- ผูกได้หลายเล่มต่อบทความ
  article_id uuid not null references public.articles(id) on delete cascade,
  book_id    uuid not null references public.books(id) on delete cascade,
  position   smallint not null default 0,
  primary key (article_id, book_id)
);

-- 2.6 mood ของบทความและเพลง ------------------------------------------
create table public.article_moods (
  article_id uuid not null references public.articles(id) on delete cascade,
  mood_id    smallint not null references public.moods(id),
  source     public.mood_source not null default 'owner',
  role       public.mood_role not null default 'secondary',
  weight     numeric(4,3) not null default 1 check (weight > 0 and weight <= 1),
  confidence numeric(4,3) check (confidence between 0 and 1),   -- สำหรับ source=ai
  created_at timestamptz not null default now(),
  primary key (article_id, mood_id, source)
);
create unique index article_moods_one_primary
  on public.article_moods(article_id) where source = 'owner' and role = 'primary';

create table public.music_track_moods (
  track_id   uuid not null references public.music_tracks(id) on delete cascade,
  mood_id    smallint not null references public.moods(id),
  source     public.mood_source not null default 'owner',   -- owner = ผู้เสนอเพลง
  weight     numeric(4,3) not null default 1 check (weight > 0 and weight <= 1),
  confidence numeric(4,3) check (confidence between 0 and 1),
  created_at timestamptz not null default now(),
  primary key (track_id, mood_id, source)
);

-- 2.7 social -----------------------------------------------------------
create table public.likes (
  user_id    uuid not null default auth.uid() references public.users(id) on delete cascade,
  article_id uuid not null references public.articles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, article_id)
);
create table public.saves (
  user_id    uuid not null default auth.uid() references public.users(id) on delete cascade,
  article_id uuid not null references public.articles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, article_id)
);
create table public.follows (
  follower_id  uuid not null default auth.uid() references public.users(id) on delete cascade,
  following_id uuid not null references public.users(id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (follower_id, following_id),
  check (follower_id <> following_id)
);

-- 2.8 report + moderation ---------------------------------------------
create table public.report_topics (
  id          smallint generated always as identity primary key,
  name_th     text not null,
  name_en     text not null,
  description text,
  applies_to  public.report_target[] not null default '{article,user,music_suggestion,music_clip}',
  sort_order  smallint not null default 0,
  is_active   boolean not null default true
);
create table public.reports (
  id          uuid primary key default gen_random_uuid(),
  reporter_id uuid not null default auth.uid() references public.users(id) on delete cascade,
  target_type public.report_target not null,
  target_id   uuid not null,                    -- polymorphic: ไม่มี FK, ตรวจในแอป
  topic_id    smallint not null references public.report_topics(id),
  reason      text check (char_length(reason) <= 200),
  status      public.report_status not null default 'open',
  handled_by  uuid references public.users(id) on delete set null,
  resolution  text,
  created_at  timestamptz not null default now(),
  handled_at  timestamptz
);
create unique index reports_no_dup_open
  on public.reports(reporter_id, target_type, target_id) where status in ('open','reviewing');

create table public.moderation_log (          -- append-only: เขียนผ่านฟังก์ชันเท่านั้น
  id          bigint generated always as identity primary key,
  actor_id    uuid references public.users(id) on delete set null,
  action      text not null,
  target_type text not null,
  target_id   uuid,
  note        text,
  at          timestamptz not null default now()
);

-- 2.9 analytics / feed -------------------------------------------------
create table public.events (                  -- insert ผ่าน server (service role) เท่านั้น
  id         bigint generated always as identity primary key,
  user_id    uuid references public.users(id) on delete set null,
  anon_id    uuid,                            -- ต้องมี consent ก่อนตั้ง cookie
  type       public.event_type not null,
  article_id uuid references public.articles(id) on delete cascade,
  clip_id    uuid references public.music_clips(id) on delete set null,
  source     text,                            -- feed_trending|feed_latest|feed_following|search|share|profile|direct
  dwell_ms   int check (dwell_ms >= 0),
  scroll_pct smallint check (scroll_pct between 0 and 100),
  props      jsonb not null default '{}'::jsonb,
  at         timestamptz not null default now(),
  check (user_id is not null or anon_id is not null)
);

create table public.article_trend (
  article_id  uuid primary key references public.articles(id) on delete cascade,
  score       double precision not null,
  computed_at timestamptz not null default now()
);

create table public.article_daily_stats (     -- rollup รายวัน (ลดขนาด events บน free tier)
  article_id     uuid not null references public.articles(id) on delete cascade,
  day            date not null,
  views          int not null default 0,
  unique_viewers int not null default 0,
  reads_completed int not null default 0,
  shares         int not null default 0,
  music_plays    int not null default 0,
  avg_dwell_ms   int,
  primary key (article_id, day)
);

create table public.user_mood_affinity (      -- ใช้แนะนำ "สำหรับคุณ"
  user_id    uuid not null references public.users(id) on delete cascade,
  mood_id    smallint not null references public.moods(id),
  score      numeric not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, mood_id)
);

-- 2.10 ระบบ ------------------------------------------------------------
create table public.rate_limits (
  key          text not null,
  window_start timestamptz not null,
  hits         int not null default 0,
  primary key (key, window_start)
);
create table public.ai_cache (                -- cache ผล AI ตาม hash เพื่อคุมค่าใช้จ่าย
  cache_key  text primary key,
  task       text not null,                   -- 'mood_suggest' | 'music_screen'
  result     jsonb not null,
  model      text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 3. INDEXES
-- ---------------------------------------------------------------------
create index articles_feed_latest   on public.articles(published_at desc) where status = 'published' and deleted_at is null and visibility = 'public';
create index articles_by_author     on public.articles(author_id, status, published_at desc);
create index articles_by_category   on public.articles(category_id, published_at desc) where status = 'published' and deleted_at is null;
create index articles_by_lang       on public.articles(lang, published_at desc) where status = 'published' and deleted_at is null;
create index articles_by_clip       on public.articles(music_clip_id) where music_clip_id is not null;
create index articles_review_queue  on public.articles(created_at) where needs_review;
create index articles_mood_vec      on public.articles(valence, arousal) where status = 'published';
create index articles_title_trgm    on public.articles using gin (title extensions.gin_trgm_ops) where status = 'published';
create index users_pen_trgm         on public.users using gin ((pen_name::text) extensions.gin_trgm_ops);
create index users_username_trgm    on public.users using gin ((username::text) extensions.gin_trgm_ops);
create index article_moods_by_mood  on public.article_moods(mood_id, article_id);
create index track_moods_by_mood    on public.music_track_moods(mood_id, track_id);
create index tracks_mood_vec        on public.music_tracks(valence, arousal) where status = 'approved';
create index clips_by_track         on public.music_clips(track_id) where status = 'active';
create index likes_by_article       on public.likes(article_id);
create index saves_by_user          on public.saves(user_id, created_at desc);
create index follows_by_following   on public.follows(following_id);
create index sug_queue              on public.music_suggestions(created_at) where status = 'pending';
create index reports_queue          on public.reports(status, created_at);
create index events_article_type_at on public.events(article_id, type, at desc);
create index events_at              on public.events(at);
create index events_user_at         on public.events(user_id, at) where user_id is not null;

-- ---------------------------------------------------------------------
-- 4. FUNCTIONS & TRIGGERS
-- ---------------------------------------------------------------------

-- 4.1 helper สิทธิ์ ----------------------------------------------------
create or replace function public.is_moderator() returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select exists (select 1 from public.users u
                 where u.id = auth.uid() and u.role in ('moderator','admin') and u.deleted_at is null)
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select exists (select 1 from public.users u
                 where u.id = auth.uid() and u.role = 'admin' and u.deleted_at is null)
$$;

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

create trigger users_touch         before update on public.users         for each row execute function public.touch_updated_at();
create trigger user_settings_touch before update on public.user_settings for each row execute function public.touch_updated_at();
create trigger books_touch         before update on public.books         for each row execute function public.touch_updated_at();
create trigger series_touch        before update on public.series        for each row execute function public.touch_updated_at();
create trigger tracks_touch        before update on public.music_tracks  for each row execute function public.touch_updated_at();

-- 4.2 rate limit ใน DB (ไม่ต้องพึ่งบริการภายนอก) -----------------------
create or replace function public.check_rate_limit(p_key text, p_max int, p_window_seconds int)
returns boolean language plpgsql security definer set search_path = public, extensions as $$
declare
  v_start timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_hits  int;
begin
  insert into public.rate_limits(key, window_start, hits) values (p_key, v_start, 1)
  on conflict (key, window_start) do update set hits = public.rate_limits.hits + 1
  returning hits into v_hits;
  return v_hits <= p_max;
end $$;

-- ใช้เป็น trigger: execute function public.trg_rate_limit('bucket', max, seconds)
create or replace function public.trg_rate_limit() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is not null and not public.check_rate_limit(tg_argv[0] || ':' || v_uid, tg_argv[1]::int, tg_argv[2]::int) then
    raise exception 'rate_limited' using errcode = 'P0001', hint = 'too many requests';
  end if;
  return new;
end $$;

create trigger likes_rl    before insert on public.likes        for each row execute function public.trg_rate_limit('like', 120, 60);
create trigger saves_rl    before insert on public.saves        for each row execute function public.trg_rate_limit('save', 120, 60);
create trigger follows_rl  before insert on public.follows      for each row execute function public.trg_rate_limit('follow', 60, 60);
create trigger reports_rl  before insert on public.reports      for each row execute function public.trg_rate_limit('report', 10, 3600);
create trigger clips_rl    before insert on public.music_clips  for each row execute function public.trg_rate_limit('clip', 20, 3600);

-- 4.3 สมัครสมาชิก: สร้าง users + settings อัตโนมัติ (email/password หรือ OAuth)
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_username text;
  v_pen      text;
  v_base     text;
begin
  v_username := lower(coalesce(new.raw_user_meta_data ->> 'username', ''));
  if v_username !~ '^[a-z0-9_]{3,20}$' then
    v_base := left(regexp_replace(lower(split_part(coalesce(new.email, ''), '@', 1)), '[^a-z0-9_]', '', 'g'), 12);
    if char_length(v_base) < 3 then v_base := 'writer'; end if;
    v_username := v_base || '_' || substr(md5(random()::text || clock_timestamp()::text), 1, 5);
  end if;
  -- ชนกับของเดิม/คำสงวน/ชื่อเก่าของคนอื่น -> เติม suffix (แอปควรเช็กล่วงหน้าด้วย is_username_available)
  while exists (select 1 from public.users where username = v_username)
     or exists (select 1 from public.reserved_names where name = v_username)
     or exists (select 1 from public.user_name_history where old_username = v_username) loop
    v_username := left(v_username, 14) || '_' || substr(md5(random()::text || clock_timestamp()::text), 1, 5);
  end loop;

  v_pen := btrim(coalesce(new.raw_user_meta_data ->> 'pen_name',
                          new.raw_user_meta_data ->> 'full_name',
                          new.raw_user_meta_data ->> 'name', v_username));
  v_pen := left(v_pen, 40);
  if char_length(v_pen) < 2 then v_pen := v_username; end if;
  while exists (select 1 from public.users where pen_name = v_pen) loop
    v_pen := left(v_pen, 34) || ' ' || substr(md5(random()::text), 1, 4);
  end loop;

  insert into public.users(id, username, pen_name) values (new.id, v_username, v_pen);
  insert into public.user_settings(user_id) values (new.id);
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users for each row execute function public.handle_new_user();

-- ตรวจ username/pen_name ตอนแก้ไข: คำสงวน, ชื่อเก่า, เปลี่ยนได้ทุก 30 วัน
create or replace function public.users_guard() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if tg_op = 'UPDATE' and new.username is distinct from old.username then
    if auth.uid() is not null and not public.is_moderator()
       and old.username_changed_at is not null and old.username_changed_at > now() - interval '30 days' then
      raise exception 'username can be changed once every 30 days' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.reserved_names where name = new.username) then
      raise exception 'username is reserved' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.user_name_history h where h.old_username = new.username and h.user_id <> new.id) then
      raise exception 'username unavailable' using errcode = 'P0001';
    end if;
    insert into public.user_name_history(old_username, user_id) values (old.username, old.id)
      on conflict (old_username) do nothing;
    new.username_changed_at := now();
  end if;
  if tg_op = 'UPDATE' and new.pen_name is distinct from old.pen_name
     and exists (select 1 from public.reserved_names where name = new.pen_name) then
    raise exception 'pen name is reserved' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger users_guard_t before update on public.users for each row execute function public.users_guard();

-- ใช้ตอนสมัคร/แก้ชื่อ: เรียกได้ทั้ง anon (ชื่อเป็นข้อมูลสาธารณะอยู่แล้ว)
create or replace function public.is_username_available(p_username text) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select lower(p_username) ~ '^[a-z0-9_]{3,20}$'
     and not exists (select 1 from public.users where username = lower(p_username))
     and not exists (select 1 from public.reserved_names where name = lower(p_username))
     and not exists (select 1 from public.user_name_history where old_username = lower(p_username))
$$;

-- login ด้วย username หรือ email: เรียกจาก server (service role) เท่านั้น
-- แล้วค่อย supabase.auth.signInWithPassword({ email, password }) ไม่เปิดอีเมลให้ client เห็น
create or replace function public.resolve_login_identifier(p_identifier text) returns text
language sql stable security definer set search_path = public, extensions, auth as $$
  select case
    when position('@' in p_identifier) > 0 then lower(btrim(p_identifier))
    else (select au.email::text from auth.users au
          join public.users u on u.id = au.id
          where u.username = lower(btrim(p_identifier)) and u.deleted_at is null limit 1)
  end
$$;

-- 4.4 บทความ: guard, ธงตรวจสอบ, สถานะ -----------------------------------
create or replace function public.articles_guard() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if tg_op = 'INSERT' then
    if new.status in ('hidden','removed') then new.status := 'draft'; end if;
  else
    -- ผู้เขียนห้าม hide/remove เอง และห้ามปลดล็อกบทความที่ถูกซ่อน
    if new.status is distinct from old.status and auth.uid() is not null and not public.is_moderator()
       and (new.status in ('hidden','removed') or old.status in ('hidden','removed')) then
      raise exception 'status change not allowed' using errcode = '42501';
    end if;
    new.updated_at := now();
  end if;
  if new.status = 'published' and new.published_at is null then new.published_at := now(); end if;
  return new;
end $$;
create trigger articles_guard_t before insert or update on public.articles
  for each row execute function public.articles_guard();

-- ตั้งธงเข้าคิวตรวจ (ไม่บล็อก): มีลิงก์ หรือมีตัวเลขยาวคล้ายเบอร์โทร/บัญชี
create or replace function public.articles_flag_review() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare v_reasons text[] := '{}';
begin
  if new.plain_text ~* '(https?://|www\.|\.(com|net|org|co\.th|in\.th)\y)' then v_reasons := v_reasons || 'url'; end if;
  if regexp_replace(new.plain_text, '[\s\-.]', '', 'g') ~ '[0-9]{9,}' then v_reasons := v_reasons || 'long_number'; end if;
  new.review_reasons := v_reasons;
  new.needs_review   := cardinality(v_reasons) > 0;
  return new;
end $$;
create trigger articles_flag_t before insert or update of plain_text on public.articles
  for each row execute function public.articles_flag_review();

-- 4.5 counters -----------------------------------------------------------
create or replace function public.trg_like_count() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if tg_op = 'INSERT' then update public.articles set like_count = like_count + 1 where id = new.article_id;
  else update public.articles set like_count = greatest(like_count - 1, 0) where id = old.article_id; end if;
  return null;
end $$;
create trigger likes_count after insert or delete on public.likes for each row execute function public.trg_like_count();

create or replace function public.trg_save_count() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if tg_op = 'INSERT' then update public.articles set save_count = save_count + 1 where id = new.article_id;
  else update public.articles set save_count = greatest(save_count - 1, 0) where id = old.article_id; end if;
  return null;
end $$;
create trigger saves_count after insert or delete on public.saves for each row execute function public.trg_save_count();

create or replace function public.trg_follow_count() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if tg_op = 'INSERT' then
    update public.users set following_count = following_count + 1 where id = new.follower_id;
    update public.users set follower_count  = follower_count  + 1 where id = new.following_id;
  else
    update public.users set following_count = greatest(following_count - 1, 0) where id = old.follower_id;
    update public.users set follower_count  = greatest(follower_count  - 1, 0) where id = old.following_id;
  end if;
  return null;
end $$;
create trigger follows_count after insert or delete on public.follows for each row execute function public.trg_follow_count();

create or replace function public.trg_event_share() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if new.type = 'share' and new.article_id is not null then
    update public.articles set share_count = share_count + 1 where id = new.article_id;
  end if;
  return null;
end $$;
create trigger events_share after insert on public.events for each row execute function public.trg_event_share();

-- 4.6 จำนวนบทความที่ใช้ clip นี้ ------------------------------------------
create or replace function public.refresh_clip_use_count(p_clip uuid) returns void
language sql security definer set search_path = public, extensions as $$
  update public.music_clips c set use_count = (
    select count(*) from public.articles a
    where a.music_clip_id = c.id and a.status = 'published' and a.deleted_at is null)
  where c.id = p_clip
$$;

create or replace function public.trg_clip_use_count() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if tg_op <> 'INSERT' then perform public.refresh_clip_use_count(old.music_clip_id); end if;
  if tg_op <> 'DELETE' then perform public.refresh_clip_use_count(new.music_clip_id); end if;
  return null;
end $$;
create trigger articles_clip_use after insert or update of music_clip_id, status, deleted_at or delete
  on public.articles for each row execute function public.trg_clip_use_count();

-- clip ต้องไม่เกินความยาวเพลง
create or replace function public.music_clips_validate() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare v_dur int;
begin
  select duration_sec into v_dur from public.music_tracks where id = new.track_id;
  if v_dur is null or new.end_ms > v_dur * 1000 then
    raise exception 'clip exceeds track duration' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger music_clips_validate_t before insert or update of start_ms, end_ms on public.music_clips
  for each row execute function public.music_clips_validate();

-- 4.7 สรุป mood (valence/arousal) ของบทความและเพลง ------------------------
-- ลำดับความน่าเชื่อถือ: admin > owner > ai (crowd ไม่นับในค่าสรุป)
create or replace function public.recompute_article_mood(p_article uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_src public.mood_source; v_val numeric; v_aro numeric;
begin
  select am.source into v_src from public.article_moods am
   where am.article_id = p_article and am.source <> 'crowd'
   order by case am.source when 'admin' then 3 when 'owner' then 2 else 1 end desc limit 1;
  if v_src is not null then
    select sum(m.valence * am.weight) / sum(am.weight), sum(m.arousal * am.weight) / sum(am.weight)
      into v_val, v_aro
      from public.article_moods am join public.moods m on m.id = am.mood_id
     where am.article_id = p_article and am.source = v_src;
  end if;
  update public.articles set valence = v_val, arousal = v_aro where id = p_article;
end $$;

create or replace function public.recompute_track_mood(p_track uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_src public.mood_source; v_val numeric; v_aro numeric;
begin
  select tm.source into v_src from public.music_track_moods tm
   where tm.track_id = p_track and tm.source <> 'crowd'
   order by case tm.source when 'admin' then 3 when 'owner' then 2 else 1 end desc limit 1;
  if v_src is not null then
    select sum(m.valence * tm.weight) / sum(tm.weight), sum(m.arousal * tm.weight) / sum(tm.weight)
      into v_val, v_aro
      from public.music_track_moods tm join public.moods m on m.id = tm.mood_id
     where tm.track_id = p_track and tm.source = v_src;
  end if;
  update public.music_tracks set valence = v_val, arousal = v_aro where id = p_track;
end $$;

create or replace function public.trg_article_mood() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if tg_op = 'INSERT' and new.source = 'owner'
     and (select count(*) from public.article_moods where article_id = new.article_id and source = 'owner') >= 3 then
    raise exception 'at most 3 moods per article' using errcode = 'P0001';
  end if;
  if tg_op = 'DELETE' then perform public.recompute_article_mood(old.article_id);
  else perform public.recompute_article_mood(new.article_id); end if;
  return null;
end $$;
create trigger article_moods_guard before insert on public.article_moods
  for each row execute function public.trg_article_mood();
create trigger article_moods_sum after insert or update or delete on public.article_moods
  for each row execute function public.trg_article_mood();

create or replace function public.trg_track_mood() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if tg_op = 'DELETE' then perform public.recompute_track_mood(old.track_id);
  else perform public.recompute_track_mood(new.track_id); end if;
  return null;
end $$;
create trigger track_moods_sum after insert or update or delete on public.music_track_moods
  for each row execute function public.trg_track_mood();

-- 4.8 เสนอเพลง: กันซ้ำ + อนุมัติ/ปฏิเสธ -----------------------------------
create or replace function public.music_suggestions_dedupe() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare v_track uuid;
begin
  select id into v_track from public.music_tracks
   where provider = new.provider and provider_track_id = new.provider_track_id;
  if v_track is not null then
    new.status := 'duplicate'; new.track_id := v_track;
  end if;
  return new;
end $$;
create trigger music_suggestions_dedupe_t before insert on public.music_suggestions
  for each row execute function public.music_suggestions_dedupe();

create or replace function public.log_moderation(p_action text, p_target_type text, p_target_id uuid, p_note text default null)
returns void language sql security definer set search_path = public, extensions as $$
  insert into public.moderation_log(actor_id, action, target_type, target_id, note)
  values (auth.uid(), p_action, p_target_type, p_target_id, p_note)
$$;

create or replace function public.approve_music_suggestion(p_suggestion uuid, p_note text default null)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare s public.music_suggestions; v_track uuid; v_clip uuid;
begin
  if not public.is_moderator() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into s from public.music_suggestions where id = p_suggestion for update;
  if not found or s.status <> 'pending' then raise exception 'suggestion not pending' using errcode = 'P0001'; end if;
  if s.duration_sec is null or s.title is null then raise exception 'metadata missing' using errcode = 'P0001'; end if;

  insert into public.music_tracks(provider, provider_track_id, title, artist, thumb_url, duration_sec,
                                  embeddable, suggested_by, approved_by, approved_at, last_checked_at)
  values (s.provider, s.provider_track_id, s.title, s.artist, s.thumb_url, s.duration_sec,
          coalesce(s.embeddable, true), s.suggested_by, auth.uid(), now(), now())
  on conflict (provider, provider_track_id) do update set status = 'approved'
  returning id into v_track;

  insert into public.music_track_moods(track_id, mood_id, source, weight)
  select v_track, m, 'owner', case when ord = 1 then 1.0 else 0.5 end
    from unnest(s.suggested_mood_ids) with ordinality as t(m, ord)
  on conflict do nothing;

  insert into public.music_clips(track_id, created_by, start_ms, end_ms, label, is_default)
  values (v_track, s.suggested_by, s.clip_start_ms, s.clip_end_ms, 'ท่อนที่ผู้เสนอเลือก',
          not exists (select 1 from public.music_clips where track_id = v_track and is_default))
  on conflict (track_id, start_ms, end_ms) do update set status = 'active'
  returning id into v_clip;

  update public.music_suggestions
     set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now(), track_id = v_track, clip_id = v_clip
   where id = p_suggestion;
  -- บทความที่รอเพลงนี้อยู่ จะได้เพลงทันที
  update public.articles set music_clip_id = v_clip, pending_suggestion_id = null
   where pending_suggestion_id = p_suggestion;

  perform public.log_moderation('music_suggestion.approve', 'music_suggestion', p_suggestion, p_note);
  return v_track;
end $$;

create or replace function public.reject_music_suggestion(p_suggestion uuid, p_reason text)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.is_moderator() then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.music_suggestions
     set status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now(), reason = p_reason
   where id = p_suggestion and status = 'pending';
  if not found then raise exception 'suggestion not pending' using errcode = 'P0001'; end if;
  update public.articles set pending_suggestion_id = null where pending_suggestion_id = p_suggestion;
  perform public.log_moderation('music_suggestion.reject', 'music_suggestion', p_suggestion, p_reason);
end $$;

-- 4.9 ฟังก์ชันสำหรับทีม moderate ------------------------------------------
create or replace function public.moderate_article(p_article uuid, p_status public.content_status, p_note text default null)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.is_moderator() then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.articles set status = p_status, needs_review = false where id = p_article;
  if not found then raise exception 'article not found' using errcode = 'P0001'; end if;
  perform public.log_moderation('article.' || p_status::text, 'article', p_article, p_note);
end $$;

create or replace function public.resolve_report(p_report uuid, p_status public.report_status, p_resolution text default null)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.is_moderator() then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.reports set status = p_status, handled_by = auth.uid(), resolution = p_resolution, handled_at = now()
   where id = p_report;
  perform public.log_moderation('report.' || p_status::text, 'report', p_report, p_resolution);
end $$;

create or replace function public.set_user_role(p_user uuid, p_role public.user_role)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.users set role = p_role where id = p_user;
  perform public.log_moderation('user.role.' || p_role::text, 'user', p_user, null);
end $$;

-- 4.10 แนะนำเพลง/บทความ ------------------------------------------------------
-- แนะนำ clip ให้ตรง mood (valence/arousal) + สุ่มเล็กน้อยให้หลากหลายแบบ IG + ดัน clip ที่คนใช้เยอะนิดหน่อย
-- เลือก clip ที่ดีที่สุด 1 อันต่อเพลง
create or replace function public.recommend_clips(
  p_valence numeric, p_arousal numeric, p_limit int default 10, p_exclude_tracks uuid[] default '{}')
returns table (clip_id uuid, track_id uuid, start_ms int, end_ms int, match_score double precision)
language sql stable security invoker set search_path = public, extensions as $$
  select s.clip_id, s.track_id, s.start_ms, s.end_ms, s.sc from (
    select distinct on (t.id)
           c.id as clip_id, t.id as track_id, c.start_ms, c.end_ms,
           (- sqrt(power((t.valence - p_valence)::float8, 2) + power((t.arousal - p_arousal)::float8, 2))
            + 0.05 * ln(1 + c.use_count) + random() * 0.25) as sc
      from public.music_clips c
      join public.music_tracks t on t.id = c.track_id
     where c.status = 'active' and t.status = 'approved' and t.availability = 'available'
       and t.embeddable and t.valence is not null and t.id <> all (p_exclude_tracks)
     order by t.id, sc desc
  ) s
  order by s.sc desc
  limit least(p_limit, 30)
$$;

-- feed "สำหรับคุณ": mood affinity ของผู้ใช้ + trending (RLS ยังกรองสิทธิ์ให้ เพราะเป็น invoker)
create or replace function public.feed_for_you(p_limit int default 20, p_offset int default 0, p_lang text default null)
returns table (article_id uuid, feed_score double precision)
language sql stable security invoker set search_path = public, extensions as $$
  select a.id,
         (ln(1 + coalesce(x.aff, 0)) + ln(1 + coalesce(t.score, 0) * 10))::double precision as fs
    from public.articles a
    left join public.article_trend t on t.article_id = a.id
    left join lateral (
      select sum(u.score * am.weight) as aff
        from public.article_moods am
        join public.user_mood_affinity u on u.mood_id = am.mood_id and u.user_id = auth.uid()
       where am.article_id = a.id and am.source in ('owner','ai')
    ) x on true
   where a.status = 'published' and a.deleted_at is null and (p_lang is null or a.lang = p_lang)
   order by fs desc, a.published_at desc
   limit least(p_limit, 50) offset greatest(p_offset, 0)
$$;

-- 4.11 งานตามเวลา (เรียกจาก pg_cron) --------------------------------------------
-- score = (3*saves + 2*likes + 4*shares + 1*reads) / (age_hours + 2)^1.5  นับต่อคนไม่ซ้ำ เฉพาะบทความอายุ <= 14 วัน
create or replace function public.refresh_trending() returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  with recent as (
    select id, published_at from public.articles
     where status = 'published' and deleted_at is null and visibility = 'public'
       and published_at > now() - interval '14 days'
  ),
  l  as (select article_id, count(*) c from public.likes where article_id in (select id from recent) group by 1),
  s  as (select article_id, count(*) c from public.saves where article_id in (select id from recent) group by 1),
  sh as (select article_id, count(distinct coalesce(user_id::text, anon_id::text)) c from public.events
          where type = 'share' and article_id in (select id from recent) group by 1),
  rc as (select article_id, count(distinct coalesce(user_id::text, anon_id::text)) c from public.events
          where type = 'read_complete' and article_id in (select id from recent) group by 1)
  insert into public.article_trend(article_id, score, computed_at)
  select r.id,
         (3 * coalesce(s.c, 0) + 2 * coalesce(l.c, 0) + 4 * coalesce(sh.c, 0) + coalesce(rc.c, 0))
           / power(extract(epoch from now() - r.published_at) / 3600 + 2, 1.5),
         now()
    from recent r
    left join l on l.article_id = r.id left join s on s.article_id = r.id
    left join sh on sh.article_id = r.id left join rc on rc.article_id = r.id
  on conflict (article_id) do update set score = excluded.score, computed_at = excluded.computed_at;

  delete from public.article_trend t
   where not exists (select 1 from public.articles a
                      where a.id = t.article_id and a.status = 'published' and a.deleted_at is null
                        and a.published_at > now() - interval '14 days');
end $$;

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
    join public.article_moods am on am.article_id = a.article_id and am.source in ('owner','ai')
   group by 1, 2;
end $$;

create or replace function public.rollup_events(p_day date default (current_date - 1)) returns void
language sql security definer set search_path = public, extensions as $$
  insert into public.article_daily_stats(article_id, day, views, unique_viewers, reads_completed, shares, music_plays, avg_dwell_ms)
  select e.article_id, p_day,
         count(*) filter (where e.type = 'view'),
         count(distinct coalesce(e.user_id::text, e.anon_id::text)) filter (where e.type = 'view'),
         count(*) filter (where e.type = 'read_complete'),
         count(*) filter (where e.type = 'share'),
         count(*) filter (where e.type = 'music_play'),
         avg(e.dwell_ms) filter (where e.dwell_ms is not null)::int
    from public.events e
   where e.article_id is not null and e.at >= p_day and e.at < p_day + 1
   group by e.article_id
  on conflict (article_id, day) do update set
    views = excluded.views, unique_viewers = excluded.unique_viewers, reads_completed = excluded.reads_completed,
    shares = excluded.shares, music_plays = excluded.music_plays, avg_dwell_ms = excluded.avg_dwell_ms
$$;

-- รักษาพื้นที่ DB บน free tier (500MB): เก็บ events ดิบ 90 วัน (สถิติรายวันยังอยู่)
create or replace function public.purge_old_data() returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  delete from public.events       where at < now() - interval '90 days';
  delete from public.rate_limits  where window_start < now() - interval '2 days';
  delete from public.ai_cache     where created_at < now() - interval '30 days';
end $$;

-- ---------------------------------------------------------------------
-- 5. ROW LEVEL SECURITY
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'users','user_settings','user_name_history','reserved_names','categories','moods','books','series',
    'music_tracks','music_clips','music_suggestions','articles','article_books','article_moods',
    'music_track_moods','likes','saves','follows','report_topics','reports','moderation_log','events',
    'article_trend','article_daily_stats','user_mood_affinity','rate_limits','ai_cache']
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- lookup: อ่านได้ทุกคน
create policy categories_read   on public.categories    for select using (true);
create policy moods_read        on public.moods         for select using (true);
create policy report_topics_read on public.report_topics for select using (is_active);
create policy trend_read        on public.article_trend for select using (true);
create policy track_moods_read  on public.music_track_moods for select using (true);

-- users
create policy users_read on public.users for select
  using (deleted_at is null or id = (select auth.uid()) or (select public.is_moderator()));
create policy users_update_self on public.users for update
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy settings_own_read   on public.user_settings for select using (user_id = (select auth.uid()));
create policy settings_own_update on public.user_settings for update
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy name_history_read   on public.user_name_history for select using (true);

-- books / series
create policy books_read on public.books for select
  using (status = 'active' or owner_id = (select auth.uid()) or (select public.is_moderator()));
create policy books_insert on public.books for insert with check (owner_id = (select auth.uid()));
create policy books_update on public.books for update
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy books_delete on public.books for delete using (owner_id = (select auth.uid()));

create policy series_read on public.series for select
  using (deleted_at is null or author_id = (select auth.uid()) or (select public.is_moderator()));
create policy series_insert on public.series for insert with check (author_id = (select auth.uid()));
create policy series_update on public.series for update
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
create policy series_delete on public.series for delete using (author_id = (select auth.uid()));

-- articles
create policy articles_read on public.articles for select using (
  author_id = (select auth.uid())
  or (select public.is_moderator())
  or (status = 'published' and deleted_at is null and (
        visibility = 'public'
        or (visibility = 'followers' and exists (
              select 1 from public.follows f
               where f.follower_id = (select auth.uid()) and f.following_id = articles.author_id))
     ))
);
create policy articles_insert on public.articles for insert with check (author_id = (select auth.uid()));
create policy articles_update on public.articles for update
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
create policy articles_delete on public.articles for delete using (author_id = (select auth.uid()));

-- article_books: ผูกได้เฉพาะของตัวเอง
create policy article_books_read on public.article_books for select
  using (exists (select 1 from public.articles a where a.id = article_id));      -- RLS ของ articles กรองให้
create policy article_books_write on public.article_books for insert with check (
  exists (select 1 from public.articles a where a.id = article_id and a.author_id = (select auth.uid()))
  and exists (select 1 from public.books b where b.id = book_id and b.owner_id = (select auth.uid())));
create policy article_books_update on public.article_books for update
  using (exists (select 1 from public.articles a where a.id = article_id and a.author_id = (select auth.uid())));
create policy article_books_delete on public.article_books for delete
  using (exists (select 1 from public.articles a where a.id = article_id and a.author_id = (select auth.uid())));

-- article_moods: ผู้เขียนเขียน source=owner ได้เท่านั้น (ai/admin ผ่าน service role)
create policy article_moods_read on public.article_moods for select
  using (exists (select 1 from public.articles a where a.id = article_id));
create policy article_moods_insert on public.article_moods for insert with check (
  source = 'owner' and exists (select 1 from public.articles a where a.id = article_id and a.author_id = (select auth.uid())));
create policy article_moods_delete on public.article_moods for delete using (
  source = 'owner' and exists (select 1 from public.articles a where a.id = article_id and a.author_id = (select auth.uid())));

-- music
create policy tracks_read on public.music_tracks for select
  using (status = 'approved' or suggested_by = (select auth.uid()) or (select public.is_moderator()));
create policy clips_read on public.music_clips for select using (
  exists (select 1 from public.music_tracks t where t.id = track_id)
  and (status = 'active' or created_by = (select auth.uid()) or (select public.is_moderator())));
create policy clips_insert on public.music_clips for insert with check (
  created_by = (select auth.uid()) and is_default = false
  and exists (select 1 from public.music_tracks t where t.id = track_id and t.status = 'approved'));
create policy clips_update_own on public.music_clips for update
  using (created_by = (select auth.uid())) with check (created_by = (select auth.uid()));
create policy clips_delete_own on public.music_clips for delete
  using (created_by = (select auth.uid()) and use_count = 0);
create policy suggestions_read on public.music_suggestions for select
  using (suggested_by = (select auth.uid()) or (select public.is_moderator()));

-- social: likes/saves เป็นส่วนตัว, follows เปิดเผย
create policy likes_read   on public.likes for select using (user_id = (select auth.uid()));
create policy likes_insert on public.likes for insert with check (
  user_id = (select auth.uid()) and exists (select 1 from public.articles a where a.id = article_id));
create policy likes_delete on public.likes for delete using (user_id = (select auth.uid()));
create policy saves_read   on public.saves for select using (user_id = (select auth.uid()));
create policy saves_insert on public.saves for insert with check (
  user_id = (select auth.uid()) and exists (select 1 from public.articles a where a.id = article_id));
create policy saves_delete on public.saves for delete using (user_id = (select auth.uid()));
create policy follows_read   on public.follows for select using (true);
create policy follows_insert on public.follows for insert with check (follower_id = (select auth.uid()));
create policy follows_delete on public.follows for delete using (follower_id = (select auth.uid()));

-- reports / log / stats
create policy reports_insert on public.reports for insert with check (reporter_id = (select auth.uid()));
create policy reports_read   on public.reports for select
  using (reporter_id = (select auth.uid()) or (select public.is_moderator()));
create policy modlog_read    on public.moderation_log for select using ((select public.is_moderator()));
create policy daily_stats_read on public.article_daily_stats for select using (
  (select public.is_moderator())
  or exists (select 1 from public.articles a where a.id = article_id and a.author_id = (select auth.uid())));
create policy affinity_read  on public.user_mood_affinity for select using (user_id = (select auth.uid()));
-- events, rate_limits, ai_cache, reserved_names: ไม่มี policy = client เข้าไม่ได้ (service role ข้าม RLS)

-- ---------------------------------------------------------------------
-- 6. สิทธิ์ระดับ column (ชั้นป้องกันที่สองต่อจาก RLS)
-- ---------------------------------------------------------------------
revoke insert, update, delete, truncate on all tables in schema public from anon, authenticated;

grant update (username, pen_name, tagline, bio, avatar_path, links) on public.users to authenticated;
grant update (locale, theme, analytics_consent_at, terms_accepted_at) on public.user_settings to authenticated;

grant insert (owner_id, title, cover_path, blurb, buy_links, status) on public.books to authenticated;
grant update (title, cover_path, blurb, buy_links, status)           on public.books to authenticated;
grant delete on public.books to authenticated;

grant insert (author_id, slug, title, description, cover_path) on public.series to authenticated;
grant update (slug, title, description, cover_path, deleted_at) on public.series to authenticated;
grant delete on public.series to authenticated;

grant insert (author_id, slug, title, cover_path, lang, content, content_hash, plain_text, excerpt,
              word_count, reading_minutes, category_id, series_id, episode_no, music_clip_id,
              pending_suggestion_id, visibility, status, ownership_confirmed_at)
  on public.articles to authenticated;
grant update (slug, title, cover_path, lang, content, content_hash, plain_text, excerpt,
              word_count, reading_minutes, category_id, series_id, episode_no, music_clip_id,
              pending_suggestion_id, visibility, status, ownership_confirmed_at, deleted_at)
  on public.articles to authenticated;
grant delete on public.articles to authenticated;

grant insert, update, delete on public.article_books to authenticated;
grant insert (article_id, mood_id, source, role, weight) on public.article_moods to authenticated;
grant delete on public.article_moods to authenticated;

grant insert (track_id, start_ms, end_ms, label) on public.music_clips to authenticated;
grant update (label) on public.music_clips to authenticated;
grant delete on public.music_clips to authenticated;

grant insert, delete on public.likes, public.saves, public.follows to authenticated;
grant insert (reporter_id, target_type, target_id, topic_id, reason) on public.reports to authenticated;

-- ฟังก์ชัน: ปิดทั้งหมดก่อน แล้วเปิดเฉพาะที่ client ต้องเรียก
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.is_moderator(), public.is_admin()                  to anon, authenticated;
grant execute on function public.is_username_available(text)                         to anon, authenticated;
grant execute on function public.recommend_clips(numeric, numeric, int, uuid[])     to anon, authenticated;
grant execute on function public.feed_for_you(int, int, text)                        to authenticated;
grant execute on function public.approve_music_suggestion(uuid, text)                to authenticated;
grant execute on function public.reject_music_suggestion(uuid, text)                 to authenticated;
grant execute on function public.moderate_article(uuid, public.content_status, text) to authenticated;
grant execute on function public.resolve_report(uuid, public.report_status, text)    to authenticated;
grant execute on function public.set_user_role(uuid, public.user_role)               to authenticated;
-- resolve_login_identifier: ไม่ grant ให้ใคร = เรียกได้เฉพาะ service role ฝั่ง server

-- ---------------------------------------------------------------------
-- 7. STORAGE (free: 1GB) — path = {user_id}/{uuid}.webp
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('avatars', 'avatars', true,  524288, array['image/webp','image/jpeg','image/png']),
  ('covers',  'covers',  true, 1048576, array['image/webp','image/jpeg','image/png'])
on conflict (id) do nothing;

create policy "own images select" on storage.objects for select to authenticated
  using (bucket_id in ('avatars','covers') and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own images insert" on storage.objects for insert to authenticated
  with check (bucket_id in ('avatars','covers') and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own images update" on storage.objects for update to authenticated
  using (bucket_id in ('avatars','covers') and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own images delete" on storage.objects for delete to authenticated
  using (bucket_id in ('avatars','covers') and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------------------------------------------------------------------
-- 8. SEED
-- ---------------------------------------------------------------------
insert into public.reserved_names(name) values
 ('admin'),('administrator'),('root'),('support'),('help'),('api'),('www'),('app'),('settings'),
 ('login'),('logout'),('register'),('signup'),('signin'),('auth'),('me'),('explore'),('feed'),
 ('trending'),('latest'),('following'),('search'),('write'),('new'),('edit'),('tag'),('tags'),
 ('category'),('categories'),('mood'),('moods'),('music'),('book'),('books'),('series'),('report'),
 ('privacy'),('terms'),('about'),('storylog'),('logify'),('moderator'),('mod'),('staff'),('official'),
 ('th'),('en'),('static'),('assets'),('profile'),('user'),('users'),('null'),('undefined')
on conflict do nothing;

insert into public.categories(slug, name_th, name_en, color_token, sort_order) values
 ('fiction',    'นิยาย',      'Fiction',    'accent', 1),
 ('short-story','เรื่องสั้น',  'Short story','moss',   2),
 ('poetry',     'กวี',        'Poetry',     'dusk',   3),
 ('essay',      'ความเรียง',  'Essay',      'brick',  4),
 ('experience', 'ประสบการณ์', 'Experience', 'sand',   5),
 ('letter',     'จดหมาย',     'Letter',     'rose',   6)
on conflict do nothing;

insert into public.moods(slug, name_th, name_en, valence, arousal, color_token, sort_order) values
 ('warm',        'อบอุ่น',     'Warm',        0.70,  0.20, 'accent', 1),
 ('cheerful',    'สดใส',       'Cheerful',    0.80,  0.70, 'sand',   2),
 ('romantic',    'โรแมนติก',   'Romantic',    0.70,  0.40, 'rose',   3),
 ('hopeful',     'มีความหวัง', 'Hopeful',     0.60,  0.10, 'moss',   4),
 ('calm',        'สงบ',        'Calm',        0.50, -0.70, 'dusk',   5),
 ('nostalgic',   'คิดถึง',     'Nostalgic',  -0.10, -0.30, 'sand',   6),
 ('bittersweet', 'ขมปนหวาน',   'Bittersweet', 0.00, -0.10, 'brick',  7),
 ('lonely',      'เหงา',       'Lonely',     -0.50, -0.40, 'dusk',   8),
 ('sad',         'เศร้า',      'Sad',        -0.70, -0.50, 'dusk',   9),
 ('suspense',    'ลุ้นระทึก',  'Suspense',   -0.20,  0.80, 'brick', 10),
 ('eerie',       'หลอน',       'Eerie',      -0.50,  0.50, 'moss',  11),
 ('angry',       'คับแค้น',    'Angry',      -0.70,  0.80, 'brick', 12)
on conflict do nothing;

insert into public.report_topics(name_th, name_en, description, applies_to, sort_order) values
 ('สแปม/โฆษณา',                   'Spam / ads',          null, '{article,user}', 1),
 ('คุกคาม/ล่วงละเมิด',            'Harassment',          null, '{article,user}', 2),
 ('เนื้อหาไม่เหมาะสม',            'Inappropriate',       'ทางเพศ ความรุนแรง', '{article,music_clip}', 3),
 ('ละเมิดลิขสิทธิ์/ลอกงาน',       'Plagiarism / copyright', null, '{article}', 4),
 ('เป็นเนื้อเพลงฉบับเต็ม',        'Full song lyrics',    'ลงเนื้อเพลงทั้งเพลงโดยไม่ได้รับอนุญาต', '{article}', 5),
 ('ลิงก์หลอกลวง/ขายของ',          'Scam / selling',      null, '{article,user}', 6),
 ('เปิดเผยข้อมูลส่วนบุคคล',       'Personal data',       null, '{article,user}', 7),
 ('เพลงไม่ตรงกับที่เสนอ/ไม่เหมาะสม','Wrong or unsuitable music', null, '{music_suggestion,music_clip}', 8),
 ('อื่นๆ',                         'Other',               null, '{article,user,music_suggestion,music_clip}', 99);

-- ---------------------------------------------------------------------
-- 9. pg_cron (free tier ใช้ได้) — ถ้า extension ไม่พร้อมจะข้ามไป
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('refresh-trending',   '*/15 * * * *', 'select public.refresh_trending()');
    perform cron.schedule('refresh-affinity',   '30 20 * * *',  'select public.refresh_user_mood_affinity()');  -- UTC (ตี 3 เวลาไทย)
    perform cron.schedule('rollup-events',      '10 17 * * *',  'select public.rollup_events(current_date - 1)');
    perform cron.schedule('purge-old-data',     '40 20 * * *',  'select public.purge_old_data()');
  end if;
end $$;
