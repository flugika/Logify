-- เปิด/ปิดขาย Creator Plus (รันทีละบล็อกใน Supabase → SQL Editor)
-- หรือไปที่ Table Editor → plans → แถว creator_plus → ติ๊ก/เอาติ๊ก is_active → Save
-- ความปลอดภัย: คำสั่งที่แก้ข้อมูลถูกคอมเมนต์ไว้ ถ้ากด Run ทั้งไฟล์จะไม่เปิด/ปิดอะไร (เดิมสั่งเปิดแล้วปิดทันที)
--   ต้องการเปิด/ปิด: เอา -- หน้าบรรทัดนั้นออก แล้วรันเฉพาะบล็อกนั้น
-- หลังเปลี่ยน ให้แก้ "expectedPlansActive" ใน security-audit.allow.json ให้ตรง ไม่งั้น audit จะเตือน DB-plans-state

-- ดูสถานะตอนนี้
select key, price_thb, is_active from public.plans order by sort_order;

-- ▶ เปิดขาย: ปุ่มสมัครโผล่ (TopBar / ฟุตเตอร์ / โปรไฟล์ / หน้าแพ็กเกจ) และ /plus สมัครได้
-- update public.plans set is_active = true, price_thb = 99 where key = 'creator_plus';

-- ■ ปิดขาย: ปุ่มหาย, /plus ขึ้น "ยังไม่เปิดรับสมัคร", สมัครใหม่ไม่ได้
--   สมาชิกที่มีอยู่แล้ว "ไม่กระทบ" ยังใช้สิทธิ์ต่อและ webhook ยังทำงาน
-- update public.plans set is_active = false where key = 'creator_plus';

-- ───────── เครื่องมือช่วยทดสอบ (แทนที่ <uid> ด้วย id ผู้ใช้ทดสอบ: Table Editor → users) ─────────
-- ดูสมาชิก/การจ่ายของผู้ใช้
-- select id, provider, status, current_period_end, cancel_at_period_end, grace_until from public.subscriptions where user_id = '<uid>';
-- select * from public.billing_customers where user_id = '<uid>';
-- select * from public.billing_payments where user_id = '<uid>' order by created_at desc;

-- รีเซ็ตกลับเป็น Free เพื่อเริ่มทดสอบใหม่ (ลบเฉพาะข้อมูลทดสอบของผู้ใช้คนนี้ — ห้ามใช้กับ DB จริงที่มีผู้ใช้จ่ายเงิน)
-- delete from public.subscriptions where user_id = '<uid>';
-- delete from public.billing_payments where user_id = '<uid>';

-- จำลอง "PromptPay หมดอายุ" (ทดสอบว่าสิทธิ์กลับเป็น Free เอง)
-- update public.subscriptions
--    set current_period_start = now() - interval '1 month 1 minute', current_period_end = now() - interval '1 minute'
--  where user_id = '<uid>' and provider = 'stripe_promptpay';