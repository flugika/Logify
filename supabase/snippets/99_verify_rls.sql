-- =====================================================================
-- VERIFY : รันหลังแต่ละ phase  ผลทุกแถวต้องเป็น PASS
-- ตรวจฟังก์ชันด้วย "ชื่อ" (bool_or/bool_and ทุก overload) ไม่ผูก signature เต็ม
-- ฟังก์ชันที่ไม่มีอยู่: แถว !xxx ผ่าน (เรียกไม่ได้), แถว execute ตก (ต้องมี)
-- =====================================================================
with t(label, ok) as (values
  -- Phase 1 (ตรวจตามชื่อฟังก์ชัน ทุก overload: เพิ่ม argument แล้วตารางไม่พัง และ overload ใหม่ที่ anon เรียกได้จะถูกจับ)
  ('anon  !execute is_admin', not coalesce((select bool_or(has_function_privilege('anon', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'is_admin'), false)),
  ('anon  execute is_moderator (RLS ใช้)', coalesce((select bool_and(has_function_privilege('anon', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'is_moderator'), false)),
  ('anon  !article_books_limit', not coalesce((select bool_or(has_function_privilege('anon', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'article_books_limit'), false)),
  ('anon  !music_suggestion_auto_review', not coalesce((select bool_or(has_function_privilege('anon', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'music_suggestion_auto_review'), false)),
  ('auth  !submit_music_suggestion', not coalesce((select bool_or(has_function_privilege('authenticated', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'submit_music_suggestion'), false)),
  ('auth  !similar_tracks', not coalesce((select bool_or(has_function_privilege('authenticated', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'similar_tracks'), false)),
  ('auth  !update articles.deleted_at',    not has_column_privilege('authenticated','public.articles','deleted_at','update')),
  ('auth  !update articles.like_count',    not has_column_privilege('authenticated','public.articles','like_count','update')),
  ('auth  !update users.role',             not has_column_privilege('authenticated','public.users','role','update')),
  ('auth  !insert follows',                not has_table_privilege('authenticated','public.follows','insert')),
  ('auth  !insert subscriptions',          not has_table_privilege('authenticated','public.subscriptions','insert')),
  ('anon  !write article_share_totals',    not has_table_privilege('anon','public.article_share_totals','insert')),
  ('auth  !write article_share_totals',    not has_table_privilege('authenticated','public.article_share_totals','update')),
  ('auth  !resolve_login_identifier', not coalesce((select bool_or(has_function_privilege('authenticated', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'resolve_login_identifier'), false)),
  ('anon  !set_user_role', not coalesce((select bool_or(has_function_privilege('anon', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'set_user_role'), false)),
  ('anon  !set_follow', not coalesce((select bool_or(has_function_privilege('anon', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'set_follow'), false)),
  ('anon  !viewer_follows', not coalesce((select bool_or(has_function_privilege('anon', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'viewer_follows'), false)),
  -- Phase 2 (หลังไฟล์ ...0003)
  ('anon  !record_view', not coalesce((select bool_or(has_function_privilege('anon', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'record_view'), false)),
  ('anon  !record_share', not coalesce((select bool_or(has_function_privilege('anon', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'record_share'), false)),
  ('anon  !create_share_link', not coalesce((select bool_or(has_function_privilege('anon', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'create_share_link'), false)),
  ('anon  !share_rate_hit', not coalesce((select bool_or(has_function_privilege('anon', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'share_rate_hit'), false)),
  ('auth  !share_rate_hit', not coalesce((select bool_or(has_function_privilege('authenticated', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'share_rate_hit'), false)),
  ('auth  !record_view_svc', not coalesce((select bool_or(has_function_privilege('authenticated', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'record_view_svc'), false)),
  ('auth  !billing_revoke_period', not coalesce((select bool_or(has_function_privilege('authenticated', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'billing_revoke_period'), false)),
  ('svc   record_view_svc', coalesce((select bool_and(has_function_privilege('service_role', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'record_view_svc'), false)),
  -- กฎตามชื่อ: ฟังก์ชัน *_svc เป็นของ service_role เท่านั้น
  ('anon  !*_svc (ทุกตัว)', not coalesce((select bool_or(has_function_privilege('anon', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like '%\_svc'), false)),
  ('auth  !*_svc (ทุกตัว)', not coalesce((select bool_or(has_function_privilege('authenticated', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like '%\_svc'), false))
)
select case when ok then 'PASS' else 'FAIL' end as result, label from t order by ok, label;

-- ฟังก์ชันที่ anon/authenticated เรียกได้ทั้งหมด (ไล่ดูว่าตั้งใจเปิดจริง)
select p.oid::regprocedure::text as sig, p.prosecdef as secdef,
       has_function_privilege('anon', p.oid, 'execute') as anon_exec
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prokind = 'f'
  and has_function_privilege('authenticated', p.oid, 'execute')
order by anon_exec desc, 1;

-- ---------------------------------------------------------------------
-- BEHAVIOR (รันทีละบล็อก; ต้องได้ ERROR ตามที่ระบุ)
-- ทุกบล็อกสร้างผู้ใช้/บทความทดสอบของตัวเองใน transaction แล้ว rollback
-- จึงใช้ได้กับ DB ว่าง (เดิมบล็อก A ใช้ข้อมูล seed -> ไม่มีแถว -> trigger ไม่ทำงาน -> "NOT blocked" ปลอม)
-- ---------------------------------------------------------------------
-- A) ผู้เขียนตั้ง cover เป็น URL ภายนอก -> ต้อง ERROR "invalid_media: cover"
begin;
insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at)
values ('aaaaaaaa-0000-4000-8000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'verify_a@verify.invalid', now(), now());
insert into public.articles (id, author_id, slug, title)
values ('bbbbbbbb-0000-4000-8000-0000000000a1', 'aaaaaaaa-0000-4000-8000-0000000000a1', 'verify-a', 'verify a');
select set_config('request.jwt.claims',
  json_build_object('sub', 'aaaaaaaa-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
update public.articles set cover_path = 'https://evil.example/x.png' where id = 'bbbbbbbb-0000-4000-8000-0000000000a1';
rollback;

-- B) ผู้เขียนกู้บทความที่ถูกลบ -> ต้อง ERROR permission denied (คอลัมน์ deleted_at)
begin;
insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at)
values ('aaaaaaaa-0000-4000-8000-0000000000b1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'verify_b@verify.invalid', now(), now());
insert into public.articles (id, author_id, slug, title, deleted_at)
values ('bbbbbbbb-0000-4000-8000-0000000000b1', 'aaaaaaaa-0000-4000-8000-0000000000b1', 'verify-b', 'verify b', now());
select set_config('request.jwt.claims',
  json_build_object('sub', 'aaaaaaaa-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
set local role authenticated;
update public.articles set deleted_at = null where author_id = auth.uid();
rollback;

-- C) ผู้ใช้ยกระดับตัวเอง -> ต้อง ERROR permission denied for table/column role
begin;
insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at)
values ('aaaaaaaa-0000-4000-8000-0000000000c1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'verify_c@verify.invalid', now(), now());
select set_config('request.jwt.claims',
  json_build_object('sub', 'aaaaaaaa-0000-4000-8000-0000000000c1', 'role', 'authenticated')::text, true);
set local role authenticated;
update public.users set role = 'admin' where id = auth.uid();
rollback;

-- D) ผู้ใช้เรียก set_user_role กับตัวเอง -> ต้อง ERROR forbidden (42501)
begin;
insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at)
values ('aaaaaaaa-0000-4000-8000-0000000000d1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'verify_d@verify.invalid', now(), now());
select set_config('request.jwt.claims',
  json_build_object('sub', 'aaaaaaaa-0000-4000-8000-0000000000d1', 'role', 'authenticated')::text, true);
set local role authenticated;
select public.set_user_role(auth.uid(), 'admin');
rollback;