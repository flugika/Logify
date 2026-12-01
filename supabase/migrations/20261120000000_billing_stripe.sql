-- Billing (Stripe): ตารางหลังบ้าน + ฟังก์ชันเขียน subscription แบบ atomic
--
-- สองทางจ่าย
--   1) บัตร  → Stripe Billing (subscription ต่ออัตโนมัติ)  provider = 'stripe',          ref = sub_xxx
--   2) PromptPay → จ่ายครั้งเดียว ได้ช่วงเวลา (ไม่ต่ออัตโนมัติ) provider = 'stripe_promptpay', ref = 'user:<uid>'
--      (หนึ่งผู้ใช้ = หนึ่งแถว ซื้อซ้ำก่อนหมด = ต่อเวลาต่อท้าย; ชำระซ้ำจาก webhook ซ้ำถูกกันด้วย billing_payments)
--
-- resolver (_plan_of) ใช้ตาราง subscriptions เดิมได้เลย: status active + current_period_end > now()
-- ทุกฟังก์ชันเขียนเรียกได้เฉพาะ service_role (webhook) — client เรียกไม่ได้

-- ───────────── ตาราง ─────────────
create table if not exists public.billing_customers (
  user_id            uuid primary key references public.users(id) on delete cascade,
  stripe_customer_id text not null unique,
  created_at         timestamptz not null default now()
);

-- บัญชีรายการจ่ายแบบครั้งเดียว: กัน webhook ซ้ำต่อเวลาซ้ำ + เก็บหลักฐาน
create table if not exists public.billing_payments (
  provider     text not null,
  ref          text not null,                 -- checkout session id
  user_id      uuid not null references public.users(id) on delete cascade,
  kind         text not null check (kind in ('period', 'unapplied')),  -- unapplied = เงินเข้าแต่ให้สิทธิ์ไม่ได้ (ต้องตรวจเอง)
  months       smallint,
  amount_minor integer not null default 0,    -- หน่วยย่อย (สตางค์)
  currency     text not null default 'thb',
  created_at   timestamptz not null default now(),
  primary key (provider, ref)
);
create index if not exists billing_payments_user_idx on public.billing_payments (user_id, created_at desc);

alter table public.billing_customers enable row level security;
alter table public.billing_payments  enable row level security;
revoke all on public.billing_customers, public.billing_payments from anon, authenticated;
-- ไม่มี policy = client เข้าไม่ได้เลย (service role ข้าม RLS)

-- ───────────── sync subscription ของบัตร (เรียกซ้ำกี่ครั้งก็ได้ ผลเท่าเดิม) ─────────────
create or replace function public.billing_upsert_subscription(
  p_user uuid, p_provider text, p_ref text, p_plan_key text, p_status text,
  p_started timestamptz, p_period_start timestamptz, p_period_end timestamptz,
  p_cancel_at_period_end boolean
) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_plan smallint;
  v_id   uuid;
  v_live boolean := p_status in ('active', 'trialing', 'past_due');
begin
  select id into v_plan from plans where key = p_plan_key;
  if v_plan is null then raise exception 'plan_not_found'; end if;
  if p_period_start is not null and p_period_end is not null and p_period_end <= p_period_start then
    raise exception 'bad_period';
  end if;

  -- มีได้แถวเดียวที่ยังมีชีวิตต่อคน: ปลดแถวเก่าของ Stripe (เช่น PromptPay ที่หมดเวลาแล้ว) ก่อน
  -- ไม่แตะแถวที่ให้สิทธิ์ด้วยวิธีอื่น (provider อื่น/ว่าง เช่นสตาฟ)
  if v_live then
    update subscriptions set status = 'canceled', updated_at = now()
     where user_id = p_user
       and status in ('active', 'trialing', 'past_due')
       and provider in ('stripe', 'stripe_promptpay')
       and (provider, provider_subscription_id) is distinct from (p_provider, p_ref);
  end if;

  insert into subscriptions (user_id, plan_id, status, started_at, current_period_start, current_period_end,
                             cancel_at_period_end, grace_until, provider, provider_subscription_id)
  values (p_user, v_plan, p_status, coalesce(p_started, now()), p_period_start, p_period_end,
          coalesce(p_cancel_at_period_end, false),
          case when p_status = 'past_due' then now() + interval '5 days' end,   -- ใช้สิทธิ์ต่อได้ 5 วันระหว่างรอ Stripe ลองตัดบัตรซ้ำ
          p_provider, p_ref)
  on conflict (provider, provider_subscription_id) where provider_subscription_id is not null
  do update set
    plan_id              = excluded.plan_id,
    status               = excluded.status,
    current_period_start = excluded.current_period_start,
    current_period_end   = excluded.current_period_end,
    cancel_at_period_end = excluded.cancel_at_period_end,
    -- อยู่ใน past_due ต่อเนื่อง = ไม่ต่อเวลาเกรซ; กลับมา active = ล้าง
    grace_until          = case when excluded.status = 'past_due'
                                then coalesce(subscriptions.grace_until, excluded.grace_until) else null end
  returning id into v_id;

  return v_id;
end $$;

-- ───────────── PromptPay: ให้สิทธิ์ตามเดือนที่จ่าย ─────────────
create or replace function public.billing_grant_period(
  p_user uuid, p_plan_key text, p_ref text, p_months integer, p_amount integer, p_currency text
) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_plan smallint;
  v_n    integer;
  v_end  timestamptz;
  v_base timestamptz;
  v_new  timestamptz;
  v_key  text := 'user:' || p_user::text;
begin
  if p_months is null or p_months < 1 or p_months > 36 then raise exception 'bad_months'; end if;
  select id into v_plan from plans where key = p_plan_key;
  if v_plan is null then raise exception 'plan_not_found'; end if;

  -- idempotent: session เดียวกันให้สิทธิ์ครั้งเดียว
  insert into billing_payments (provider, ref, user_id, kind, months, amount_minor, currency)
  values ('stripe_promptpay', p_ref, p_user, 'period', p_months, coalesce(p_amount, 0), coalesce(p_currency, 'thb'))
  on conflict (provider, ref) do nothing;
  get diagnostics v_n = row_count;
  if v_n = 0 then return jsonb_build_object('duplicate', true); end if;

  -- มีสิทธิ์จากวิธีอื่นอยู่ (เช่น บัตรรายเดือน) = ไม่ซ้อนทับ บันทึกไว้ให้ตรวจ/คืนเงิน
  if exists (select 1 from subscriptions
              where user_id = p_user and status in ('active', 'trialing', 'past_due')
                and provider is distinct from 'stripe_promptpay') then
    update billing_payments set kind = 'unapplied' where provider = 'stripe_promptpay' and ref = p_ref;
    return jsonb_build_object('unapplied', true);
  end if;

  select current_period_end into v_end from subscriptions
   where provider = 'stripe_promptpay' and provider_subscription_id = v_key and status = 'active';
  v_base := greatest(now(), coalesce(v_end, now()));          -- ซื้อก่อนหมด = ต่อท้ายเวลาเดิม
  v_new  := v_base + make_interval(months => p_months);

  insert into subscriptions (user_id, plan_id, status, started_at, current_period_start, current_period_end,
                             cancel_at_period_end, provider, provider_subscription_id)
  values (p_user, v_plan, 'active', now(), now(), v_new, false, 'stripe_promptpay', v_key)
  on conflict (provider, provider_subscription_id) where provider_subscription_id is not null
  do update set
    plan_id              = excluded.plan_id,
    current_period_start = case when subscriptions.status = 'active' and subscriptions.current_period_end > now()
                                then subscriptions.current_period_start else now() end,
    status               = 'active',
    current_period_end   = excluded.current_period_end,
    cancel_at_period_end = false,
    grace_until          = null;

  return jsonb_build_object('ok', true, 'period_end', v_new);
end $$;

-- ───────────── สิทธิ์: service_role เท่านั้น ─────────────
revoke all on function public.billing_upsert_subscription(uuid, text, text, text, text, timestamptz, timestamptz, timestamptz, boolean)
  from public, anon, authenticated;
revoke all on function public.billing_grant_period(uuid, text, text, integer, integer, text)
  from public, anon, authenticated;
grant execute on function public.billing_upsert_subscription(uuid, text, text, text, text, timestamptz, timestamptz, timestamptz, boolean)
  to service_role;
grant execute on function public.billing_grant_period(uuid, text, text, integer, integer, text)
  to service_role;

-- หมายเหตุ: ยังไม่เปิดขาย จนกว่าจะทดสอบเสร็จ ค่อยรัน
--   update public.plans set is_active = true, price_thb = 99 where key = 'creator_plus';
