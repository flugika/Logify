-- =====================================================================
-- Notifications: user inbox (แถวต่อกลุ่ม) + staff queue (นับสด) + Web Push
-- ต้องรันหลัง 20261123000002_terms_version.sql
-- กติกา SEC P1: ตารางปิดสิทธิ์ anon/authenticated (ยกเว้น select ของตัวเองให้ Realtime)
--   สร้าง noti ได้ทางเดียว: _notify_safe() จาก trigger / notify_svc() จาก server (service_role)
--   ฟังก์ชัน noti ห้ามทำให้งานหลักล้ม: ทุกอย่างห่อ exception ไว้
-- =====================================================================
begin;

-- ───────────── ตาราง ─────────────
create table if not exists public.notifications (
  id               uuid primary key default gen_random_uuid(),
  recipient_id     uuid not null references public.users(id) on delete cascade,
  type             text not null check (type ~ '^[a-z_]{2,40}$'),
  group_key        text not null check (char_length(group_key) <= 120),
  event_count      int  not null default 1 check (event_count >= 1),
  actors           uuid[] not null default '{}' check (cardinality(actors) <= 3),  -- 3 คนล่าสุด (ใหม่สุดก่อน)
  target_type      text,
  target_id        uuid,
  payload          jsonb not null default '{}'::jsonb
                     check (jsonb_typeof(payload) = 'object' and pg_column_size(payload) <= 1024),
  priority         text not null default 'normal' check (priority in ('low','normal','high')),
  push_window_sec  int  not null default 0 check (push_window_sec >= 0),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  read_at          timestamptz,
  push_due_at      timestamptz,          -- null = ไม่มี push รอส่ง
  pushed_at        timestamptz,
  pushed_count     int not null default 0
);
-- กลุ่มเดียวที่ยังไม่อ่านมีแถวเดียว -> upsert รวมยอด
create unique index if not exists notifications_open_group
  on public.notifications (recipient_id, group_key) where read_at is null;
create index if not exists notifications_inbox  on public.notifications (recipient_id, updated_at desc);
create index if not exists notifications_unread on public.notifications (recipient_id) where read_at is null;
create index if not exists notifications_push_due on public.notifications (push_due_at) where push_due_at is not null;

-- กันคนเดิมไลก์-เลิก-ไลก์ / ติดตาม-เลิก-ติดตาม แล้วได้ noti ซ้ำ (หนึ่ง actor ต่อหนึ่งกลุ่ม)
create table if not exists public.notification_seen (
  recipient_id uuid not null,
  group_key    text not null,
  actor_id     uuid not null,
  at           timestamptz not null default now(),
  primary key (recipient_id, group_key, actor_id)
);
create index if not exists notification_seen_at on public.notification_seen (at);

create table if not exists public.notification_prefs (
  user_id uuid not null references public.users(id) on delete cascade,
  type    text not null check (type ~ '^[a-z_]{2,40}$'),
  in_app  boolean not null default true,
  push    boolean not null default true,
  primary key (user_id, type)
);

create table if not exists public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.users(id) on delete cascade,
  endpoint   text not null unique check (char_length(endpoint) <= 1000),
  p256dh     text not null,
  auth       text not null,
  ua         text check (char_length(ua) <= 200),
  created_at timestamptz not null default now(),
  last_ok_at timestamptz
);
create index if not exists push_subscriptions_user on public.push_subscriptions (user_id);

-- ยอดคิวที่เคยแจ้ง staff ไปแล้ว (กัน push ซ้ำ)
create table if not exists public.staff_push_state (
  kind           text primary key,
  last_count     int not null default 0,
  last_pushed_at timestamptz
);

alter table public.notifications       enable row level security;
alter table public.notification_seen   enable row level security;
alter table public.notification_prefs  enable row level security;
alter table public.push_subscriptions  enable row level security;
alter table public.staff_push_state    enable row level security;

revoke all on public.notifications, public.notification_seen, public.notification_prefs,
              public.push_subscriptions, public.staff_push_state from public, anon, authenticated;
grant all on public.notifications, public.notification_seen, public.notification_prefs,
             public.push_subscriptions, public.staff_push_state to service_role;

-- อ่านของตัวเองได้ เพื่อให้ Realtime ส่ง event มา (แอปอ่านข้อมูลจริงผ่าน notif_list)
grant select (id, recipient_id) on public.notifications to authenticated;
drop policy if exists notifications_read_own on public.notifications;
create policy notifications_read_own on public.notifications
  for select to authenticated using (recipient_id = (select auth.uid()));

do $$ begin
  alter publication supabase_realtime add table public.notifications;
exception when others then null; end $$;

-- ───────────── แกนกลาง: _notify ─────────────
-- p_window = วินาทีที่หน่วง push (นับจากเหตุการณ์แรกของกลุ่ม) · 0 = ส่งทันที
create or replace function public._notify(
  p_recipient uuid, p_type text, p_group text, p_actor uuid default null,
  p_target_type text default null, p_target_id uuid default null,
  p_payload jsonb default '{}'::jsonb, p_window int default 0, p_priority text default 'normal')
returns void language plpgsql security definer set search_path = public as $$
declare
  v_in_app boolean := true; v_push boolean := true;
  v_due timestamptz; i int;
begin
  if p_recipient is null or p_recipient is not distinct from p_actor then return; end if;
  if not exists (select 1 from users where id = p_recipient and deleted_at is null) then return; end if;

  select np.in_app, np.push into v_in_app, v_push
    from notification_prefs np where np.user_id = p_recipient and np.type = p_type;
  if not found then v_in_app := true; v_push := true; end if;
  if not v_in_app then return; end if;

  if p_actor is not null then
    insert into notification_seen (recipient_id, group_key, actor_id)
    values (p_recipient, p_group, p_actor) on conflict do nothing;
    if not found then return; end if;
  end if;

  v_due := case when v_push then now() + make_interval(secs => greatest(p_window, 0)) end;

  for i in 1..2 loop
    update notifications set
      event_count = event_count + 1,
      actors      = case when p_actor is null then actors
                         else (array[p_actor] || array_remove(actors, p_actor))[1:3] end,
      payload     = case when p_payload = '{}'::jsonb then payload else p_payload end,
      updated_at  = now(),
      -- window นับจากเหตุการณ์แรก: ถ้ามีนัดอยู่แล้วไม่ขยับ · ถ้าเพิ่งส่งไป รอรอบถัดไปตาม window (cooldown)
      push_due_at = case
        when not v_push then null
        when push_due_at is not null then push_due_at
        when pushed_at is not null then greatest(pushed_at + make_interval(secs => push_window_sec), now())
        else v_due end
    where recipient_id = p_recipient and group_key = p_group and read_at is null;
    if found then return; end if;

    begin
      insert into notifications (recipient_id, type, group_key, actors, target_type, target_id,
                                 payload, priority, push_window_sec, push_due_at)
      values (p_recipient, p_type, p_group,
              case when p_actor is null then '{}' else array[p_actor] end,
              p_target_type, p_target_id, coalesce(p_payload, '{}'::jsonb),
              p_priority, greatest(p_window, 0), v_due);
      return;
    exception when unique_violation then null;   -- แข่งกับอีก transaction -> วนไป update
    end;
  end loop;
end $$;

create or replace function public._notify_safe(
  p_recipient uuid, p_type text, p_group text, p_actor uuid default null,
  p_target_type text default null, p_target_id uuid default null,
  p_payload jsonb default '{}'::jsonb, p_window int default 0, p_priority text default 'normal')
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._notify(p_recipient, p_type, p_group, p_actor, p_target_type, p_target_id,
                         p_payload, p_window, p_priority);
exception when others then
  raise warning 'notify failed: %', sqlerrm;   -- noti พังต้องไม่ทำให้ไลก์/ชำระเงินล้ม
end $$;

-- ทางเข้าสำหรับโค้ด TS ฝั่ง server (service_role เท่านั้น)
create or replace function public.notify_svc(
  p_recipient uuid, p_type text, p_group text, p_actor uuid default null,
  p_target_type text default null, p_target_id uuid default null,
  p_payload jsonb default '{}'::jsonb, p_window int default 0, p_priority text default 'normal')
returns void language sql security definer set search_path = public as $$
  select public._notify_safe(p_recipient, p_type, p_group, p_actor, p_target_type, p_target_id,
                             p_payload, p_window, p_priority);
$$;

-- ───────────── trigger: จุดที่เกิดเหตุการณ์ ─────────────
-- window (วินาที): like 10 นาที · follow 15 นาที · อื่นๆ ทันที
create or replace function public.trg_notify_like() returns trigger
language plpgsql security definer set search_path = public as $$
declare a record;
begin
  select author_id, slug, title into a from articles
   where id = new.article_id and status = 'published' and deleted_at is null;
  if found then
    perform _notify_safe(a.author_id, 'like', 'like:' || new.article_id, new.user_id, 'article', new.article_id,
      jsonb_build_object('slug', a.slug, 'title', left(a.title, 80)), 600, 'low');
  end if;
  return null;
end $$;
drop trigger if exists likes_notify on public.likes;
create trigger likes_notify after insert on public.likes for each row execute function public.trg_notify_like();

create or replace function public.trg_notify_follow() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform _notify_safe(new.following_id, 'follow', 'follow', new.follower_id, 'user', new.follower_id, '{}', 900, 'low');
  return null;
end $$;
drop trigger if exists follows_notify on public.follows;
create trigger follows_notify after insert on public.follows for each row execute function public.trg_notify_follow();

create or replace function public.trg_notify_music() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.status = 'pending' and new.status in ('approved','rejected') then
    perform _notify_safe(new.suggested_by, 'music_' || new.status::text, 'music:' || new.id, null,
      'music_suggestion', new.id, jsonb_build_object('title', left(coalesce(new.title, ''), 80)), 0, 'normal');
  end if;
  return null;
end $$;
drop trigger if exists music_suggestions_notify on public.music_suggestions;
create trigger music_suggestions_notify after update of status on public.music_suggestions
  for each row execute function public.trg_notify_music();

-- ผู้รายงานรู้แค่ว่า "ตรวจแล้ว" ไม่บอกผลละเอียด และผู้ถูกรายงานไม่ได้รับแจ้งว่าใครรายงาน
create or replace function public.trg_notify_report() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.status in ('open','reviewing') and new.status in ('resolved','dismissed') then
    perform _notify_safe(new.reporter_id, 'report_resolved', 'report:' || new.id, null,
      'report', new.id, '{}', 0, 'normal');
  end if;
  return null;
end $$;
drop trigger if exists reports_notify on public.reports;
create trigger reports_notify after update of status on public.reports
  for each row execute function public.trg_notify_report();

create or replace function public.trg_notify_article_hidden() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('hidden','removed') and old.status is distinct from new.status then
    perform _notify_safe(new.author_id, 'article_hidden', 'hidden:' || new.id, null,
      'article', new.id, jsonb_build_object('title', left(new.title, 80)), 0, 'high');
  end if;
  return null;
end $$;
drop trigger if exists articles_hidden_notify on public.articles;
create trigger articles_hidden_notify after update of status on public.articles
  for each row execute function public.trg_notify_article_hidden();

-- ticket ของคนที่ล็อกอิน: แจ้งเมื่อทีมงานรับเรื่อง/แก้ไขแล้ว (ไม่แจ้ง spam / read / note ภายใน)
create or replace function public.trg_notify_support() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.user_id is not null and old.status is distinct from new.status
     and new.status in ('acknowledged','in_progress','resolved','wontfix') then
    perform _notify_safe(new.user_id, 'support_update', 'support:' || new.id, null, 'support_ticket', new.id,
      jsonb_build_object('ref', new.ref, 'status', new.status), 0, 'normal');
  end if;
  return null;
end $$;
drop trigger if exists support_tickets_notify on public.support_tickets;
create trigger support_tickets_notify after update of status on public.support_tickets
  for each row execute function public.trg_notify_support();

create or replace function public.trg_notify_subscription() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('active','trialing')
     and (tg_op = 'INSERT' or old.status not in ('active','trialing')) then
    perform _notify_safe(new.user_id, 'sub_activated', 'sub_on:' || new.id || ':' || to_char(now(), 'YYYYMMDDHH24'),
      null, 'subscription', new.id, '{}', 0, 'high');
  elsif new.status = 'past_due' and (tg_op = 'INSERT' or old.status is distinct from 'past_due') then
    perform _notify_safe(new.user_id, 'sub_past_due', 'sub_due:' || new.id, null,
      'subscription', new.id, '{}', 0, 'high');
  end if;
  return null;
end $$;
drop trigger if exists subscriptions_notify on public.subscriptions;
create trigger subscriptions_notify after insert or update of status on public.subscriptions
  for each row execute function public.trg_notify_subscription();

-- ───────────── RPC ฝั่งผู้ใช้ ─────────────
create or replace function public.notif_list(
  p_limit int default 20, p_before timestamptz default null, p_unread boolean default false)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_lim int := least(greatest(coalesce(p_limit, 20), 1), 50); v_items jsonb; v_more boolean;
begin
  if v_uid is null then return jsonb_build_object('items', '[]'::jsonb, 'unread', 0, 'has_more', false); end if;

  with page as (
    select n.*, row_number() over (order by n.updated_at desc) as rn from notifications n
     where n.recipient_id = v_uid
       and (p_before is null or n.updated_at < p_before)
       and (not coalesce(p_unread, false) or n.read_at is null)
     order by n.updated_at desc limit v_lim + 1)
  select coalesce(bool_or(x.rn > v_lim), false),
         coalesce(jsonb_agg(jsonb_build_object(
           'id', x.id, 'type', x.type, 'count', x.event_count, 'payload', x.payload,
           'target_type', x.target_type, 'target_id', x.target_id,
           'read', x.read_at is not null, 'at', x.updated_at,
           'actors', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'pen_name', u.pen_name::text,
                                                                   'username', u.username::text) order by a.o)
                                 from unnest(x.actors) with ordinality a(id, o)
                                 join users u on u.id = a.id), '[]'::jsonb)
         ) order by x.updated_at desc) filter (where x.rn <= v_lim), '[]'::jsonb)
    into v_more, v_items
    from page x;

  return jsonb_build_object('items', v_items, 'has_more', v_more,
    'unread', (select count(*) from notifications where recipient_id = v_uid and read_at is null));
end $$;

create or replace function public.notif_unread_count() returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from notifications where recipient_id = auth.uid() and read_at is null;
$$;

create or replace function public.notif_mark_read(p_ids uuid[]) returns int
language plpgsql security definer set search_path = public as $$
declare v int;
begin
  update notifications set read_at = now(), push_due_at = null
   where recipient_id = auth.uid() and id = any(coalesce(p_ids, '{}')) and read_at is null;
  get diagnostics v = row_count;
  return v;
end $$;

create or replace function public.notif_mark_all_read() returns int
language plpgsql security definer set search_path = public as $$
declare v int;
begin
  update notifications set read_at = now(), push_due_at = null
   where recipient_id = auth.uid() and read_at is null;
  get diagnostics v = row_count;
  return v;
end $$;

create or replace function public.notif_prefs_get() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('type', type, 'in_app', in_app, 'push', push)), '[]'::jsonb)
    from notification_prefs where user_id = auth.uid();
$$;

create or replace function public.notif_pref_set(p_type text, p_in_app boolean, p_push boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_type !~ '^[a-z_]{2,40}$' then raise exception 'bad_type'; end if;
  insert into notification_prefs (user_id, type, in_app, push)
  values (auth.uid(), p_type, coalesce(p_in_app, true), coalesce(p_push, true))
  on conflict (user_id, type) do update set in_app = excluded.in_app, push = excluded.push;
end $$;

create or replace function public.push_subscribe(p_endpoint text, p_p256dh text, p_auth text, p_ua text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_endpoint !~ '^https://' or char_length(p_endpoint) > 1000 then raise exception 'bad_endpoint'; end if;
  if _rl_over('pushsub:' || v_uid, 5, 20) then raise exception 'rate_limited'; end if;
  insert into push_subscriptions (user_id, endpoint, p256dh, auth, ua)
  values (v_uid, p_endpoint, p_p256dh, p_auth, left(p_ua, 200))
  on conflict (endpoint) do update set user_id = v_uid, p256dh = excluded.p256dh, auth = excluded.auth, ua = excluded.ua;
  -- เก็บไม่เกิน 10 อุปกรณ์ต่อคน (ตัดอันเก่าสุด)
  delete from push_subscriptions where id in (
    select id from push_subscriptions where user_id = v_uid order by created_at desc offset 10);
end $$;

create or replace function public.push_unsubscribe(p_endpoint text) returns void
language sql security definer set search_path = public as $$
  delete from push_subscriptions where user_id = auth.uid() and endpoint = p_endpoint;
$$;

-- ───────────── Staff queue (ไม่มีแถวต่อคน นับสดจากตารางต้นทาง) ─────────────
create or replace function public._staff_counts() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'music_pending',      (select count(*) from music_suggestions where status = 'pending'),
    'reports_open',       (select count(*) from reports where status = 'open'),
    'support_new',        (select count(*) from support_tickets where status = 'new' and deleted_at is null),
    'articles_review',    (select count(*) from articles where needs_review and deleted_at is null),
    'payments_attention', (select count(*) from subscriptions where status = 'past_due'),
    'music_unavailable',  (select count(*) from music_tracks where status = 'approved' and availability = 'unavailable'));
$$;

-- mod เห็นคิวเนื้อหา · admin เห็นเพิ่มเรื่องเงินและเพลงเล่นไม่ได้ (ตัดทิ้งใน DB ไม่ใช่แค่ซ่อนใน UI)
create or replace function public.staff_queue_counts() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if auth.uid() is null or not public.is_moderator() then raise exception 'forbidden' using errcode = '42501'; end if;
  v := public._staff_counts();
  if not public.is_admin() then v := v - 'payments_attention' - 'music_unavailable'; end if;
  return v;
end $$;

-- cron เรียก: คืนรายการคิวที่ "ยอดเพิ่ม" และพ้น cooldown (mod 5 นาที / admin 15 นาที)
create or replace function public.staff_push_collect() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c jsonb := public._staff_counts(); k text; v int; st staff_push_state; out jsonb := '[]'::jsonb;
  adm boolean; cool interval;
begin
  foreach k in array array['music_pending','reports_open','support_new','articles_review','payments_attention','music_unavailable'] loop
    v := coalesce((c ->> k)::int, 0);
    adm := k in ('payments_attention','music_unavailable');
    cool := case when adm then interval '15 minutes' else interval '5 minutes' end;
    insert into staff_push_state (kind) values (k) on conflict do nothing;
    select * into st from staff_push_state where kind = k for update;
    if v > st.last_count and (st.last_pushed_at is null or now() - st.last_pushed_at >= cool) then
      out := out || jsonb_build_object('kind', k, 'count', v, 'new', v - st.last_count,
                                       'audience', case when adm then 'admin' else 'moderator' end);
      update staff_push_state set last_count = v, last_pushed_at = now() where kind = k;
    elsif v < st.last_count then
      update staff_push_state set last_count = v where kind = k;   -- คิวลด: รีเซ็ตฐาน ยอดเพิ่มรอบหน้าจะแจ้ง
    end if;
  end loop;
  return out;
end $$;

-- cron เรียก: จองแถวที่ถึงเวลา push (at-most-once)
create or replace function public.notif_push_claim(p_limit int default 200) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  with c as (
    select id from notifications
     where push_due_at <= now() and read_at is null
     order by push_due_at limit least(p_limit, 500) for update skip locked),
  u as (
    update notifications n set pushed_at = now(), push_due_at = null, pushed_count = n.event_count
      from c where n.id = c.id
    returning n.*)
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', u.id, 'recipient_id', u.recipient_id, 'type', u.type, 'count', u.event_count,
           'payload', u.payload, 'target_id', u.target_id,
           'actor_name', (select pen_name::text from users where id = u.actors[1]))), '[]'::jsonb)
    into v from u;
  return v;
end $$;

create or replace function public.notif_purge() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from notifications      where read_at < now() - interval '30 days';
  delete from notifications      where read_at is null and updated_at < now() - interval '90 days';
  delete from notification_seen  where at < now() - interval '60 days';
end $$;

-- ───────────── สิทธิ์ ─────────────
revoke all on function public._notify(uuid,text,text,uuid,text,uuid,jsonb,int,text)      from public, anon, authenticated;
revoke all on function public._notify_safe(uuid,text,text,uuid,text,uuid,jsonb,int,text) from public, anon, authenticated;
revoke all on function public._staff_counts()      from public, anon, authenticated;
revoke all on function public.trg_notify_like(), public.trg_notify_follow(), public.trg_notify_music(),
  public.trg_notify_report(), public.trg_notify_article_hidden(), public.trg_notify_support(),
  public.trg_notify_subscription() from public, anon, authenticated;
revoke all on function public.notify_svc(uuid,text,text,uuid,text,uuid,jsonb,int,text) from public, anon, authenticated;
revoke all on function public.staff_push_collect(), public.notif_push_claim(int), public.notif_purge() from public, anon, authenticated;
grant execute on function public.notify_svc(uuid,text,text,uuid,text,uuid,jsonb,int,text) to service_role;
grant execute on function public.staff_push_collect(), public.notif_push_claim(int), public.notif_purge() to service_role;

revoke all on function public.notif_list(int,timestamptz,boolean), public.notif_unread_count(),
  public.notif_mark_read(uuid[]), public.notif_mark_all_read(), public.notif_prefs_get(),
  public.notif_pref_set(text,boolean,boolean), public.push_subscribe(text,text,text,text),
  public.push_unsubscribe(text), public.staff_queue_counts() from public, anon;
grant execute on function public.notif_list(int,timestamptz,boolean), public.notif_unread_count(),
  public.notif_mark_read(uuid[]), public.notif_mark_all_read(), public.notif_prefs_get(),
  public.notif_pref_set(text,boolean,boolean), public.push_subscribe(text,text,text,text),
  public.push_unsubscribe(text), public.staff_queue_counts() to authenticated;

-- ───────────── Plus: สรุปยอดเป็น noti (ตัวส่งสรุปทำภายหลัง เตรียม key ไว้) ─────────────
insert into public.features (key, category, value_type, description)
values ('notify.digest_stats', 'notify', 'boolean', 'แจ้งสรุปยอดวิว/อ่านจบของผู้เขียน')
on conflict (key) do nothing;
insert into public.plan_features (plan_id, feature_id, enabled)
select p.id, f.id, p.key <> 'free' from public.plans p cross join public.features f
 where f.key = 'notify.digest_stats'
on conflict do nothing;

-- ───────────── ล้างข้อมูลเก่า (pg_cron ถ้ามี) ─────────────
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('notif-purge', '20 20 * * *', 'select public.notif_purge()');
  end if;
exception when others then null; end $$;

commit;

-- ---------------- ROLLBACK ----------------
-- drop trigger if exists likes_notify on public.likes; drop trigger if exists follows_notify on public.follows;
-- drop trigger if exists music_suggestions_notify on public.music_suggestions; drop trigger if exists reports_notify on public.reports;
-- drop trigger if exists articles_hidden_notify on public.articles; drop trigger if exists support_tickets_notify on public.support_tickets;
-- drop trigger if exists subscriptions_notify on public.subscriptions;
-- drop table public.notifications, public.notification_seen, public.notification_prefs, public.push_subscriptions, public.staff_push_state;
-- (แล้ว drop function ตามรายการด้านบน)
