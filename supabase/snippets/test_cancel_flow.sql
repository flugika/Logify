-- ทดสอบระบบยกเลิก: ล้างสิทธิ์ที่ให้ด้วยมือก่อน แล้วสมัครจริงผ่าน /plus (บัตรทดสอบ 4242 4242 4242 4242)
-- 1) ดูว่าบัญชีตัวเองถือสิทธิ์แบบไหนอยู่ (ถ้า provider เป็น null = ให้ด้วยมือ จึงไม่มีปุ่ม)
select s.id, s.provider, s.provider_subscription_id, s.status, s.current_period_end, s.cancel_at_period_end
  from public.subscriptions s
  join public.users u on u.id = s.user_id
 where u.username = 'ใส่_username_ของคุณ'
 order by s.started_at desc;

-- 2) ปลดสิทธิ์ที่ให้ด้วยมือ (ไม่แตะแถวของ Stripe)
update public.subscriptions
   set status = 'canceled', updated_at = now()
 where user_id = (select id from public.users where username = 'ใส่_username_ของคุณ')
   and status in ('active', 'trialing', 'past_due')
   and (provider is null or provider not in ('stripe', 'stripe_promptpay'));

-- 3) ต้องเปิดขายก่อน ไม่งั้น startCheckout คืน 'unavailable'
--    update public.plans set is_active = true where key = 'creator_plus';
--    และต้องรัน scripts/stripe-setup.mjs + ตั้ง Customer Portal + ส่ง webhook (stripe listen) ให้เรียบร้อย
