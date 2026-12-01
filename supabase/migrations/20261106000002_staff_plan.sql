-- 20261106000002_staff_plan.sql
-- แพ็กเกจ 'staff': ให้ทีมงานใช้ฟีเจอร์ผู้สร้างได้ทั้งหมดโดยไม่ต้องสมัคร
-- ให้ผ่านแถว subscription (มือ) ไม่ใช่ผ่าน role
--   1) role = อำนาจจัดการระบบ, plan = สิทธิ์ใช้งานในฐานะผู้สร้าง ไม่ปนกัน
--   2) ไม่มีทางลัด "ถ้าเป็นแอดมินให้ผ่าน" ใน has_feature / RLS ที่อาจลืมหรือใส่ผิดที่
--   3) ทีมงานยังทดสอบประสบการณ์ Free ได้ด้วยบัญชีทดสอบอื่น และตรวจย้อนได้ว่าใครได้สิทธิ์เพราะอะไร
-- ไม่เปิดขาย (is_active = false) ผู้ใช้ทั่วไปมองไม่เห็นแพ็กเกจนี้ผ่าน RLS ของ plans

insert into public.plans (key, name_th, name_en, description, price_thb, billing_interval, is_active, sort_order)
values ('staff', 'ทีมงาน', 'Staff', 'ให้ด้วยมือสำหรับทีมงาน ไม่เปิดขาย', 0, null, false, 99)
on conflict (key) do nothing;

-- ทุก feature ที่มีตอนนี้: เปิด, limit = -1 (ไม่จำกัด)
insert into public.plan_features (plan_id, feature_id, enabled, value)
select p.id, f.id, true, case when f.value_type = 'limit' then '-1'::jsonb end
  from public.plans p
 cross join public.features f
 where p.key = 'staff'
on conflict do nothing;

-- feature ที่เพิ่มทีหลังถูกเติมให้ staff อัตโนมัติ (ไม่ต้องจำ)
create or replace function public.features_sync_staff()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  insert into public.plan_features (plan_id, feature_id, enabled, value)
  select p.id, new.id, true, case when new.value_type = 'limit' then '-1'::jsonb end
    from public.plans p
   where p.key = 'staff'
  on conflict do nothing;
  return null;
end $$;

create trigger features_sync_staff_t
  after insert on public.features
  for each row execute function public.features_sync_staff();

revoke all on function public.features_sync_staff() from public, anon, authenticated;

-- มอบให้บัญชีทีมงาน: รันด้วยมือ ระบุ uuid ชัดเจน (อย่าใช้ "role in (admin, moderator)" ทั้งก้อน
-- เพราะจะรวมบัญชี seed เช่น admin_seed ด้วย)
--
-- insert into public.subscriptions (user_id, plan_id, provider)
-- select '<uuid ทีมงาน>', id, 'manual' from public.plans where key = 'staff';
