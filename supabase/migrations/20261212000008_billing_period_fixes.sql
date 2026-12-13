-- BILL-09 (active ต้องมีวันสิ้นสุด) · BILL-31 (คืนเงินรายการที่ใช้หมดแล้ว) · lock ใน revoke
-- create or replace คงสิทธิ์ grant/revoke เดิม
begin;

alter table public.billing_payments add column if not exists consumed boolean not null default false;

create or replace function public.billing_grant_period(p_user uuid, p_plan_key text, p_ref text, p_months integer, p_amount integer, p_currency text)
returns jsonb language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare
  v_plan smallint; v_n integer; v_end timestamptz; v_new timestamptz;
  v_key text := 'user:' || p_user::text;
begin
  if p_months is null or p_months < 1 or p_months > 36 then raise exception 'bad_months'; end if;
  select id into v_plan from plans where key = p_plan_key;
  if v_plan is null then raise exception 'plan_not_found'; end if;

  perform pg_advisory_xact_lock(hashtextextended('billing:' || p_user::text, 0));  -- BILL-33

  insert into billing_payments (provider, ref, user_id, kind, months, amount_minor, currency)
  values ('stripe_promptpay', p_ref, p_user, 'period', p_months, coalesce(p_amount, 0), coalesce(p_currency, 'thb'))
  on conflict (provider, ref) do nothing;
  get diagnostics v_n = row_count;
  if v_n = 0 then return jsonb_build_object('duplicate', true); end if;

  -- BILL-27/28: ปลดแถวที่ไม่ให้สิทธิ์แล้ว (เงื่อนไขตรงข้ามกับ _plan_of)
  update subscriptions set status = 'expired', updated_at = now()
   where user_id = p_user and provider is distinct from 'stripe_promptpay'
     and ((status in ('active', 'trialing') and current_period_end <= now())
       or (status = 'past_due' and coalesce(grace_until <= now(), true)));

  if exists (select 1 from subscriptions
              where user_id = p_user and status in ('active', 'trialing', 'past_due')
                and provider is distinct from 'stripe_promptpay') then
    update billing_payments set kind = 'unapplied' where provider = 'stripe_promptpay' and ref = p_ref;
    return jsonb_build_object('unapplied', true);
  end if;

  select current_period_end into v_end from subscriptions
   where provider = 'stripe_promptpay' and provider_subscription_id = v_key and status = 'active';
  -- BILL-31: เริ่มช่วงใหม่ (ของเดิมหมด/ถูกยกเลิก) = รายการก่อนหน้าใช้ไปแล้ว คืนเงินทีหลังต้องไม่หักช่วงใหม่
  if v_end is null or v_end <= now() then
    update billing_payments set consumed = true
     where user_id = p_user and provider = 'stripe_promptpay' and kind = 'period' and ref <> p_ref;
  end if;

  v_new := greatest(now(), coalesce(v_end, now())) + make_interval(months => p_months);

  insert into subscriptions (user_id, plan_id, status, started_at, current_period_start, current_period_end,
                             cancel_at_period_end, provider, provider_subscription_id)
  values (p_user, v_plan, 'active', now(), now(), v_new, false, 'stripe_promptpay', v_key)
  on conflict (provider, provider_subscription_id) where provider_subscription_id is not null
  do update set
    plan_id = excluded.plan_id,
    current_period_start = case when subscriptions.status = 'active' and subscriptions.current_period_end > now()
                                then subscriptions.current_period_start else now() end,
    status = 'active', current_period_end = excluded.current_period_end,
    cancel_at_period_end = false, grace_until = null;

  return jsonb_build_object('ok', true, 'period_end', v_new);
end $$;

create or replace function public.billing_upsert_subscription(p_user uuid, p_provider text, p_ref text, p_plan_key text, p_status text, p_started timestamptz, p_period_start timestamptz, p_period_end timestamptz, p_cancel_at_period_end boolean)
returns uuid language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare
  v_plan smallint; v_id uuid;
  v_live boolean := p_status in ('active', 'trialing', 'past_due');
begin
  select id into v_plan from plans where key = p_plan_key;
  if v_plan is null then raise exception 'plan_not_found'; end if;
  if p_period_start is not null and p_period_end is not null and p_period_end <= p_period_start then
    raise exception 'bad_period';
  end if;

  -- BILL-09: สิทธิ์ที่ไม่มีวันสิ้นสุด = Plus ตลอดชีพ
  if p_status in ('active', 'trialing') and p_period_end is null then
    raise exception 'missing_period_end';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('billing:' || p_user::text, 0));

  -- BILL-25: ref ของคนอื่นห้ามนำมาใช้ ต้องเช็กก่อนยกเลิกแถวเดิมของ p_user
  if exists (select 1 from subscriptions
              where provider = p_provider and provider_subscription_id = p_ref and user_id <> p_user) then
    raise exception 'ref_owner_mismatch';
  end if;

  if v_live then
    update subscriptions set status = 'canceled', updated_at = now()
     where user_id = p_user and status in ('active', 'trialing', 'past_due')
       and provider in ('stripe', 'stripe_promptpay')
       and (provider, provider_subscription_id) is distinct from (p_provider, p_ref);
  end if;

  insert into subscriptions (user_id, plan_id, status, started_at, current_period_start, current_period_end,
                             cancel_at_period_end, grace_until, provider, provider_subscription_id)
  values (p_user, v_plan, p_status, coalesce(p_started, now()), p_period_start, p_period_end,
          coalesce(p_cancel_at_period_end, false),
          case when p_status = 'past_due' then now() + interval '5 days' end, p_provider, p_ref)
  on conflict (provider, provider_subscription_id) where provider_subscription_id is not null
  do update set
    plan_id = excluded.plan_id, status = excluded.status,
    current_period_start = excluded.current_period_start, current_period_end = excluded.current_period_end,
    cancel_at_period_end = excluded.cancel_at_period_end,
    grace_until = case when excluded.status = 'past_due'
                       then coalesce(subscriptions.grace_until, excluded.grace_until) else null end
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.billing_revoke_period(p_ref text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  p     public.billing_payments;
  v_key text;
  v_end timestamptz;
begin
  -- lock เดียวกับ grant/upsert กัน refund ชนกับการซื้อ แล้วค่าหนึ่งถูกเขียนทับ
  perform pg_advisory_xact_lock(hashtextextended('billing:' || user_id::text, 0))
     from public.billing_payments where provider = 'stripe_promptpay' and ref = p_ref;

  select * into p from public.billing_payments
   where provider = 'stripe_promptpay' and ref = p_ref for update;
  if not found then return jsonb_build_object('not_found', true); end if;
  if p.kind = 'refunded' then return jsonb_build_object('duplicate', true); end if;

  update public.billing_payments set kind = 'refunded' where provider = p.provider and ref = p.ref;
  if p.kind <> 'period' or p.consumed then return jsonb_build_object('ok', true, 'applied', false); end if;

  v_key := 'user:' || p.user_id::text;
  select current_period_end into v_end from public.subscriptions
   where provider = 'stripe_promptpay' and provider_subscription_id = v_key for update;
  if v_end is null then return jsonb_build_object('ok', true, 'applied', false); end if;

  v_end := v_end - make_interval(months => p.months::int);
  if v_end <= now() then
    update public.subscriptions set status = 'expired', cancel_at_period_end = false
     where provider = 'stripe_promptpay' and provider_subscription_id = v_key;
  else
    update public.subscriptions set current_period_end = v_end
     where provider = 'stripe_promptpay' and provider_subscription_id = v_key;
  end if;
  return jsonb_build_object('ok', true, 'applied', true);
end $$;

commit;
