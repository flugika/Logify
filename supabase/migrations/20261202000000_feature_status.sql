-- feature_status: ตารางเดียวคุมทุกสวิตช์ (Plus + ฟีเจอร์ของเว็บ)
--   live = ปกติ (ไม่มีแถว = live) | coming_soon = ยังไม่เปิด | off = ปิดชั่วคราว (until = เปิดเองเมื่อถึงเวลา)
--   coming_soon/off ใช้ไม่ได้แม้จ่ายเงินแล้ว ต่างกันแค่ข้อความ
--   อ่านตารางไม่ได้ = ถือว่า live (fail open) ส่วนสิทธิ์ Plus ยัง fail closed ตามแผน/การสมัครเหมือนเดิม
begin;

create table if not exists public.feature_status (
  feature_key text primary key check (feature_key ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$'),
  status      text not null default 'live' check (status in ('live','coming_soon','off')),
  reason      text check (char_length(reason) <= 200),
  until       timestamptz,
  updated_at  timestamptz not null default now(),
  updated_by  uuid references public.users(id) on delete set null
);
alter table public.feature_status enable row level security;
revoke all on public.feature_status from public, anon, authenticated;
grant all on public.feature_status to service_role;

-- สถานะจริงของ key (หมดเวลา off = live) ล้มเหลว = live
create or replace function public.feature_state(p_key text) returns text
language plpgsql stable security definer set search_path = public, extensions as $$
declare v text;
begin
  select case when s.status = 'off' and s.until is not null and s.until <= now() then 'live' else s.status end
    into v from public.feature_status s where s.feature_key = p_key;
  return coalesce(v, 'live');
exception when others then
  return 'live';
end $$;

-- map ของ key ที่ไม่ใช่ live (ไม่เปิดเผย reason) ให้หน้า public / guest อ่านได้
create or replace function public.feature_status_public() returns jsonb
language sql stable security definer set search_path = public, extensions as $$
  select coalesce(jsonb_object_agg(s.feature_key, public.feature_state(s.feature_key)), '{}'::jsonb)
    from public.feature_status s
   where public.feature_state(s.feature_key) <> 'live';
$$;

-- ───────────── resolver: key ที่ไม่ live = ไม่มีสิทธิ์ (ครอบ RLS / trigger / has_feature / my_entitlements) ─────────────
create or replace function public._entitlement(p_user uuid, p_key text)
returns table(enabled boolean, value jsonb)
language sql stable security definer set search_path = public, extensions as $$
  select coalesce(o.enabled, pf.enabled, false),
         case when o.feature_id is not null then o.value else pf.value end
    from public.features f
    left join public.user_entitlement_overrides o
           on o.feature_id = f.id and o.user_id = p_user
          and (o.expires_at is null or o.expires_at > now())
    left join public.plan_features pf
           on pf.feature_id = f.id and pf.plan_id = public._plan_of(p_user)
   where f.key = p_key and f.is_active
     and public.feature_state(p_key) = 'live'
$$;

-- ───────────── guard ฟีเจอร์ของเว็บ (ที่ตาราง จึงครอบทั้ง RPC และการยิงตรง) ─────────────
create or replace function public.trg_feature_guard() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare k text := tg_argv[0];
begin
  if public.feature_state(k) <> 'live' and not coalesce(public.is_admin(), false) then
    raise exception 'feature_disabled:%', k using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.trg_feature_guard() from public, anon, authenticated;

drop trigger if exists feature_guard_signup on auth.users;
create trigger feature_guard_signup before insert on auth.users
  for each row execute function public.trg_feature_guard('auth.signup');

drop trigger if exists feature_guard_article_write on public.articles;
create trigger feature_guard_article_write before insert on public.articles
  for each row execute function public.trg_feature_guard('article.write');
drop trigger if exists feature_guard_article_edit on public.articles;
create trigger feature_guard_article_edit before update of content on public.articles
  for each row when (old.content is distinct from new.content)
  execute function public.trg_feature_guard('article.write');

drop trigger if exists feature_guard_publish_ins on public.articles;
create trigger feature_guard_publish_ins before insert on public.articles
  for each row when (new.status = 'published') execute function public.trg_feature_guard('article.publish');
drop trigger if exists feature_guard_publish_upd on public.articles;
create trigger feature_guard_publish_upd before update of status on public.articles
  for each row when (new.status = 'published' and old.status is distinct from 'published')
  execute function public.trg_feature_guard('article.publish');

drop trigger if exists feature_guard_like on public.likes;
create trigger feature_guard_like before insert on public.likes
  for each row execute function public.trg_feature_guard('engage.like');
drop trigger if exists feature_guard_save on public.saves;
create trigger feature_guard_save before insert on public.saves
  for each row execute function public.trg_feature_guard('engage.save');
drop trigger if exists feature_guard_follow on public.follows;
create trigger feature_guard_follow before insert on public.follows
  for each row execute function public.trg_feature_guard('engage.follow');

drop trigger if exists feature_guard_report on public.reports;
create trigger feature_guard_report before insert on public.reports
  for each row execute function public.trg_feature_guard('report.submit');
drop trigger if exists feature_guard_music on public.music_suggestions;
create trigger feature_guard_music before insert on public.music_suggestions
  for each row execute function public.trg_feature_guard('music.suggest');
drop trigger if exists feature_guard_share_link on public.share_links;
create trigger feature_guard_share_link before insert on public.share_links
  for each row execute function public.trg_feature_guard('share.link');

-- ───────────── admin ─────────────
create or replace function public.admin_feature_status_list() returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if auth.uid() is null or not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
            'key', feature_key, 'status', status, 'reason', reason, 'until', until)), '[]'::jsonb)
            from public.feature_status);
end $$;

create or replace function public.admin_set_feature_status(
  p_key text, p_status text, p_reason text default null, p_until timestamptz default null)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare v_uid uuid := auth.uid(); v_reason text := left(nullif(btrim(coalesce(p_reason, '')), ''), 200);
begin
  if v_uid is null or not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_key !~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$' then raise exception 'bad_key'; end if;
  if p_status not in ('live','coming_soon','off') then raise exception 'bad_status'; end if;

  if p_status = 'live' then
    delete from public.feature_status where feature_key = p_key;
  else
    insert into public.feature_status (feature_key, status, reason, until, updated_by)
    values (p_key, p_status, v_reason, case when p_status = 'off' then p_until end, v_uid)
    on conflict (feature_key) do update
      set status = excluded.status, reason = excluded.reason, until = excluded.until,
          updated_at = now(), updated_by = v_uid;
  end if;

  insert into public.moderation_log (actor_id, action, target_type, note)
  values (v_uid, 'feature_status', 'feature', left(p_key || ' -> ' || p_status || coalesce(' (' || v_reason || ')', ''), 500));
end $$;

revoke all on function public.feature_state(text), public.feature_status_public() from public;
grant execute on function public.feature_state(text), public.feature_status_public() to anon, authenticated, service_role;
revoke all on function public.admin_feature_status_list(), public.admin_set_feature_status(text,text,text,timestamptz) from public, anon;
grant execute on function public.admin_feature_status_list(), public.admin_set_feature_status(text,text,text,timestamptz) to authenticated;

-- ฟีเจอร์ Plus ที่ยังไม่ได้ทำ = coming_soon (ตรวจกับ README/roadmap ก่อนรัน)
insert into public.feature_status (feature_key, status, reason) values
  ('article.schedule','coming_soon','not shipped'), ('article.series','coming_soon','no UI yet'),
  ('collection.max_count','coming_soon','not shipped'), ('workspace.max_count','coming_soon','not shipped'),
  ('profile.customize','coming_soon','in progress'), ('typography.premium','coming_soon','not shipped'),
  ('analytics.access','coming_soon','dashboard not shipped'), ('notify.digest_stats','coming_soon','skeleton only')
on conflict (feature_key) do nothing;

commit;

-- ROLLBACK: drop trigger feature_guard_* (ทุกตัวข้างบน), drop function trg_feature_guard/feature_state/feature_status_public/admin_*,
--           drop table feature_status, แล้วรัน _entitlement เวอร์ชันใน 20261106000000 ซ้ำ
