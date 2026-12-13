-- เปิดขาย Creator Plus (ทำหลังรัน scripts/stripe-setup.mjs แล้ว)
-- is_active = false ทำให้ปุ่มสมัครทุกจุด (TopBar/โปรไฟล์/ฟุตเตอร์/หน้าแพ็กเกจ) ซ่อน และหน้าแพ็กเกจขึ้น "เร็วๆ นี้"
-- เปิดครั้งเดียวด้วยการรันบล็อก "begin … commit" ทั้งบล็อก: ถ้าแถวที่แก้ไม่ใช่ 1 แถว จะ raise แล้วยกเลิกเอง
-- หลังเปิดจริง ให้เพิ่ม "creator_plus" ใน "expectedPlansActive" ของ security-audit.allow.json

begin;
  update public.plans
     set is_active = true,
         price_thb = 99,
         description = 'Creator Plus: เครื่องมือสำหรับนักเขียนที่จริงจัง'
   where key = 'creator_plus';

  do $$
  begin
    if (select count(*) from public.plans where key = 'creator_plus' and is_active and price_thb > 0) <> 1 then
      raise exception 'abort: creator_plus not active with a price';
    end if;
  end $$;
commit;

-- ตรวจผล
select key, price_thb, billing_interval, is_active from public.plans order by sort_order;

-- (ทางเลือก) บัญชีทดสอบที่เคยใส่สิทธิ์ด้วยมือ (provider ว่าง) → ปิดทิ้งเพื่อทดสอบ flow จริง (แทนที่ <uid>)
-- select id, user_id, provider, status from public.subscriptions where provider is null;
-- update public.subscriptions set status = 'canceled' where provider is null and user_id = '<uid>';