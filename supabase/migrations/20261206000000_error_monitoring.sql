-- =====================================================================
-- ERROR MONITORING (self-hosted ใน Postgres) · แท็บ "Errors" ในหน้า /admin/support
-- ต้องรันหลัง 20261124000000_notifications.sql (แก้ _staff_counts / staff_push_collect) และ 20261123000000 (_rl_over)
-- กติกา SEC P1 เหมือน support: ตารางปิดทุกสิทธิ์ของ anon/authenticated + RLS เปิดไม่มี policy
--   เขียน: error_ingest_svc (service_role เท่านั้น) จาก route /api/errors และ instrumentation.ts
--   อ่าน/จัดการ: admin_errors_* (security definer, เช็ก is_admin ข้างใน = admin เท่านั้น เพราะมี stack trace)
-- ข้อมูลที่เก็บ: ข้อความ/ stack ที่ผ่านการ scrub ฝั่ง TS แล้ว · ไม่เก็บ IP (เก็บแฮชไว้ใช้ rate limit ชั่วคราวใน rate_limits เท่านั้น)
-- retention: occurrences 30 วัน · กลุ่มที่ปิดแล้วเกิน 30 วัน · ทุกกลุ่มที่เงียบเกิน 90 วัน (pg_cron)
-- =====================================================================
begin;

-- ───────────── ตาราง ─────────────
create table if not exists public.error_groups (
  id           uuid primary key default gen_random_uuid(),
  fingerprint  text not null unique check (fingerprint ~ '^[0-9a-f]{32}$'),
  kind         text not null check (kind in ('server','client','action','api')),
  name         text check (char_length(name) <= 100),
  message      text not null check (char_length(message) between 1 and 500),
  top_frame    text check (char_length(top_frame) <= 300),
  stack        text check (char_length(stack) <= 4000),
  status       text not null default 'new' check (status in ('new','ack','resolved','ignored')),
  count        bigint not null default 1 check (count >= 1),
  first_seen   timestamptz not null default now(),
  last_seen    timestamptz not null default now(),
  reopened_at  timestamptz,
  last_url     text check (char_length(last_url) <= 300),
  last_release text check (char_length(last_release) <= 40),
  last_locale  text check (last_locale in ('th','en'))
);
create index if not exists error_groups_status_seen_idx on public.error_groups (status, last_seen desc);
create index if not exists error_groups_seen_idx on public.error_groups (last_seen);

create table if not exists public.error_occurrences (
  id        bigint generated always as identity primary key,
  group_id  uuid not null references public.error_groups(id) on delete cascade,
  at        timestamptz not null default now(),
  url       text check (char_length(url) <= 300),
  locale    text check (locale in ('th','en')),
  release   text check (char_length(release) <= 40),
  user_id   uuid references public.users(id) on delete set null,
  ua        text check (char_length(ua) <= 200),
  ctx       jsonb not null default '{}'::jsonb
              check (jsonb_typeof(ctx) = 'object' and pg_column_size(ctx) <= 1024)
);
create index if not exists error_occurrences_group_idx on public.error_occurrences (group_id, id desc);
create index if not exists error_occurrences_at_idx on public.error_occurrences (at);

-- จำนวนต่อวัน (UTC) ไว้วาดกราฟ 14 วัน: เก็บเลขเดียวต่อกลุ่มต่อวัน ไม่โตตามจำนวน error
create table if not exists public.error_daily (
  group_id uuid not null references public.error_groups(id) on delete cascade,
  day      date not null,
  n        integer not null default 0 check (n >= 0),
  primary key (group_id, day)
);
create index if not exists error_daily_day_idx on public.error_daily (day);

create table if not exists public.error_events (
  id          bigint generated always as identity primary key,
  group_id    uuid not null references public.error_groups(id) on delete cascade,
  actor_id    uuid references public.users(id) on delete set null,
  action      text not null check (action in ('status','note','reopen')),
  from_status text,
  to_status   text,
  note        text check (char_length(note) <= 1000),
  at          timestamptz not null default now()
);
create index if not exists error_events_group_idx on public.error_events (group_id, at);

alter table public.error_groups      enable row level security;
alter table public.error_occurrences enable row level security;
alter table public.error_daily       enable row level security;
alter table public.error_events      enable row level security;
revoke all on public.error_groups, public.error_occurrences, public.error_daily, public.error_events
  from public, anon, authenticated;
grant all on public.error_groups, public.error_occurrences, public.error_daily, public.error_events to service_role;

-- ───────────── ตัวช่วยภายใน ─────────────
create or replace function public._error_guard() returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid := auth.uid();
begin
  if v is null or not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return v;
end $$;

-- แถวในคิว (ไม่มี stack: ดึงตอนเปิดดู) + spark 14 วัน (เก่า -> ใหม่, วันสุดท้าย = วันนี้ UTC)
create or replace function public._error_item(p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', g.id, 'kind', g.kind, 'name', g.name, 'message', g.message, 'top_frame', g.top_frame,
    'status', g.status, 'count', g.count,
    'first_seen', g.first_seen, 'last_seen', g.last_seen, 'reopened_at', g.reopened_at,
    'last_url', g.last_url, 'last_release', g.last_release, 'last_locale', g.last_locale,
    'spark', (select coalesce(jsonb_agg(coalesce(d.n, 0) order by i.i), '[]'::jsonb)
                from generate_series(0, 13) as i(i)
                left join error_daily d
                  on d.group_id = g.id and d.day = ((now() at time zone 'utc')::date - 13 + i.i)))
  from error_groups g where g.id = p_id;
$$;

revoke all on function public._error_guard() from public, anon, authenticated;
revoke all on function public._error_item(uuid) from public, anon, authenticated;

-- ───────────── รับ error (service_role เท่านั้น) ─────────────
-- fingerprint คำนวณฝั่ง TS (kind + ชื่อ + ข้อความที่ normalize + top frame) · ที่นี่ตรวจรูปแบบเท่านั้น
create or replace function public.error_ingest_svc(
  p_fingerprint text, p_kind text, p_name text, p_message text, p_stack text, p_top_frame text,
  p_url text, p_locale text, p_release text, p_user uuid, p_ua text, p_ip_hash text, p_ctx jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_msg    text := left(btrim(coalesce(p_message, '')), 500);
  v_ctx    jsonb := case when jsonb_typeof(p_ctx) = 'object' then p_ctx else '{}'::jsonb end;
  v_locale text := case when p_locale in ('th','en') then p_locale end;
  v_day    date := (now() at time zone 'utc')::date;
  v_id     uuid; v_new boolean; v_prev text; v_reopened boolean := false;
begin
  if coalesce(p_kind, '') not in ('server','client','action','api')
     or coalesce(p_fingerprint, '') !~ '^[0-9a-f]{32}$'
     or char_length(v_msg) < 1 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if pg_column_size(v_ctx) > 1024 then v_ctx := '{}'::jsonb; end if;

  -- rate limit: ต่อแหล่งที่มา (แฮช IP ของ client) -> เพดานรวม · error ฝั่งเซิร์ฟเวอร์ไม่มี IP จึงโดนแค่เพดานรวม
  if p_ip_hash is not null and _rl_over('err:ip:' || p_ip_hash, 20, 120) then
    return jsonb_build_object('ok', false, 'code', 'rate_limited');
  end if;
  if _rl_over('err:all', 300, 3000) then
    return jsonb_build_object('ok', false, 'code', 'rate_limited');
  end if;

  -- ล็อกแถวเดิม (ถ้ามี) เพื่อรู้สถานะก่อนอัปเดต · ingest ของ fingerprint เดียวกันจึงเรียงคิวกัน
  select status into v_prev from error_groups where fingerprint = p_fingerprint for update;
  v_reopened := coalesce(v_prev = 'resolved', false);

  insert into error_groups as g
    (fingerprint, kind, name, message, top_frame, stack, last_url, last_release, last_locale)
  values
    (p_fingerprint, p_kind, left(nullif(btrim(coalesce(p_name, '')), ''), 100), v_msg,
     left(p_top_frame, 300), left(p_stack, 4000), left(p_url, 300), left(p_release, 40), v_locale)
  on conflict (fingerprint) do update set
    count        = g.count + 1,
    last_seen    = now(),
    last_url     = coalesce(excluded.last_url, g.last_url),
    last_release = coalesce(excluded.last_release, g.last_release),
    last_locale  = coalesce(excluded.last_locale, g.last_locale),
    stack        = coalesce(g.stack, excluded.stack),
    top_frame    = coalesce(g.top_frame, excluded.top_frame),
    -- เกิดซ้ำหลังแก้แล้ว = เปิดใหม่อัตโนมัติ · ละเว้น/รับทราบคงสถานะเดิม
    status       = case when g.status = 'resolved' then 'new' else g.status end,
    reopened_at  = case when g.status = 'resolved' then now() else g.reopened_at end
  returning g.id, (g.xmax = 0)
  into v_id, v_new;

  insert into error_occurrences (group_id, url, locale, release, user_id, ua, ctx)
  values (v_id, left(p_url, 300), v_locale, left(p_release, 40), p_user, left(p_ua, 200), v_ctx);
  -- เก็บแค่ 20 ครั้งล่าสุดต่อกลุ่ม
  delete from error_occurrences
   where id in (select id from error_occurrences where group_id = v_id order by id desc offset 20);

  insert into error_daily (group_id, day, n) values (v_id, v_day, 1)
  on conflict (group_id, day) do update set n = error_daily.n + 1;

  if v_reopened then
    insert into error_events (group_id, action, from_status, to_status) values (v_id, 'reopen', 'resolved', 'new');
  end if;

  return jsonb_build_object('ok', true, 'id', v_id, 'is_new', v_new, 'reopened', v_reopened);
end $$;

-- ───────────── ฝั่งแอดมิน ─────────────
create or replace function public.admin_errors_queue() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform _error_guard();
  -- เรื่องที่ยังเปิดอยู่มาก่อน แล้วล่าสุดก่อน · เพดาน 500 กลุ่ม
  return coalesce((
    select jsonb_agg(_error_item(x.id) order by x.is_open desc, x.last_seen desc)
      from (select id, last_seen, (status in ('new','ack')) as is_open
              from error_groups order by (status in ('new','ack')) desc, last_seen desc limit 500) x
  ), '[]'::jsonb);
end $$;

create or replace function public.admin_errors_get(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare g error_groups;
begin
  perform _error_guard();
  select * into g from error_groups where id = p_id;
  if not found then raise exception 'error_not_found'; end if;
  return jsonb_build_object(
    'item', _error_item(p_id),
    'stack', g.stack,
    'occurrences', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', o.id, 'at', o.at, 'url', o.url, 'locale', o.locale, 'release', o.release,
               'ua', o.ua, 'ctx', o.ctx,
               'user', case when u.id is null then null
                            else jsonb_build_object('username', u.username::text, 'pen_name', u.pen_name::text) end)
             order by o.id desc)
        from error_occurrences o left join users u on u.id = o.user_id
       where o.group_id = p_id), '[]'::jsonb),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', e.id, 'actor_name', ua.pen_name::text, 'action', e.action,
               'from_status', e.from_status, 'to_status', e.to_status, 'note', e.note, 'at', e.at)
             order by e.at, e.id)
        from error_events e left join users ua on ua.id = e.actor_id
       where e.group_id = p_id), '[]'::jsonb));
end $$;

create or replace function public.admin_errors_set_status(p_id uuid, p_status text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := _error_guard(); g error_groups;
begin
  if p_status not in ('new','ack','resolved','ignored') then raise exception 'bad_status'; end if;
  select * into g from error_groups where id = p_id for update;
  if not found then raise exception 'error_not_found'; end if;
  if g.status = p_status then return _error_item(p_id); end if;
  update error_groups set status = p_status where id = p_id;
  insert into error_events (group_id, actor_id, action, from_status, to_status, note)
  values (p_id, v_uid, 'status', g.status, p_status, left(nullif(btrim(coalesce(p_note, '')), ''), 500));
  return _error_item(p_id);
end $$;

create or replace function public.admin_errors_add_note(p_id uuid, p_note text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := _error_guard(); v_note text := left(btrim(coalesce(p_note, '')), 1000);
begin
  if char_length(v_note) < 1 then raise exception 'note_required'; end if;
  if not exists (select 1 from error_groups where id = p_id) then raise exception 'error_not_found'; end if;
  insert into error_events (group_id, actor_id, action, note) values (p_id, v_uid, 'note', v_note);
  return _error_item(p_id);
end $$;

-- ลบถาวร (ประวัติและกราฟของกลุ่มหายตาม) · บันทึกใน moderation_log
create or replace function public.admin_errors_delete(p_id uuid, p_note text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := _error_guard(); v_note text := left(btrim(coalesce(p_note, '')), 500); v_msg text;
begin
  if char_length(v_note) < 3 then raise exception 'note_required'; end if;
  delete from error_groups where id = p_id returning left(message, 120) into v_msg;
  if not found then raise exception 'error_not_found'; end if;
  insert into moderation_log (actor_id, action, target_type, target_id, note)
  values (v_uid, 'error_delete', 'error_group', p_id, left(v_note || ' | ' || v_msg, 500));
  return jsonb_build_object('id', p_id);
end $$;

create or replace function public.error_purge() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from error_occurrences where at < now() - interval '30 days';
  delete from error_daily where day < (now() at time zone 'utc')::date - 30;
  delete from error_groups where status in ('resolved','ignored') and last_seen < now() - interval '30 days';
  delete from error_groups where last_seen < now() - interval '90 days';
end $$;

-- ───────────── คิวทีมงาน: เพิ่ม errors_new (admin เท่านั้น) เข้า flow push เดิม ─────────────
create or replace function public._staff_counts() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'music_pending',      (select count(*) from music_suggestions where status = 'pending'),
    'reports_open',       (select count(*) from reports where status = 'open'),
    'support_new',        (select count(*) from support_tickets where status = 'new' and deleted_at is null),
    'articles_review',    (select count(*) from articles where needs_review and deleted_at is null),
    'payments_attention', (select count(*) from subscriptions where status = 'past_due'),
    'music_unavailable',  (select count(*) from music_tracks where status = 'approved' and availability = 'unavailable'),
    'errors_new',         (select count(*) from error_groups where status = 'new'));
$$;

create or replace function public.staff_queue_counts() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if auth.uid() is null or not public.is_moderator() then raise exception 'forbidden' using errcode = '42501'; end if;
  v := public._staff_counts();
  if not public.is_admin() then v := v - 'payments_attention' - 'music_unavailable' - 'errors_new'; end if;
  return v;
end $$;

create or replace function public.staff_push_collect() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c jsonb := public._staff_counts(); k text; v int; st staff_push_state; out jsonb := '[]'::jsonb;
  adm boolean; cool interval;
begin
  foreach k in array array['music_pending','reports_open','support_new','articles_review','payments_attention','music_unavailable','errors_new'] loop
    v := coalesce((c ->> k)::int, 0);
    adm := k in ('payments_attention','music_unavailable','errors_new');
    cool := case when adm then interval '15 minutes' else interval '5 minutes' end;
    insert into staff_push_state (kind) values (k) on conflict do nothing;
    select * into st from staff_push_state where kind = k for update;
    if v > st.last_count and (st.last_pushed_at is null or now() - st.last_pushed_at >= cool) then
      out := out || jsonb_build_object('kind', k, 'count', v, 'new', v - st.last_count,
                                       'audience', case when adm then 'admin' else 'moderator' end);
      update staff_push_state set last_count = v, last_pushed_at = now() where kind = k;
    elsif v < st.last_count then
      update staff_push_state set last_count = v where kind = k;
    end if;
  end loop;
  return out;
end $$;

-- ───────────── สิทธิ์ ─────────────
revoke all on function public._staff_counts() from public, anon, authenticated;
revoke all on function public.staff_push_collect() from public, anon, authenticated;
grant execute on function public.staff_push_collect() to service_role;
revoke all on function public.staff_queue_counts() from public, anon;
grant execute on function public.staff_queue_counts() to authenticated;

revoke all on function public.error_ingest_svc(text,text,text,text,text,text,text,text,text,uuid,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.error_ingest_svc(text,text,text,text,text,text,text,text,text,uuid,text,text,jsonb) to service_role;
revoke all on function public.error_purge() from public, anon, authenticated;
grant execute on function public.error_purge() to service_role;

revoke all on function public.admin_errors_queue()                        from public, anon;
revoke all on function public.admin_errors_get(uuid)                      from public, anon;
revoke all on function public.admin_errors_set_status(uuid,text,text)     from public, anon;
revoke all on function public.admin_errors_add_note(uuid,text)            from public, anon;
revoke all on function public.admin_errors_delete(uuid,text)              from public, anon;
grant execute on function public.admin_errors_queue()                     to authenticated;
grant execute on function public.admin_errors_get(uuid)                   to authenticated;
grant execute on function public.admin_errors_set_status(uuid,text,text)  to authenticated;
grant execute on function public.admin_errors_add_note(uuid,text)         to authenticated;
grant execute on function public.admin_errors_delete(uuid,text)           to authenticated;

-- ───────────── ล้างข้อมูลเก่า (pg_cron ถ้ามี) ─────────────
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('error-purge', '40 20 * * *', 'select public.error_purge()');
  end if;
exception when others then null; end $$;

commit;

-- ---------------- ROLLBACK ----------------
-- select cron.unschedule('error-purge');
-- drop function if exists public.error_ingest_svc(text,text,text,text,text,text,text,text,text,uuid,text,text,jsonb), public.error_purge(),
--   public.admin_errors_queue(), public.admin_errors_get(uuid), public.admin_errors_set_status(uuid,text,text),
--   public.admin_errors_add_note(uuid,text), public.admin_errors_delete(uuid,text), public._error_item(uuid), public._error_guard();
-- drop table public.error_events, public.error_daily, public.error_occurrences, public.error_groups;   -- ข้อมูลหาย
-- แล้วรัน _staff_counts / staff_queue_counts / staff_push_collect เวอร์ชันใน 20261124000000_notifications.sql ซ้ำ
