-- =====================================================================
-- SEC P1-A : privileges (ไม่เปลี่ยน logic ของแอป)
-- ก่อนรัน: สำรองข้อมูล (Free tier ไม่มี backup)  pg_dump "$DATABASE_URL" -Fc -f pre_sec_p1.dump
-- ลองรันครั้งแรก: เปลี่ยน commit ท้ายไฟล์เป็น rollback เพื่อดูว่าไม่ error แล้วค่อยรันจริง
-- =====================================================================
begin;

-- 1) ปิดทางรั่วของ "ของใหม่ในอนาคต": ตาราง/ฟังก์ชันที่สร้างต่อไปจะไม่ถูกเปิดให้ anon/authenticated อัตโนมัติ
--    หลังจากนี้ ทุก migration ต้อง grant เองให้ชัด (โปรเจกต์นี้ทำอยู่แล้วในไฟล์ส่วนใหญ่)
do $$
begin
  alter default privileges for role postgres in schema public revoke all on tables    from anon, authenticated;
  alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
  alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated;
  -- PUBLIC มี EXECUTE ตั้งต้นทุกฟังก์ชัน (นี่คือเหตุที่ Advisor บอกว่า anon เรียกได้)
  -- ข้อควรระวัง: มีผลกับ CREATE EXTENSION ใหม่ ๆ ที่ postgres เป็นคนสร้าง -> ตรวจ grants หลังติดตั้ง
  alter default privileges for role postgres revoke execute on functions from public;
  begin
    alter default privileges for role supabase_admin in schema public revoke all on tables    from anon, authenticated;
    alter default privileges for role supabase_admin in schema public revoke all on sequences from anon, authenticated;
    alter default privileges for role supabase_admin in schema public revoke execute on functions from anon, authenticated;
  exception when others then
    raise notice 'skip supabase_admin default ACL: %', sqlerrm;   -- postgres อาจไม่มีสิทธิ์ ข้ามได้
  end;
end $$;

-- 2) view ที่ให้สิทธิ์เขียนเกินจริง (เป็น aggregate + security_invoker จึงเขียนไม่ได้อยู่แล้ว แต่ไม่ควรมีสิทธิ์)
revoke all on public.article_share_totals from anon, authenticated;
grant select on public.article_share_totals to authenticated;   -- ผู้เขียนอ่านสถิติ (share_events มี RLS กรองเจ้าของ)

-- 3) ฟังก์ชันภายใน/trigger ที่ไม่ควรเป็น RPC
revoke execute on function
  public.article_books_limit(),
  public.music_suggestion_auto_review(),
  public.trg_article_mood_guard(),
  public.books_validate(),
  public.articles_set_lang(),
  public.detect_article_lang(text)
from public, anon, authenticated;

-- helper บริสุทธิ์: ถอนเฉพาะ anon (authenticated ยังเรียกผ่าน trigger แบบ invoker ได้)
revoke execute on function public.detect_article_lang_mix(text), public.norm_title(text), public._reading_min_mass()
  from public, anon;
grant  execute on function public.detect_article_lang_mix(text), public.norm_title(text), public._reading_min_mass()
  to authenticated;

-- is_moderator() ต้องให้ anon ด้วย เพราะ RLS policy ของ articles/users/books ฯลฯ เรียกใช้ตอน anon อ่านข้อมูล
revoke execute on function public.is_admin() from public, anon;
grant  execute on function public.is_admin() to authenticated;
revoke execute on function public.is_moderator() from public;
grant  execute on function public.is_moderator() to anon, authenticated;

-- 4) ฟังก์ชันที่ควรเรียกจาก server (service_role) เท่านั้น
--    submit_music_suggestion: เดิม authenticated ยิงตรงได้ด้วย metadata ปลอม (ชื่อ/ความยาว/thumb)
--    โค้ดฝั่งแอปเรียกผ่าน createAdminClient() อยู่แล้ว จึงไม่กระทบ
revoke execute on function public.submit_music_suggestion(uuid,text,text,text,text,text,integer,boolean,integer,integer,smallint[],text)
  from public, anon, authenticated;
grant  execute on function public.submit_music_suggestion(uuid,text,text,text,text,text,integer,boolean,integer,integer,smallint[],text)
  to service_role;

-- similar_tracks: ถูกเรียกใน admin_music_queue (security definer) เท่านั้น
revoke execute on function public.similar_tracks(text,text,text) from public, anon, authenticated;
grant  execute on function public.similar_tracks(text,text,text) to service_role;

-- ฟังก์ชันของผู้ใช้ที่ล็อกอินแล้วเท่านั้น (anon เรียกแล้วได้ null/false อยู่ดี)
revoke execute on function public.save_share_preset(text,text), public.delete_share_preset(uuid), public.share_stats(uuid)
  from public, anon;
grant  execute on function public.save_share_preset(text,text), public.delete_share_preset(uuid), public.share_stats(uuid)
  to authenticated;

-- 5) ตาราง/คอลัมน์
-- follows: ใช้ RPC set_follow (rate limit 10/นาที) แล้ว; REST ตรงมี limit หลวมกว่า (60/นาที)
revoke insert, delete on public.follows from authenticated;

-- ผู้เขียนยกเลิกการลบของแอดมินได้ด้วย PATCH deleted_at = null  -> ถอนสิทธิ์ (การลบ/กู้ผ่าน RPC เท่านั้น)
revoke update (deleted_at) on public.articles from authenticated;

commit;   -- ลองรันครั้งแรก: เปลี่ยนเป็น rollback;

-- ---------------- ROLLBACK (ถ้าแอปพัง) ----------------
-- grant insert, delete on public.follows to authenticated;
-- grant update (deleted_at) on public.articles to authenticated;
-- grant execute on function public.submit_music_suggestion(uuid,text,text,text,text,text,integer,boolean,integer,integer,smallint[],text) to authenticated;
