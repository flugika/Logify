-- =====================================================================
-- PHASE 0 : ตรวจก่อนแก้อะไรทั้งนั้น (อ่านอย่างเดียว ไม่แก้ข้อมูล)
-- รันทีละบล็อกใน Supabase SQL Editor แล้วส่งผลกลับมา (mask อีเมลจริงก่อน)
-- =====================================================================

-- 0.1 บัญชีที่มีสิทธิ์พิเศษ + seed + test  (สำคัญที่สุด: ต้องไม่มี admin ที่ไม่ใช่ตัวคุณ)
select u.id, u.username, u.role, u.deleted_at, au.email,
       au.email_confirmed_at is not null as confirmed,
       au.encrypted_password is not null as has_pw,
       au.last_sign_in_at
from public.users u join auth.users au on au.id = u.id
where u.role <> 'user'
   or au.email like '%@seed.example.test'
   or u.id::text like '11111111-%'
order by u.role desc, au.email;

-- 0.2 ใครได้ Plus/สิทธิ์พิเศษอยู่ตอนนี้ + แพ็กเกจเปิดขายอยู่ไหม
select s.user_id, p.key as plan, s.status, s.provider, s.current_period_end
from public.subscriptions s join public.plans p on p.id = s.plan_id
where s.status in ('active','trialing','past_due');
select * from public.user_entitlement_overrides;
select key, is_active, price_thb from public.plans;   -- creator_plus ต้อง is_active = false จนกว่าจะผ่าน Phase 1-2

-- 0.3 pg_cron
select jobid, schedule, command, active from cron.job;

-- 0.4 Realtime: ตารางที่อยู่ใน publication จะส่ง change event (ถึงจะกรองด้วย RLS ก็ควรมีเท่าที่จำเป็น)
select schemaname, tablename from pg_publication_tables where pubname = 'supabase_realtime';

-- 0.5 รายการฟังก์ชันครบทั้งหมด (ไม่เอา body — รอบก่อนถูกตัดที่ 100 แถว ให้เลือก "No limit")
select p.oid::regprocedure::text as sig, p.prosecdef as secdef,
       has_function_privilege('anon', p.oid, 'execute')          as anon_exec,
       has_function_privilege('authenticated', p.oid, 'execute') as auth_exec
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prokind = 'f'
order by 1;

-- 0.6 SECURITY DEFINER ที่ไม่ได้ตั้ง search_path
select p.oid::regprocedure::text as sig
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prosecdef
  and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%');

-- 0.7 ข้อมูลเดิมที่จะ "ไม่ผ่าน" กฎใหม่ใน Phase 1 (ต้องว่าง หรือไปแก้ข้อมูลก่อน)
--     !! เปลี่ยน host ให้ตรงกับ NEXT_PUBLIC_SUPABASE_URL ของคุณ
select id, author_id, cover_path from public.articles
 where cover_path is not null
   and cover_path not like 'https://qjcdnsfrbjqxpyxvbfum.supabase.co/storage/v1/object/public/article-covers/' || author_id::text || '/%';

select a.id, s.src
from public.articles a,
     lateral (select (jsonb_path_query(a.content, '$.** ? (@.type == "figure").attrs.src') #>> '{}') as src) s
where s.src is not null
  and s.src not like 'https://qjcdnsfrbjqxpyxvbfum.supabase.co/storage/v1/object/public/article-covers/' || a.author_id::text || '/inline/%';

select id, hook_start_ms, hook_end_ms from public.articles
 where (hook_start_ms is null) <> (hook_end_ms is null)
    or hook_end_ms - hook_start_ms not between 3000 and 120000;

-- 0.8 bucket เก่าที่ไม่ใช้ (avatars, covers) มีไฟล์ไหม
select bucket_id, count(*) from storage.objects group by 1 order by 1;

-- 0.9 บทความที่ถูกรีพอร์ต "มองเห็นได้โดยคนทั่วไป" ไหม (ต้องรันด้วย role anon จริง ๆ ผ่าน REST เพื่อยืนยัน)
select count(*) filter (where needs_review) as flagged, count(*) from public.articles where status = 'published';

-- 0.10 รูปโปรไฟล์/ปกเดิมที่จะไม่ผ่านกฎใหม่ (ต้องว่าง; ถ้ามีแถว แก้เป็น null หรือ URL ที่ถูกต้องก่อนรัน P1)
select id, username, avatar_path, cover_path from public.users
 where (avatar_path is not null and avatar_path not like 'https://qjcdnsfrbjqxpyxvbfum.supabase.co/storage/v1/object/public/profile-images/' || id::text || '/%')
    or (cover_path  is not null and cover_path  not like 'https://qjcdnsfrbjqxpyxvbfum.supabase.co/storage/v1/object/public/profile-images/' || id::text || '/%');

-- 0.11 ใครเป็นเจ้าของ subscription ที่ live อยู่ (ผลก่อนหน้าบอกว่ามี 2 รายการ)
select s.user_id, u.username, au.email, p.key as plan, s.status, s.provider, s.provider_subscription_id, s.current_period_end
from public.subscriptions s
join public.plans p on p.id = s.plan_id
join public.users u on u.id = s.user_id
join auth.users au on au.id = s.user_id
where s.status in ('active','trialing','past_due');
select o.user_id, f.key as feature, o.enabled, o.value, o.expires_at
from public.user_entitlement_overrides o join public.features f on f.id = o.feature_id;
