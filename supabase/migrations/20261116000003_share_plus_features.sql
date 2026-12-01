-- ฟีเจอร์ Plus ของการแชร์บทความ (ตรงกับ lib/entitlements/catalog.ts)
-- รันซ้ำได้ (idempotent)
begin;

-- 1) ลงทะเบียน feature key
insert into public.features (key, category, value_type, description, is_active) values
  ('share.custom_bg',     'share', 'boolean', 'พื้นหลังการ์ดแชร์แบบกำหนดเอง',                       true),
  ('share.noncontiguous', 'share', 'boolean', 'เลือกหลายช่วงในการ์ดแชร์',                           true),
  ('share.layouts',       'share', 'boolean', 'เลย์เอาต์การ์ดแชร์พิเศษ (Paper/Chat/Polaroid)',       true),
  ('share.hd',            'share', 'boolean', 'ดาวน์โหลดการ์ดแชร์ 2×',                              true),
  ('share.presets',       'share', 'boolean', 'บันทึกสไตล์การ์ดแชร์',                                true)
on conflict (key) do update
  set category    = excluded.category,
      value_type  = excluded.value_type,
      description = excluded.description,
      is_active   = true;

-- 2) ผูกกับแพ็กเกจ creator_plus (free ไม่ได้ = ไม่มีแถว)
do $$
begin
  if not exists (select 1 from public.plans where key = 'creator_plus') then
    raise exception 'plan creator_plus not found';
  end if;
end $$;

insert into public.plan_features (plan_id, feature_id, enabled, value)
select p.id, f.id, true, null
from public.plans p
join public.features f
  on f.key in ('share.custom_bg','share.noncontiguous','share.layouts','share.hd','share.presets')
where p.key = 'creator_plus'
on conflict (plan_id, feature_id)
do update set enabled = true, value = null, updated_at = now();

commit;

-- ตรวจผล: ต้องได้ 5 แถว enabled = true
-- select f.key, pf.enabled
-- from public.plan_features pf
-- join public.features f on f.id = pf.feature_id
-- join public.plans p on p.id = pf.plan_id
-- where p.key = 'creator_plus' and f.key like 'share.%' order by f.key;
