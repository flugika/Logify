-- =====================================================================
-- SEC P3 : hygiene (ไม่เร่ง แต่ทำก่อนเปิดขาย Plus จริง)
-- =====================================================================
begin;

-- 1) search_path ของฟังก์ชันที่ Advisor เตือน
alter function public.touch_updated_at()              set search_path = public, extensions;
alter function public.detect_article_lang(text)       set search_path = public, extensions;
alter function public.detect_article_lang_mix(text)   set search_path = public, extensions;
alter function public.articles_set_lang()             set search_path = public, extensions;
alter function public.norm_title(text)                set search_path = public, extensions;
alter function public._reading_min_mass()             set search_path = public, extensions;

-- 2) ฟังก์ชัน legacy จาก v1 ที่แอปไม่ได้เรียกแล้ว (มี admin_* ที่ใหม่กว่า) ลดพื้นผิวโจมตี
--    ตรวจ grep ในโค้ดก่อน: rpc('approve_music_suggestion' | 'reject_music_suggestion' | 'moderate_article' | 'resolve_report')
revoke execute on function public.approve_music_suggestion(uuid,text) from public, anon, authenticated;
revoke execute on function public.reject_music_suggestion(uuid,text)  from public, anon, authenticated;
revoke execute on function public.moderate_article(uuid,public.content_status,text) from public, anon, authenticated;
revoke execute on function public.resolve_report(uuid,public.report_status,text)    from public, anon, authenticated;

-- 3) policy ซ้ำ/ช้า (Performance Advisor)
drop policy if exists reports_read_own on public.reports;           -- ซ้ำกับ reports_read
drop policy if exists ms_owner_read    on public.music_suggestions; -- ซ้ำกับ suggestions_read
alter policy share_events_author_read on public.share_events
  using (exists (select 1 from public.articles a
                  where a.id = share_events.article_id and a.author_id = (select auth.uid())));
alter policy share_presets_read_own on public.share_presets
  using (user_id = (select auth.uid()));

-- 4) index ซ้ำ
drop index if exists public.articles_lang_published_idx;
drop index if exists public.follows_following_idx;
drop index if exists public.likes_article_idx;
drop index if exists public.music_clips_one_default_per_track;

-- 5) anon ไม่ควรมีสิทธิ์ SELECT ตารางส่วนตัว (RLS กันอยู่แล้ว นี่คือชั้นที่สอง)
--    ระวัง: ถ้าโค้ดฝั่ง guest query ตารางเหล่านี้ตรง ๆ จะได้ permission denied แทนแถวว่าง -> ทดสอบหน้า guest ก่อน
revoke select on public.moderation_log, public.user_settings, public.user_mood_affinity, public.reports,
                 public.music_suggestions, public.article_daily_stats, public.book_domain_requests,
                 public.saves, public.likes
  from anon;

commit;

-- ---------------------------------------------------------------------
-- OPTIONAL (ทดสอบบน staging ก่อน; ใช้ได้เมื่อโค้ดไม่ select('*') หรือเลือก needs_review/review_reasons ฝั่งผู้ใช้):
-- ซ่อนธง needs_review / review_reasons จากสาธารณะ (ตอนนี้ใครก็อ่านได้ผ่าน REST -> รู้ว่าบทความไหนถูกรีพอร์ต)
-- do $$
-- declare cols text;
-- begin
--   select string_agg(quote_ident(column_name), ',') into cols
--     from information_schema.columns
--    where table_schema='public' and table_name='articles'
--      and column_name not in ('needs_review','review_reasons','content_hash');
--   revoke select on public.articles from anon, authenticated;
--   execute format('grant select (%s) on public.articles to anon, authenticated', cols);
-- end $$;
-- หมายเหตุ: คอลัมน์ใหม่ในอนาคตต้อง grant select เองทีละตัว
-- ---------------------------------------------------------------------
