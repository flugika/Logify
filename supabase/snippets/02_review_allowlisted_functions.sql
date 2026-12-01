-- รันใน SQL editor แล้วอ่าน body ก่อนเชื่อ allow-list
-- ที่ต้องดู: anon เรียกได้ -> ต้องไม่คืนข้อมูลส่วนตัว; authenticated เรียกได้ -> ต้องใช้ auth.uid() ไม่เชื่อ uuid จาก argument เป็น "ตัวตนผู้เรียก"
select p.oid::regprocedure::text as sig,
       p.prosecdef as secdef,
       p.proconfig as config,
       pg_get_functiondef(p.oid) as def
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('_author_active','music_library_public','pick_daily_vinyl',
                    'resolve_share_link','viewer_follows','set_follow','is_username_available')
order by 1;
