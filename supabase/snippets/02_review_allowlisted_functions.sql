-- รันใน SQL editor แล้วอ่าน body ก่อนเชื่อ allow-list  (ไม่มี name list จึงไม่เก่า และไม่ยกเว้นชื่อ admin_*)
-- ที่ต้องดู:
--   anon เรียกได้        -> ต้องไม่คืนข้อมูลส่วนตัว
--   authenticated เรียกได้ -> ต้องใช้ auth.uid() ไม่เชื่อ uuid จาก argument เป็น "ตัวตนผู้เรียก"
--   no_identity_check = true -> body ไม่เรียก auth.uid()/auth.jwt()/is_admin()/is_moderator()/_guard() เลย (อันตรายที่สุด ดูก่อน)
select p.oid::regprocedure::text as sig,
       p.prosrc !~* '(auth\.uid\(|auth\.jwt\(|auth\.role\(|request\.jwt|is_admin\(|is_moderator\(|_guard\(|getCurrentUserId)' as no_identity_check,
       has_function_privilege('anon', p.oid, 'execute')          as anon_exec,
       has_function_privilege('authenticated', p.oid, 'execute') as auth_exec,
       p.proconfig as config,
       pg_get_functiondef(p.oid) as def
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prokind = 'f' and p.prosecdef and p.prorettype <> 'trigger'::regtype
  and (has_function_privilege('anon', p.oid, 'execute')
       or has_function_privilege('authenticated', p.oid, 'execute'))
order by no_identity_check desc, anon_exec desc, 1;