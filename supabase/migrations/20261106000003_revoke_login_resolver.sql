-- 20261106000003_revoke_login_resolver.sql
-- ปิดช่องอีเมลรั่ว: resolve_login_identifier คืนอีเมลจริงของ username ใดๆ ให้ anon เรียกได้
-- !! apply หลัง deploy server action login() (features/auth/auth.ts) เท่านั้น
-- ถ้า apply ก่อน การล็อกอินด้วย username จาก client เก่าจะพัง
-- ตัวใหม่เรียกผ่าน service_role ฝั่ง server ซึ่งยังมีสิทธิ์

revoke execute on function public.resolve_login_identifier(text) from public, anon, authenticated;
grant execute on function public.resolve_login_identifier(text) to service_role;

-- ตรวจผล: ต้องได้ false ทั้งคู่
-- select has_function_privilege('anon', 'public.resolve_login_identifier(text)', 'execute'),
--        has_function_privilege('authenticated', 'public.resolve_login_identifier(text)', 'execute');
