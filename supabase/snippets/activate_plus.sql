-- เปิดขาย Creator Plus (ทำหลังรัน scripts/stripe-setup.mjs แล้ว)
-- is_active = false ทำให้ปุ่มสมัครทุกจุด (TopBar/โปรไฟล์/ฟุตเตอร์/หน้าแพ็กเกจ) ซ่อน และหน้าแพ็กเกจขึ้น "เร็วๆ นี้"
update public.plans
   set is_active = true,
       price_thb = 99,
       description = 'Creator Plus: เครื่องมือสำหรับนักเขียนที่จริงจัง'
 where key = 'creator_plus';

-- ตรวจผล
select key, price_thb, billing_interval, is_active from public.plans order by sort_order;

-- (ทางเลือก) บัญชีทดสอบที่เคยใส่สิทธิ์ด้วยมือ (provider ว่าง) → ปิดทิ้งเพื่อทดสอบ flow จริง (แทนที่ <uid>)
-- select id, user_id, provider, status from public.subscriptions where provider is null;
-- update public.subscriptions set status = 'canceled' where provider is null and user_id = '<uid>';
