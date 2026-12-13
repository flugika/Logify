-- รันใน SQL editor หลัง apply migration (อ่านอย่างเดียว ยกเว้นบล็อก begin/rollback)
-- ตรวจสิทธิ์/RLS อัตโนมัติ: supabase/snippets/99_verify_reading_profile.sql (สคริปต์ audit รันไฟล์นั้นให้)
-- บล็อก 1-3 และ 5 รันเป็น superuser = มุมมองแอดมิน ไม่ใช่สิ่งที่ client เห็น

-- 1) ภาพรวม
select (select count(*) from user_reading_profile)   as profiles,
       (select count(*) from user_mood_affinity)     as mood_rows,
       (select count(*) from user_category_affinity) as cat_rows;

-- 2) share ของแต่ละคนรวม ≈ 1 (หลังตัดค่าต่ำกว่า 1% ออก) → คาดว่า 0.95–1.00
select user_id, round(sum(long_share), 3) as long_sum, round(sum(recent_share), 3) as recent_sum
  from user_mood_affinity group by 1 order by 2 limit 20;

-- 3) ดูโปรไฟล์ของคนหนึ่ง (แทนที่ uuid)
select m.slug, u.long_share, u.recent_share, u.score
  from user_mood_affinity u join moods m on m.id = u.mood_id
 where u.user_id = '00000000-0000-0000-0000-000000000000' order by u.score desc;

-- 4) จำลองเรียกฟีดในนามผู้ใช้ "ด้วย role authenticated จริง" (rollback ไม่ทิ้งอะไร)
--    ไม่มี set local role จะรันเป็น superuser ข้าม RLS/privilege ทั้งหมด = ไม่ได้ทดสอบสิ่งที่ client เห็น
begin;
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated')::text, true);
set local role authenticated;
select * from public.feed_for_you(20, 0, null);
select public.my_reading_profile();
-- ต้องเห็นแต่แถวของตัวเอง (0 หรือ 1 แถว) ถ้าเห็นของคนอื่น = RLS รั่ว
select count(*) as visible_profiles from user_reading_profile;
rollback;

-- 5) cron
select jobname, schedule, active from cron.job where jobname in ('refresh-reading-recent', 'refresh-affinity', 'refresh-trending');
select * from cron.job_run_details order by start_time desc limit 10;