-- ผลทุกแถวต้องเป็น PASS (รันหลัง 20261123000001_support.sql)
with t(label, ok) as (values
  -- ตาราง / RLS (เหมือนเดิม)
  ('anon  !select support_tickets',        not has_table_privilege('anon','public.support_tickets','select')),
  ('auth  !select support_tickets',        not has_table_privilege('authenticated','public.support_tickets','select')),
  ('auth  !insert support_tickets',        not has_table_privilege('authenticated','public.support_tickets','insert')),
  ('auth  !select support_events',         not has_table_privilege('authenticated','public.support_events','select')),
  ('rls   support_tickets',                coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.support_tickets')), false)),
  ('rls   support_events',                 coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.support_events')), false)),
  -- ฟังก์ชัน (ตามชื่อ ทุก overload)
  ('anon  !submit_svc', not coalesce((select bool_or(has_function_privilege('anon', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'support_submit_svc'), false)),
  ('auth  !submit_svc', not coalesce((select bool_or(has_function_privilege('authenticated', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'support_submit_svc'), false)),
  ('svc   submit_svc', coalesce((select bool_and(has_function_privilege('service_role', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'support_submit_svc'), false)),
  ('anon  !admin_support_queue', not coalesce((select bool_or(has_function_privilege('anon', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'admin_support_queue'), false)),
  ('auth  admin_support_queue (เช็กใน fn)', coalesce((select bool_and(has_function_privilege('authenticated', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'admin_support_queue'), false)),
  ('anon  !admin_support_* (ทุกตัว)', not coalesce((select bool_or(has_function_privilege('anon', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'admin\_support\_%'), false)),
  ('anon  !support_*_svc (ทุกตัว)', not coalesce((select bool_or(has_function_privilege('anon', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'support\_%\_svc'), false)),
  ('auth  !support_*_svc (ทุกตัว)', not coalesce((select bool_or(has_function_privilege('authenticated', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'support\_%\_svc'), false)),
  ('auth  !_rl_over_day', not coalesce((select bool_or(has_function_privilege('authenticated', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = '_rl_over_day'), false)),
  ('auth  !_support_guard', not coalesce((select bool_or(has_function_privilege('authenticated', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = '_support_guard'), false))
)
select case when ok then 'PASS' else 'FAIL' end as result, label from t order by ok, label;

-- BEHAVIOR (รันทีละบล็อก)
-- ทุกบล็อกสร้างผู้ใช้/ticket ทดสอบของตัวเองใน transaction แล้ว rollback (ใช้ได้กับ DB ว่าง)
-- A) ผู้ใช้ทั่วไปเรียกคิวของทีมงาน -> ต้อง ERROR forbidden (42501)
begin;
insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at)
values ('aaaaaaaa-0000-4000-8000-0000000000e1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'verify_sa@verify.invalid', now(), now());
select set_config('request.jwt.claims',
  json_build_object('sub', 'aaaaaaaa-0000-4000-8000-0000000000e1', 'role', 'authenticated')::text, true);
set local role authenticated;
select public.admin_support_queue();
rollback;

-- B) moderator ลบ ticket -> ต้อง ERROR forbidden (ลบเฉพาะ admin)
begin;
insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at)
values ('aaaaaaaa-0000-4000-8000-0000000000f1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'verify_sb@verify.invalid', now(), now());
update public.users set role = 'moderator' where id = 'aaaaaaaa-0000-4000-8000-0000000000f1';
insert into public.support_tickets (id, ref, kind, subject, body, body_hash)
values ('bbbbbbbb-0000-4000-8000-0000000000f1', 'LG-VERIFY-B', 'bug', 'verify b', 'verify b body text', 'verify-b');
select set_config('request.jwt.claims',
  json_build_object('sub', 'aaaaaaaa-0000-4000-8000-0000000000f1', 'role', 'authenticated')::text, true);
set local role authenticated;
select public.admin_support_delete('bbbbbbbb-0000-4000-8000-0000000000f1', 'ทดสอบ');
rollback;

-- C) แก้ประวัติ -> ต้อง ERROR append-only
begin;
insert into public.support_tickets (id, ref, kind, subject, body, body_hash)
values ('bbbbbbbb-0000-4000-8000-0000000000c2', 'LG-VERIFY-C', 'bug', 'verify c', 'verify c body text', 'verify-c');
insert into public.support_events (ticket_id, action) values ('bbbbbbbb-0000-4000-8000-0000000000c2', 'created');
update public.support_events set note = 'x' where ticket_id = 'bbbbbbbb-0000-4000-8000-0000000000c2';
rollback;

-- D) rate limit: ผู้ใช้ล็อกอินส่ง 4 ครั้งติด -> ครั้งที่ 1-2 ต้องไม่ถูกจำกัด และครั้งที่ 3-4 ต้องได้ rate_limited (ไม่ commit)
--    สคริปต์ audit อ่านคอลัมน์ g/res แล้วเช็กทีละแถว (เดิมผ่านถ้ามีคำว่า rate_limited ที่ไหนก็ได้)
begin;
insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at)
values ('aaaaaaaa-0000-4000-8000-0000000000d2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'verify_sd@verify.invalid', now(), now());
select g, public.support_submit_svc('aaaaaaaa-0000-4000-8000-0000000000d2', 'bug', 'verify rate limit', 'verify rate limit body number ' || g, null, 'th', '{}'::jsonb, 'verifyhash')::text as res
  from generate_series(1, 4) g order by g;
rollback;