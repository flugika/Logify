-- =====================================================================
-- SUPPORT: ตั๋วติดต่อทีมงาน (บั๊ก / ความเห็น / สอบถาม / การชำระเงิน)
-- ต้องรัน 20261123000000_report_hardening.sql ก่อน (ใช้ _rl_over_day)
-- กติกา SEC P1: ตารางปิดทุกสิทธิ์ของ anon/authenticated + RLS เปิดไม่มี policy
--   ผู้ส่ง (รวม guest) ส่งผ่าน server action -> support_submit_svc (service_role เท่านั้น)
--   ทีมงานอ่าน/จัดการผ่าน admin_support_* (security definer, เช็ก is_moderator / is_admin ข้างใน)
-- สมมติฐาน: is_moderator() คืน true สำหรับ admin ด้วย, มี touch_updated_at() อยู่แล้ว
-- =====================================================================
begin;

-- ───────────── ตาราง ─────────────
create table if not exists public.support_tickets (
  id           uuid primary key default gen_random_uuid(),
  ref          text not null unique,
  kind         text not null check (kind in ('bug','feedback','question','billing')),
  subject      text not null check (char_length(subject) between 3 and 120),
  body         text not null check (char_length(body) between 10 and 4000),
  body_hash    text not null,
  user_id      uuid references public.users(id) on delete set null,
  email        text check (email is null or (char_length(email) <= 254
                 and email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')),
  locale       text not null default 'th' check (locale in ('th','en')),
  context      jsonb not null default '{}'::jsonb
                 check (jsonb_typeof(context) = 'object' and pg_column_size(context) <= 2048),
  status       text not null default 'new'
                 check (status in ('new','read','acknowledged','in_progress','resolved','wontfix','spam')),
  priority     text not null default 'normal' check (priority in ('low','normal','high')),
  assignee_id  uuid references public.users(id) on delete set null,
  read_at      timestamptz,
  read_by      uuid references public.users(id) on delete set null,
  handled_at   timestamptz,
  handled_by   uuid references public.users(id) on delete set null,
  deleted_at   timestamptz,
  deleted_by   uuid references public.users(id) on delete set null,
  ip_hash      text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists support_tickets_queue_idx on public.support_tickets (created_at desc) where deleted_at is null;
create index if not exists support_tickets_status_idx on public.support_tickets (status) where deleted_at is null;
create index if not exists support_tickets_assignee_idx on public.support_tickets (assignee_id) where assignee_id is not null;
create index if not exists support_tickets_dup_idx on public.support_tickets (body_hash, created_at desc);

drop trigger if exists support_tickets_touch on public.support_tickets;
create trigger support_tickets_touch before update on public.support_tickets
  for each row execute function public.touch_updated_at();

create table if not exists public.support_events (
  id          bigint generated always as identity primary key,
  ticket_id   uuid not null references public.support_tickets(id),
  actor_id    uuid references public.users(id) on delete set null,
  action      text not null check (action in ('created','read','view','status','priority','assign','note','delete','restore')),
  from_status text,
  to_status   text,
  note        text check (char_length(note) <= 1000),
  meta        jsonb not null default '{}'::jsonb check (pg_column_size(meta) <= 512),
  at          timestamptz not null default now()
);
create index if not exists support_events_ticket_idx on public.support_events (ticket_id, at);

-- append-only: ห้ามแก้/ลบประวัติ
create or replace function public.support_events_immutable() returns trigger
language plpgsql as $$ begin raise exception 'support_events is append-only' using errcode = '42501'; end $$;
drop trigger if exists support_events_immutable_t on public.support_events;
create trigger support_events_immutable_t before update or delete on public.support_events
  for each row execute function public.support_events_immutable();
revoke execute on function public.support_events_immutable() from public, anon, authenticated;

alter table public.support_tickets enable row level security;
alter table public.support_events  enable row level security;
revoke all on public.support_tickets, public.support_events from public, anon, authenticated;
grant all on public.support_tickets, public.support_events to service_role;

-- ───────────── ตัวช่วยภายใน (ไม่เปิดให้ใครเรียกตรง) ─────────────
create or replace function public._support_ref() returns text
language plpgsql set search_path = public as $$
declare
  a constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  r text; i int; tries int := 0;
begin
  loop
    r := 'LG-' || to_char(now(), 'YYMM') || '-';
    for i in 1..4 loop r := r || substr(a, 1 + floor(random() * length(a))::int, 1); end loop;
    exit when not exists (select 1 from support_tickets where ref = r);
    tries := tries + 1;
    exit when tries > 20;   -- unique constraint เป็นด่านสุดท้าย
  end loop;
  return r;
end $$;

create or replace function public._support_event(
  p_ticket uuid, p_actor uuid, p_action text,
  p_from text default null, p_to text default null, p_note text default null)
returns void language sql security definer set search_path = public as $$
  insert into support_events (ticket_id, actor_id, action, from_status, to_status, note)
  values (p_ticket, p_actor, p_action, p_from, p_to, p_note);
$$;

create or replace function public._support_item(p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', t.id, 'ref', t.ref, 'kind', t.kind, 'subject', t.subject,
    'preview', left(regexp_replace(t.body, '\s+', ' ', 'g'), 140),
    'status', t.status, 'priority', t.priority,
    'assignee_id', t.assignee_id, 'assignee_name', a.pen_name::text,
    'has_user', t.user_id is not null,
    'created_at', t.created_at, 'updated_at', t.updated_at,
    'read_at', t.read_at, 'handled_at', t.handled_at, 'deleted_at', t.deleted_at)
  from support_tickets t left join users a on a.id = t.assignee_id
  where t.id = p_id;
$$;

create or replace function public._support_guard(p_admin boolean default false) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid := auth.uid();
begin
  if v is null or not public.is_moderator() or (p_admin and not public.is_admin()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return v;
end $$;

revoke all on function public._support_ref() from public, anon, authenticated;
revoke all on function public._support_event(uuid, uuid, text, text, text, text) from public, anon, authenticated;
revoke all on function public._support_item(uuid) from public, anon, authenticated;
revoke all on function public._support_guard(boolean) from public, anon, authenticated;

-- ───────────── ส่งเรื่อง (service_role เท่านั้น) ─────────────
create or replace function public.support_submit_svc(
  p_user uuid, p_kind text, p_subject text, p_body text, p_email text,
  p_locale text, p_context jsonb, p_ip_hash text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_subject text := btrim(coalesce(p_subject, ''));
  v_body    text := btrim(coalesce(p_body, ''));
  v_email   text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_locale  text := case when p_locale in ('th','en') then p_locale else 'th' end;
  v_ctx     jsonb := case when jsonb_typeof(p_context) = 'object' then p_context else '{}'::jsonb end;
  v_hash    text;
  v_ref     text;
  v_dup     text;
  v_id      uuid;
begin
  if coalesce(p_kind, '') not in ('bug','feedback','question','billing')
     or char_length(v_subject) not between 3 and 120
     or char_length(v_body) not between 10 and 4000 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  if v_email is not null and (char_length(v_email) > 254
     or v_email !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') then
    return jsonb_build_object('ok', false, 'code', 'email');
  end if;
  -- ต้องล็อกอินเท่านั้น (ลดสแปมบอท): server action ส่ง p_user มาเสมอ
  if p_user is null
     or not exists (select 1 from users where id = p_user and deleted_at is null) then
    return jsonb_build_object('ok', false, 'code', 'login');
  end if;
  if pg_column_size(v_ctx) > 2048 then v_ctx := '{}'::jsonb; end if;

  -- rate limit: ต่อ IP -> ต่อผู้ใช้ -> ต่ออีเมล -> เพดานรวมทั้งระบบ (ไล่จากแคบไปกว้าง เพื่อไม่ให้คนเดียวเผาโควตารวม)
  if p_ip_hash is not null
     and (_rl_over('support:ip:' || p_ip_hash, 2, 3) or _rl_over_day('support:ip:' || p_ip_hash, 10)) then
    return jsonb_build_object('ok', false, 'code', 'rate_limited');
  end if;
  if _rl_over('support:u:' || p_user, 3, 10) or _rl_over_day('support:u:' || p_user, 20) then
    return jsonb_build_object('ok', false, 'code', 'rate_limited');
  end if;
  if v_email is not null and _rl_over_day('support:e:' || md5(v_email), 5) then
    return jsonb_build_object('ok', false, 'code', 'rate_limited');
  end if;
  if _rl_over('support:all', 30, 200) then
    return jsonb_build_object('ok', false, 'code', 'rate_limited');
  end if;

  -- ซ้ำ: เนื้อหาเดิมจากคนเดิมใน 10 นาที = คืนเลขอ้างอิงเดิม ไม่สร้างใหม่
  v_hash := md5(p_kind || '|' || v_subject || '|' || v_body);
  select ref into v_dup from support_tickets
   where body_hash = v_hash and created_at > now() - interval '10 minutes'
     and user_id = p_user
   limit 1;
  if found then return jsonb_build_object('ok', true, 'ref', v_dup, 'duplicate', true); end if;

  v_ref := _support_ref();
  begin
    insert into support_tickets (ref, kind, subject, body, body_hash, user_id, email, locale, context, ip_hash)
    values (v_ref, p_kind, v_subject, v_body, v_hash, p_user, v_email, v_locale, v_ctx, p_ip_hash)
    returning id into v_id;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'code', 'error');
  end;

  perform _support_event(v_id, null, 'created', null, 'new');
  return jsonb_build_object('ok', true, 'ref', v_ref);
end $$;

-- ───────────── ฝั่งทีมงาน ─────────────
create or replace function public.admin_support_queue(p_deleted boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform _support_guard(p_deleted);   -- ถังขยะ = admin เท่านั้น
  return coalesce((
    select jsonb_agg(_support_item(x.id) order by x.created_at desc)
      from (select id, created_at from support_tickets
             where (deleted_at is not null) = p_deleted
             order by created_at desc limit 500) x
  ), '[]'::jsonb);
end $$;

-- เปิดดูรายละเอียด: ครั้งแรก new -> read, และบันทึกว่าใครเปิดดู (มีอีเมลผู้ส่ง จึงต้องมีร่องรอย)
create or replace function public.admin_support_get(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := _support_guard();
  t support_tickets;
begin
  select * into t from support_tickets where id = p_id;
  if not found then raise exception 'ticket_not_found'; end if;
  if t.deleted_at is not null and not public.is_admin() then raise exception 'ticket_not_found'; end if;

  if t.deleted_at is null and t.status = 'new' then
    update support_tickets set status = 'read', read_at = now(), read_by = v_uid where id = p_id;
    perform _support_event(p_id, v_uid, 'read', 'new', 'read');
  elsif not exists (select 1 from support_events
                     where ticket_id = p_id and actor_id = v_uid and action in ('read','view')) then
    perform _support_event(p_id, v_uid, 'view');
  end if;

  return jsonb_build_object(
    'item', _support_item(p_id),
    'body', t.body, 'email', t.email, 'locale', t.locale, 'context', t.context,
    'author', (select jsonb_build_object('username', u.username::text, 'pen_name', u.pen_name::text)
                 from users u where u.id = t.user_id),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', e.id, 'actor_name', ua.pen_name::text, 'action', e.action,
               'from_status', e.from_status, 'to_status', e.to_status, 'note', e.note, 'at', e.at)
             order by e.at, e.id)
        from support_events e left join users ua on ua.id = e.actor_id
       where e.ticket_id = p_id), '[]'::jsonb));
end $$;

create or replace function public.admin_support_set_status(p_id uuid, p_status text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := _support_guard();
  t support_tickets;
  v_closed boolean := p_status in ('resolved','wontfix','spam');
begin
  if p_status not in ('new','read','acknowledged','in_progress','resolved','wontfix','spam') then
    raise exception 'bad_status';
  end if;
  select * into t from support_tickets where id = p_id and deleted_at is null for update;
  if not found then raise exception 'ticket_not_found'; end if;
  if t.status = p_status then return _support_item(p_id); end if;

  update support_tickets set
    status      = p_status,
    assignee_id = case when p_status in ('acknowledged','in_progress') and assignee_id is null then v_uid else assignee_id end,
    handled_at  = case when v_closed then now() else null end,
    handled_by  = case when v_closed then v_uid else null end,
    read_at     = coalesce(read_at, now()),
    read_by     = coalesce(read_by, v_uid)
  where id = p_id;

  perform _support_event(p_id, v_uid, 'status', t.status, p_status, left(nullif(btrim(coalesce(p_note, '')), ''), 500));
  return _support_item(p_id);
end $$;

create or replace function public.admin_support_set_priority(p_id uuid, p_priority text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := _support_guard(); t support_tickets;
begin
  if p_priority not in ('low','normal','high') then raise exception 'bad_status'; end if;
  select * into t from support_tickets where id = p_id and deleted_at is null for update;
  if not found then raise exception 'ticket_not_found'; end if;
  if t.priority = p_priority then return _support_item(p_id); end if;
  update support_tickets set priority = p_priority where id = p_id;
  perform _support_event(p_id, v_uid, 'priority', t.priority, p_priority);
  return _support_item(p_id);
end $$;

-- moderator: รับเรื่อง/ปล่อยเรื่องของตัวเองเท่านั้น · admin: มอบหมายให้ใครก็ได้ที่เป็นทีมงาน
create or replace function public.admin_support_assign(p_id uuid, p_assignee uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := _support_guard(); t support_tickets; v_name text;
begin
  select * into t from support_tickets where id = p_id and deleted_at is null for update;
  if not found then raise exception 'ticket_not_found'; end if;

  if not public.is_admin() then
    if p_assignee is not null and p_assignee <> v_uid then raise exception 'forbidden' using errcode = '42501'; end if;
    if p_assignee is null and t.assignee_id is distinct from v_uid then raise exception 'forbidden' using errcode = '42501'; end if;
  end if;

  if p_assignee is not null then
    select pen_name::text into v_name from users
     where id = p_assignee and deleted_at is null and role in ('moderator','admin');
    if not found then raise exception 'bad_assignee'; end if;
  end if;

  if t.assignee_id is not distinct from p_assignee then return _support_item(p_id); end if;
  update support_tickets set assignee_id = p_assignee where id = p_id;
  perform _support_event(p_id, v_uid, 'assign', null, null, v_name);   -- note = ชื่อผู้รับผิดชอบใหม่ (null = ปล่อยเรื่อง)
  return _support_item(p_id);
end $$;

create or replace function public.admin_support_add_note(p_id uuid, p_note text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := _support_guard(); v_note text := left(btrim(coalesce(p_note, '')), 1000);
begin
  if char_length(v_note) < 1 then raise exception 'note_required'; end if;
  if not exists (select 1 from support_tickets where id = p_id and deleted_at is null) then
    raise exception 'ticket_not_found';
  end if;
  perform _support_event(p_id, v_uid, 'note', null, null, v_note);
  return _support_item(p_id);
end $$;

create or replace function public.admin_support_delete(p_id uuid, p_note text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := _support_guard(true); v_note text := left(btrim(coalesce(p_note, '')), 500);
begin
  if char_length(v_note) < 3 then raise exception 'note_required'; end if;
  update support_tickets set deleted_at = now(), deleted_by = v_uid where id = p_id and deleted_at is null;
  if not found then raise exception 'ticket_not_found'; end if;
  perform _support_event(p_id, v_uid, 'delete', null, null, v_note);
  insert into moderation_log (actor_id, action, target_type, target_id, note)
  values (v_uid, 'support_delete', 'support_ticket', p_id, v_note);
  return _support_item(p_id);
end $$;

create or replace function public.admin_support_restore(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := _support_guard(true);
begin
  update support_tickets set deleted_at = null, deleted_by = null where id = p_id and deleted_at is not null;
  if not found then raise exception 'ticket_not_found'; end if;
  perform _support_event(p_id, v_uid, 'restore');
  insert into moderation_log (actor_id, action, target_type, target_id)
  values (v_uid, 'support_restore', 'support_ticket', p_id);
  return _support_item(p_id);
end $$;

create or replace function public.admin_support_staff() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform _support_guard();
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'pen_name', pen_name::text, 'role', role::text)
                                    order by pen_name::text)
                     from users where deleted_at is null and role in ('moderator','admin')), '[]'::jsonb);
end $$;

-- เผื่อทำ badge ใน TopBar ภายหลัง
create or replace function public.admin_support_counts() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform _support_guard();
  return jsonb_build_object('new', (select count(*) from support_tickets where deleted_at is null and status = 'new'));
end $$;

-- ───────────── สิทธิ์ ─────────────
revoke all on function public.support_submit_svc(uuid,text,text,text,text,text,jsonb,text) from public, anon, authenticated;
grant execute on function public.support_submit_svc(uuid,text,text,text,text,text,jsonb,text) to service_role;

revoke all on function public.admin_support_queue(boolean)                from public, anon;
revoke all on function public.admin_support_get(uuid)                     from public, anon;
revoke all on function public.admin_support_set_status(uuid,text,text)    from public, anon;
revoke all on function public.admin_support_set_priority(uuid,text)       from public, anon;
revoke all on function public.admin_support_assign(uuid,uuid)             from public, anon;
revoke all on function public.admin_support_add_note(uuid,text)           from public, anon;
revoke all on function public.admin_support_delete(uuid,text)             from public, anon;
revoke all on function public.admin_support_restore(uuid)                 from public, anon;
revoke all on function public.admin_support_staff()                       from public, anon;
revoke all on function public.admin_support_counts()                      from public, anon;
grant execute on function public.admin_support_queue(boolean)             to authenticated;
grant execute on function public.admin_support_get(uuid)                  to authenticated;
grant execute on function public.admin_support_set_status(uuid,text,text) to authenticated;
grant execute on function public.admin_support_set_priority(uuid,text)    to authenticated;
grant execute on function public.admin_support_assign(uuid,uuid)          to authenticated;
grant execute on function public.admin_support_add_note(uuid,text)        to authenticated;
grant execute on function public.admin_support_delete(uuid,text)          to authenticated;
grant execute on function public.admin_support_restore(uuid)              to authenticated;
grant execute on function public.admin_support_staff()                    to authenticated;
grant execute on function public.admin_support_counts()                   to authenticated;

commit;

-- ---------------- ROLLBACK ----------------
-- drop function if exists public.support_submit_svc(uuid,text,text,text,text,text,jsonb,text);
-- drop function if exists public.admin_support_queue(boolean), public.admin_support_get(uuid),
--   public.admin_support_set_status(uuid,text,text), public.admin_support_set_priority(uuid,text),
--   public.admin_support_assign(uuid,uuid), public.admin_support_add_note(uuid,text),
--   public.admin_support_delete(uuid,text), public.admin_support_restore(uuid),
--   public.admin_support_staff(), public.admin_support_counts();
-- drop table public.support_events; drop table public.support_tickets;   -- ข้อมูลหาย: สำรองก่อน
