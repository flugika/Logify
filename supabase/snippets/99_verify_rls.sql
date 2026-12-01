-- =====================================================================
-- VERIFY : รันหลังแต่ละ phase  ผลทุกแถวต้องเป็น PASS
-- =====================================================================
with t(label, ok) as (values
  -- Phase 1
  ('anon  !execute is_admin',              not has_function_privilege('anon','public.is_admin()','execute')),
  ('anon  execute is_moderator (RLS ใช้)', has_function_privilege('anon','public.is_moderator()','execute')),
  ('anon  !article_books_limit',           not has_function_privilege('anon','public.article_books_limit()','execute')),
  ('anon  !music_suggestion_auto_review',  not has_function_privilege('anon','public.music_suggestion_auto_review()','execute')),
  ('auth  !submit_music_suggestion',       not has_function_privilege('authenticated','public.submit_music_suggestion(uuid,text,text,text,text,text,integer,boolean,integer,integer,smallint[],text)','execute')),
  ('auth  !similar_tracks',                not has_function_privilege('authenticated','public.similar_tracks(text,text,text)','execute')),
  ('auth  !update articles.deleted_at',    not has_column_privilege('authenticated','public.articles','deleted_at','update')),
  ('auth  !update articles.like_count',    not has_column_privilege('authenticated','public.articles','like_count','update')),
  ('auth  !update users.role',             not has_column_privilege('authenticated','public.users','role','update')),
  ('auth  !insert follows',                not has_table_privilege('authenticated','public.follows','insert')),
  ('auth  !insert subscriptions',          not has_table_privilege('authenticated','public.subscriptions','insert')),
  ('anon  !write article_share_totals',    not has_table_privilege('anon','public.article_share_totals','insert')),
  ('auth  !write article_share_totals',    not has_table_privilege('authenticated','public.article_share_totals','update')),
  ('auth  !resolve_login_identifier',      not has_function_privilege('authenticated','public.resolve_login_identifier(text)','execute')),
  -- Phase 2 (หลังไฟล์ ...0003)
  ('anon  !record_view',                   not has_function_privilege('anon','public.record_view(uuid,text,integer,integer)','execute')),
  ('anon  !record_share',                  not has_function_privilege('anon','public.record_share(uuid,text,text,jsonb)','execute')),
  ('anon  !create_share_link',             not has_function_privilege('anon','public.create_share_link(uuid,text,text,text)','execute')),
  ('anon  !share_rate_hit',                not has_function_privilege('anon','public.share_rate_hit(text,integer,integer)','execute')),
  ('auth  !share_rate_hit',                not has_function_privilege('authenticated','public.share_rate_hit(text,integer,integer)','execute')),
  ('auth  !record_view_svc',               not has_function_privilege('authenticated','public.record_view_svc(uuid,uuid,text,integer,integer)','execute')),
  ('auth  !billing_revoke_period',         not has_function_privilege('authenticated','public.billing_revoke_period(text)','execute')),
  ('svc   record_view_svc',                has_function_privilege('service_role','public.record_view_svc(uuid,uuid,text,integer,integer)','execute'))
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