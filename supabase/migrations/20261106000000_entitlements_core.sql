-- 20261106000000_entitlements_core.sql
-- Phase 2: Plans / Features / Entitlements
--
-- หลักการ
--   * Role (users.role) = อำนาจจัดการระบบ | Plan = แพ็กเกจที่ผู้ใช้มี  -> ไม่ปนกัน
--   * โค้ด / RLS ถามที่ "feature key" เสมอ ห้ามเขียนเงื่อนไขตามชื่อ plan
--   * Free เป็นแถวจริงใน plans แต่ผู้ใช้ไม่ต้องมีแถวใน subscriptions
--     (ไม่มี subscription ที่ใช้งานได้ = resolver ใช้ plan 'free')
--   * limit = jsonb ตัวเลข: 0 = ไม่ได้สิทธิ์, -1 = ไม่จำกัด
--   * ฟังก์ชันที่ client เรียกได้ อ่าน auth.uid() เอง ไม่รับ user id จาก caller
--   * ตารางเขียนได้เฉพาะ service_role (webhook / admin)
--     default privileges ของโปรเจกต์ให้ ALL กับ anon/authenticated ทุกตารางใหม่ จึง revoke ชัดเจน

-- ============================================================
-- 1. tables
-- ============================================================
create table public.plans (
  id               smallint generated always as identity primary key,
  key              text not null unique check (key ~ '^[a-z][a-z0-9_]*$'),
  name_th          text not null,
  name_en          text not null,
  description      text,
  price_thb        numeric(10,2) not null default 0 check (price_thb >= 0),
  billing_interval text check (billing_interval in ('month', 'year', 'lifetime')),
  is_active        boolean not null default true,  -- เปิดให้สมัครใหม่หรือไม่ (คนที่สมัครไว้แล้วไม่กระทบ)
  sort_order       smallint not null default 0,
  created_at       timestamptz not null default now()
);

create table public.features (
  id          smallint generated always as identity primary key,
  key         text not null unique check (key ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$'),
  category    text not null,
  value_type  text not null check (value_type in ('boolean', 'limit', 'config')),
  description text,
  is_active   boolean not null default true
);

create table public.plan_features (
  plan_id    smallint not null references public.plans(id) on delete cascade,
  feature_id smallint not null references public.features(id) on delete cascade,
  enabled    boolean not null default true,
  value      jsonb,  -- limit: ตัวเลข (0 / -1 = ไม่จำกัด) | config: json อิสระ | boolean: ไม่ใช้
  updated_at timestamptz not null default now(),
  primary key (plan_id, feature_id)
);

create table public.subscriptions (
  id                       uuid primary key default gen_random_uuid(),
  user_id                  uuid not null references public.users(id) on delete cascade,
  plan_id                  smallint not null references public.plans(id),
  status                   text not null default 'active'
                             check (status in ('active', 'trialing', 'past_due', 'canceled', 'expired')),
  started_at               timestamptz not null default now(),
  current_period_start     timestamptz,
  current_period_end       timestamptz,
  cancel_at_period_end     boolean not null default false,
  grace_until              timestamptz,  -- past_due: ใช้สิทธิ์ต่อได้ถึงเวลานี้
  provider                 text,
  provider_subscription_id text,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  check (current_period_start is null or current_period_end is null
         or current_period_end > current_period_start)
);

-- หนึ่ง subscription ที่ยังมีชีวิตต่อผู้ใช้หนึ่งคน
create unique index subscriptions_one_live_per_user
  on public.subscriptions (user_id) where status in ('active', 'trialing', 'past_due');
-- กัน webhook ซ้ำสร้างแถวซ้ำ
create unique index subscriptions_provider_ref_key
  on public.subscriptions (provider, provider_subscription_id) where provider_subscription_id is not null;

-- สิทธิ์เฉพาะบุคคล (ทดลองใช้ฟรี / ผู้สร้างที่ได้รับเชิญ) ยังไม่มี UI แต่ resolver อ่านแล้ว
create table public.user_entitlement_overrides (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.users(id) on delete cascade,
  feature_id smallint not null references public.features(id) on delete cascade,
  enabled    boolean not null,
  value      jsonb,
  expires_at timestamptz,
  reason     text,
  granted_by uuid references public.users(id),
  created_at timestamptz not null default now(),
  unique (user_id, feature_id)
);

create trigger plan_features_touch before update on public.plan_features
  for each row execute function public.touch_updated_at();
create trigger subscriptions_touch before update on public.subscriptions
  for each row execute function public.touch_updated_at();

-- ตรวจค่า limit ตอนเขียน (ไม่ใช่ตอนอ่าน): feature ชนิด limit ต้องมีค่าเป็นจำนวนเต็ม >= -1
create or replace function public.entitlement_value_check()
returns trigger
language plpgsql
set search_path = public, extensions
as $$
declare v_type text; v_num numeric;
begin
  select value_type into v_type from public.features where id = new.feature_id;
  if v_type = 'limit' and new.enabled then
    if coalesce(jsonb_typeof(new.value), '') <> 'number' then
      raise exception 'limit feature needs a numeric value' using errcode = '23514';
    end if;
    v_num := (new.value #>> '{}')::numeric;
    if v_num < -1 or v_num <> trunc(v_num) then
      raise exception 'limit must be an integer >= -1 (-1 = unlimited)' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;

create trigger plan_features_value_check before insert or update on public.plan_features
  for each row execute function public.entitlement_value_check();
create trigger overrides_value_check before insert or update on public.user_entitlement_overrides
  for each row execute function public.entitlement_value_check();

-- ============================================================
-- 2. access control
-- ============================================================
alter table public.plans                      enable row level security;
alter table public.features                   enable row level security;
alter table public.plan_features              enable row level security;
alter table public.subscriptions              enable row level security;
alter table public.user_entitlement_overrides enable row level security;

revoke all on public.plans, public.features, public.plan_features,
              public.subscriptions, public.user_entitlement_overrides
  from anon, authenticated;

grant select on public.plans, public.features, public.plan_features to anon, authenticated;
grant select on public.subscriptions to authenticated;

create policy plans_read         on public.plans         for select using (is_active);
create policy features_read      on public.features      for select using (is_active);
create policy plan_features_read on public.plan_features for select using (true);
create policy subscriptions_read_own on public.subscriptions
  for select using (user_id = (select auth.uid()));
-- user_entitlement_overrides: ไม่มี policy = client เข้าไม่ได้เลย (อ่านผ่านฟังก์ชันด้านล่างเท่านั้น)

-- ============================================================
-- 3. resolver (แหล่งความจริงเดียว ทั้ง RLS, RPC และ Next.js เรียกตัวเดียวกัน)
-- ============================================================

-- internal: รับ uuid ได้ แต่ service_role เท่านั้น
create or replace function public._plan_of(p_user uuid)
returns smallint
language sql stable security definer
set search_path = public, extensions
as $$
  select coalesce(
    (select s.plan_id
       from public.subscriptions s
      where s.user_id = p_user
        and ((s.status in ('active', 'trialing')
              and (s.current_period_end is null or s.current_period_end > now()))
          or (s.status = 'past_due' and s.grace_until > now()))
      order by s.started_at desc
      limit 1),
    (select id from public.plans where key = 'free'))
$$;

create or replace function public._entitlement(p_user uuid, p_key text)
returns table(enabled boolean, value jsonb)
language sql stable security definer
set search_path = public, extensions
as $$
  select coalesce(o.enabled, pf.enabled, false),
         case when o.feature_id is not null then o.value else pf.value end
    from public.features f
    left join public.user_entitlement_overrides o
           on o.feature_id = f.id and o.user_id = p_user
          and (o.expires_at is null or o.expires_at > now())
    left join public.plan_features pf
           on pf.feature_id = f.id and pf.plan_id = public._plan_of(p_user)
   where f.key = p_key and f.is_active
$$;

-- public: ใช้ auth.uid() เสมอ
create or replace function public.has_feature(p_key text)
returns boolean
language sql stable security definer
set search_path = public, extensions
as $$
  select coalesce(
    (select e.enabled from public._entitlement(auth.uid(), p_key) e where auth.uid() is not null),
    false)
$$;

-- ผิดรูป/ไม่มีสิทธิ์ = 0 (fail closed), -1 = ไม่จำกัด
create or replace function public.feature_limit(p_key text)
returns integer
language sql stable security definer
set search_path = public, extensions
as $$
  select coalesce((
    select case when e.enabled and jsonb_typeof(e.value) = 'number'
                then (e.value #>> '{}')::numeric::integer else 0 end
      from public._entitlement(auth.uid(), p_key) e
     where auth.uid() is not null), 0)
$$;

-- "เพิ่มได้อีกหนึ่งรายการไหม" เช่น can_add('workspace.max_count', current_count)
create or replace function public.can_add(p_key text, p_used integer)
returns boolean
language sql stable security definer
set search_path = public, extensions
as $$
  select case when x.l = -1 then true else p_used < x.l end
    from (select public.feature_limit(p_key) as l) x
$$;

-- รวมสิทธิ์ทั้งหมดในครั้งเดียว สำหรับ resolver ฝั่ง Next.js (cache ต่อ request)
create or replace function public.my_entitlements()
returns jsonb
language sql stable security definer
set search_path = public, extensions
as $$
  select case
    when auth.uid() is null then jsonb_build_object('plan', 'guest', 'features', '{}'::jsonb)
    else jsonb_build_object(
      'plan', (select p.key from public.plans p where p.id = public._plan_of(auth.uid())),
      'features', coalesce((
        select jsonb_object_agg(f.key, jsonb_build_object('enabled', e.enabled, 'value', e.value))
          from public.features f
          cross join lateral public._entitlement(auth.uid(), f.key) e
         where f.is_active), '{}'::jsonb))
  end
$$;

revoke all on function public._plan_of(uuid), public._entitlement(uuid, text)
  from public, anon, authenticated;
grant execute on function public._plan_of(uuid), public._entitlement(uuid, text) to service_role;

revoke all on function public.has_feature(text), public.feature_limit(text),
                       public.can_add(text, integer), public.my_entitlements()
  from public, anon;
grant execute on function public.has_feature(text), public.feature_limit(text),
                          public.can_add(text, integer), public.my_entitlements()
  to authenticated, service_role;

revoke all on function public.entitlement_value_check() from public, anon, authenticated;

-- ============================================================
-- 4. seed (เฉพาะ key ที่จะมีจุดบังคับใช้จริงใน phase ถัดไป)
-- ============================================================
insert into public.plans (key, name_th, name_en, price_thb, billing_interval, is_active, sort_order) values
  ('free',         'ฟรี',          'Free',         0,  null,    true,  0),
  ('creator_plus', 'Creator Plus', 'Creator Plus', 99, 'month', false, 1)  -- ราคา placeholder, ปิดสมัครจนกว่าจะเปิดขาย
on conflict (key) do nothing;

insert into public.features (key, category, value_type, description) values
  ('article.schedule',    'article',   'boolean', 'ตั้งเวลาเผยแพร่บทความ'),
  ('article.series',      'article',   'boolean', 'จัดบทความเป็นซีรีส์'),
  ('collection.max_count','article',   'limit',   'จำนวน Collection สูงสุด (-1 = ไม่จำกัด)'),
  ('workspace.max_count', 'workspace', 'limit',   'จำนวน Workspace สูงสุด (-1 = ไม่จำกัด)'),
  ('profile.customize',   'profile',   'boolean', 'ปรับแต่งหน้าโปรไฟล์ขั้นสูง (สี/เลย์เอาต์/ธีม)'),
  ('typography.premium',  'profile',   'boolean', 'ฟอนต์และการจับคู่ฟอนต์พิเศษ'),
  ('analytics.access',    'analytics', 'boolean', 'เข้าถึง Analytics Dashboard ของผู้เขียน')
on conflict (key) do nothing;

-- ตัวเลข limit ของ creator_plus เป็นข้อเสนอเริ่มต้น ยังไม่ใช่ข้อสรุป
insert into public.plan_features (plan_id, feature_id, enabled, value)
select p.id, f.id, v.enabled, v.value
  from (values
    ('free',         'article.schedule',     false, null::jsonb),
    ('free',         'article.series',       false, null::jsonb),
    ('free',         'collection.max_count', true,  '0'::jsonb),
    ('free',         'workspace.max_count',  true,  '1'::jsonb),
    ('free',         'profile.customize',    false, null::jsonb),
    ('free',         'typography.premium',   false, null::jsonb),
    ('free',         'analytics.access',     false, null::jsonb),
    ('creator_plus', 'article.schedule',     true,  null::jsonb),
    ('creator_plus', 'article.series',       true,  null::jsonb),
    ('creator_plus', 'collection.max_count', true,  '20'::jsonb),
    ('creator_plus', 'workspace.max_count',  true,  '5'::jsonb),
    ('creator_plus', 'profile.customize',    true,  null::jsonb),
    ('creator_plus', 'typography.premium',   true,  null::jsonb),
    ('creator_plus', 'analytics.access',     true,  null::jsonb)
  ) as v(plan_key, feature_key, enabled, value)
  join public.plans    p on p.key = v.plan_key
  join public.features f on f.key = v.feature_key
on conflict do nothing;
