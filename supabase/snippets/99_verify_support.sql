-- ผลทุกแถวต้องเป็น PASS (รันหลัง 20261123000001_support.sql)
with t(label, ok) as (values
  ('anon  !select support_tickets',        not has_table_privilege('anon','public.support_tickets','select')),
  ('auth  !select support_tickets',        not has_table_privilege('authenticated','public.support_tickets','select')),
  ('auth  !insert support_tickets',        not has_table_privilege('authenticated','public.support_tickets','insert')),
  ('auth  !select support_events',         not has_table_privilege('authenticated','public.support_events','select')),
  ('anon  !submit_svc',                    not has_function_privilege('anon','public.support_submit_svc(uuid,text,text,text,text,text,jsonb,text)','execute')),
  ('auth  !submit_svc',                    not has_function_privilege('authenticated','public.support_submit_svc(uuid,text,text,text,text,text,jsonb,text)','execute')),
  ('svc   submit_svc',                     has_function_privilege('service_role','public.support_submit_svc(uuid,text,text,text,text,text,jsonb,text)','execute')),
  ('anon  !admin_support_queue',           not has_function_privilege('anon','public.admin_support_queue(boolean)','execute')),
  ('auth  admin_support_queue (เช็กใน fn)', has_function_privilege('authenticated','public.admin_support_queue(boolean)','execute')),
  ('auth  !_rl_over_day',                  not has_function_privilege('authenticated','public._rl_over_day(text,integer)','execute')),
  ('auth  !_support_guard',                not has_function_privilege('authenticated','public._support_guard(boolean)','execute')),
  ('rls   support_tickets',                (select relrowsecurity from pg_class where oid = 'public.support_tickets'::regclass)),
  ('rls   support_events',                 (select relrowsecurity from pg_class where oid = 'public.support_events'::regclass))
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

-- D) rate limit: ผู้ใช้ล็อกอินส่งจาก IP เดียวกัน 4 ครั้งติด -> ครั้งที่ 3 เป็นต้นไปต้องได้ rate_limited (ไม่ commit)
begin;
insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at)
values ('aaaaaaaa-0000-4000-8000-0000000000d2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'verify_sd@verify.invalid', now(), now());
select public.support_submit_svc('aaaaaaaa-0000-4000-8000-0000000000d2', 'bug', 'verify rate limit', 'verify rate limit body number ' || g, null, 'th', '{}'::jsonb, 'verifyhash')
  from generate_series(1, 4) g;
rollback;