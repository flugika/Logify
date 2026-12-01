-- =====================================================================
-- SEC P2-B : ถอนสิทธิ์ client ของ RPC เดิม
-- รันหลังจาก deploy โค้ดที่เรียก *_svc และ share_rate_hit ผ่าน createAdminClient() แล้วเท่านั้น
-- (ถ้ารันก่อน: ระบบนับ view/แชร์/rate limit จะเงียบหาย)
-- =====================================================================
begin;

revoke execute on function public.record_view(uuid,text,integer,integer)      from public, anon, authenticated;
revoke execute on function public.record_share(uuid,text,text,jsonb)          from public, anon, authenticated;
revoke execute on function public.create_share_link(uuid,text,text,text)      from public, anon, authenticated;
revoke execute on function public.share_rate_hit(text,integer,integer)        from public, anon, authenticated;

grant execute on function public.share_rate_hit(text,integer,integer) to service_role;
-- record_view/record_share/create_share_link ถูกเรียกโดย wrapper (security definer, เจ้าของ = postgres) จึงไม่ต้อง grant เพิ่ม

commit;

-- ---------------- ROLLBACK ----------------
-- grant execute on function public.record_view(uuid,text,integer,integer)     to anon, authenticated;
-- grant execute on function public.record_share(uuid,text,text,jsonb)         to anon, authenticated;
-- grant execute on function public.create_share_link(uuid,text,text,text)     to anon, authenticated;
-- grant execute on function public.share_rate_hit(text,integer,integer)       to anon, authenticated;
