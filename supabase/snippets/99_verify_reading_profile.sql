-- ผลทุกแถวต้องเป็น PASS (รันหลัง migration reading profile)
-- ถ้ายังไม่ได้ apply migration: แถวของตาราง/ฟังก์ชัน execute จะ FAIL (ตั้งใจ — ต้องมีตาราง)
with t(label, ok) as (values
  -- ตาราง derive: ต้องเปิด RLS, anon อ่านไม่ได้, client เขียนตรงไม่ได้ (เขียนผ่าน definer/cron เท่านั้น)
  ('rls   user_reading_profile', coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.user_reading_profile')), false)),
  ('anon  !select user_reading_profile', coalesce(not has_table_privilege('anon','public.user_reading_profile','select'), false)),
  ('auth  !insert user_reading_profile', coalesce(not has_table_privilege('authenticated','public.user_reading_profile','insert'), false)),
  ('auth  !update user_reading_profile', coalesce(not has_table_privilege('authenticated','public.user_reading_profile','update'), false)),
  ('auth  !delete user_reading_profile', coalesce(not has_table_privilege('authenticated','public.user_reading_profile','delete'), false)),
  ('pol   user_reading_profile มี policy และไม่มี USING (true)', exists (select 1 from pg_policy where polrelid = to_regclass('public.user_reading_profile')) and not exists (select 1 from pg_policy where polrelid = to_regclass('public.user_reading_profile') and pg_get_expr(polqual, polrelid) = 'true')),
  ('rls   user_category_affinity', coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.user_category_affinity')), false)),
  ('anon  !select user_category_affinity', coalesce(not has_table_privilege('anon','public.user_category_affinity','select'), false)),
  ('auth  !insert user_category_affinity', coalesce(not has_table_privilege('authenticated','public.user_category_affinity','insert'), false)),
  ('auth  !update user_category_affinity', coalesce(not has_table_privilege('authenticated','public.user_category_affinity','update'), false)),
  ('auth  !delete user_category_affinity', coalesce(not has_table_privilege('authenticated','public.user_category_affinity','delete'), false)),
  ('pol   user_category_affinity มี policy และไม่มี USING (true)', exists (select 1 from pg_policy where polrelid = to_regclass('public.user_category_affinity')) and not exists (select 1 from pg_policy where polrelid = to_regclass('public.user_category_affinity') and pg_get_expr(polqual, polrelid) = 'true')),
  -- ฟังก์ชัน cron-only / internal: client เรียกไม่ได้ (เป็นช่องทาง DoS ถ้าเปิด)
  ('anon  !refresh_reading_profile_all', not coalesce((select bool_or(has_function_privilege('anon', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'refresh_reading_profile_all'), false)),
  ('auth  !refresh_reading_profile_all', not coalesce((select bool_or(has_function_privilege('authenticated', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'refresh_reading_profile_all'), false)),
  ('anon  !refresh_reading_profile_recent', not coalesce((select bool_or(has_function_privilege('anon', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'refresh_reading_profile_recent'), false)),
  ('auth  !refresh_reading_profile_recent', not coalesce((select bool_or(has_function_privilege('authenticated', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'refresh_reading_profile_recent'), false)),
  ('anon  !_rebuild_reading_profile', not coalesce((select bool_or(has_function_privilege('anon', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = '_rebuild_reading_profile'), false)),
  ('auth  !_rebuild_reading_profile', not coalesce((select bool_or(has_function_privilege('authenticated', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = '_rebuild_reading_profile'), false)),
  ('anon  !_reading_min_mass', not coalesce((select bool_or(has_function_privilege('anon', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = '_reading_min_mass'), false)),
  ('auth  execute _reading_min_mass (grant ไว้ใน sec_p1)', coalesce((select bool_and(has_function_privilege('authenticated', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = '_reading_min_mass'), false)),
  -- ฟังก์ชันของผู้ใช้: anon เรียกไม่ได้ (ฟีด/โปรไฟล์ส่วนตัว)
  ('anon  !feed_for_you', not coalesce((select bool_or(has_function_privilege('anon', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'feed_for_you'), false)),
  ('anon  !my_reading_profile', not coalesce((select bool_or(has_function_privilege('anon', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'my_reading_profile'), false)),
  ('anon  !reset_reading_profile', not coalesce((select bool_or(has_function_privilege('anon', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'reset_reading_profile'), false)),
  ('anon  !set_reading_personalization', not coalesce((select bool_or(has_function_privilege('anon', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'set_reading_personalization'), false))
)
select case when ok then 'PASS' else 'FAIL' end as result, label from t order by ok, label;

-- BEHAVIOR (รันทีละบล็อก; ต้องได้ ERROR permission denied)
-- A) anon สั่ง rebuild ทั้งระบบ
begin;
set local role anon;
select public.refresh_reading_profile_all();
rollback;

-- B) ผู้ใช้ล็อกอินเรียก internal rebuild
begin;
select set_config('request.jwt.claims', json_build_object('sub', 'aaaaaaaa-0000-4000-8000-0000000000a9', 'role', 'authenticated')::text, true);
set local role authenticated;
select public._rebuild_reading_profile(array[]::uuid[]);
rollback;

-- C) ผู้ใช้ล็อกอินเรียก refresh recent ของทุกคน
begin;
select set_config('request.jwt.claims', json_build_object('sub', 'aaaaaaaa-0000-4000-8000-0000000000a9', 'role', 'authenticated')::text, true);
set local role authenticated;
select public.refresh_reading_profile_recent(1);
rollback;
