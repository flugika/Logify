-- DB-BILL-04: สิทธิ์ที่ให้ด้วยมืออยู่คู่กับสิทธิ์ที่จ่ายเงินได้ อย่างละหนึ่งแถว
begin;

drop index if exists public.subscriptions_one_live_per_user;
create unique index subscriptions_one_live_per_user
  on public.subscriptions (user_id)
  where status in ('active', 'trialing', 'past_due') and provider in ('stripe', 'stripe_promptpay');
create unique index subscriptions_one_live_manual_per_user
  on public.subscriptions (user_id)
  where status in ('active', 'trialing', 'past_due')
    and coalesce(provider, 'manual') not in ('stripe', 'stripe_promptpay');

-- มีสองแถว: ใช้แพ็กเกจที่สูงกว่า (staff ไม่ถูก creator_plus ทับ)
create or replace function public._plan_of(p_user uuid)
returns smallint
language sql stable security definer
set search_path = public, extensions
as $$
  select coalesce(
    (select s.plan_id
       from public.subscriptions s
       join public.plans p on p.id = s.plan_id
      where s.user_id = p_user
        and ((s.status in ('active', 'trialing')
              and (s.current_period_end is null or s.current_period_end > now()))
          or (s.status = 'past_due' and s.grace_until > now()))
      order by p.sort_order desc, s.started_at desc
      limit 1),
    (select id from public.plans where key = 'free'))
$$;

commit;
