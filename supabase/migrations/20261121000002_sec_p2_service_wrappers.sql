-- =====================================================================
-- SEC P2-A : ฟังก์ชันสำหรับ service_role (เพิ่มอย่างเดียว ยังไม่ถอนของเดิม -> ไม่มี downtime)
-- ลำดับ: รันไฟล์นี้ -> deploy โค้ดใหม่ (CODE_PATCHES.md) -> ค่อยรันไฟล์ 20261121000003
--
-- ทำไม: record_view / record_share / create_share_link / share_rate_hit ถูก anon เรียกตรงผ่าน REST ได้
--   - ปั๊ม view/share/trending ด้วย p_actor ปลอมจำนวนมาก (เพดานมีแค่ต่อบทความต่อวัน)
--   - share_rate_hit รับ key 'scope:u:<uuid>' ได้ และ uuid ผู้ใช้เป็นข้อมูลสาธารณะ -> ยิงเผาโควตาของคนอื่นได้
-- วิธี: คงตรรกะเดิมไว้ในฟังก์ชันเดิม แล้วให้ server เรียกผ่าน wrapper ที่ระบุ user เอง
-- =====================================================================
begin;

-- สวมตัวตนภายใน transaction เดียว (is_local = true) ให้ auth.uid() ในฟังก์ชันเดิมคืนค่าที่ server ยืนยันแล้ว
create or replace function public._as_user(p_user uuid) returns void
language plpgsql set search_path = public as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_user::text, ''), true);
  perform set_config('request.jwt.claims',
    case when p_user is null then '{}' else json_build_object('sub', p_user::text, 'role', 'authenticated')::text end, true);
end $$;

create or replace function public.record_view_svc(
  p_user uuid, p_article_id uuid, p_actor text, p_dwell_ms integer, p_scroll_pct integer)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  perform public._as_user(p_user);
  return public.record_view(p_article_id, p_actor, p_dwell_ms, p_scroll_pct);
end $$;

create or replace function public.record_share_svc(
  p_user uuid, p_article_id uuid, p_action text, p_actor text, p_meta jsonb default '{}'::jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  perform public._as_user(p_user);
  return public.record_share(p_article_id, p_action, p_actor, p_meta);
end $$;

create or replace function public.create_share_link_svc(
  p_user uuid, p_article_id uuid, p_query text, p_actor text, p_sig text default null)
returns text language plpgsql security definer set search_path = public as $$
begin
  perform public._as_user(p_user);
  return public.create_share_link(p_article_id, p_query, p_actor, p_sig);
end $$;

revoke all on function public._as_user(uuid) from public, anon, authenticated, service_role;
revoke all on function public.record_view_svc(uuid,uuid,text,integer,integer)        from public, anon, authenticated;
revoke all on function public.record_share_svc(uuid,uuid,text,text,jsonb)            from public, anon, authenticated;
revoke all on function public.create_share_link_svc(uuid,uuid,text,text,text)        from public, anon, authenticated;
grant execute on function public.record_view_svc(uuid,uuid,text,integer,integer)     to service_role;
grant execute on function public.record_share_svc(uuid,uuid,text,text,jsonb)         to service_role;
grant execute on function public.create_share_link_svc(uuid,uuid,text,text,text)     to service_role;

-- ---------------------------------------------------------------------
-- คืนเงิน PromptPay -> ถอนสิทธิ์ (เดิม refund แล้วสิทธิ์ยังอยู่จนหมดเวลา)
-- ---------------------------------------------------------------------
alter table public.billing_payments drop constraint if exists billing_payments_kind_check;
alter table public.billing_payments add  constraint billing_payments_kind_check
  check (kind in ('period', 'unapplied', 'refunded'));

create or replace function public.billing_revoke_period(p_ref text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  p     public.billing_payments;
  v_key text;
  v_end timestamptz;
begin
  select * into p from public.billing_payments
   where provider = 'stripe_promptpay' and ref = p_ref for update;
  if not found then return jsonb_build_object('not_found', true); end if;
  if p.kind = 'refunded' then return jsonb_build_object('duplicate', true); end if;

  update public.billing_payments set kind = 'refunded' where provider = p.provider and ref = p.ref;
  if p.kind <> 'period' then return jsonb_build_object('ok', true, 'applied', false); end if;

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

revoke all on function public.billing_revoke_period(text) from public, anon, authenticated;
grant execute on function public.billing_revoke_period(text) to service_role;

commit;
