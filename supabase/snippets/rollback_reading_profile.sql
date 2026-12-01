-- ถอยกลับ (ข้อมูลที่ derive ไว้หายทั้งหมด แต่ article_views/likes/saves ไม่กระทบ)
select cron.unschedule('refresh-reading-recent') where exists (select 1 from cron.job where jobname = 'refresh-reading-recent');
drop function if exists public.feed_for_you(int, int, text);
drop function if exists public.reset_reading_profile();
drop function if exists public.set_reading_personalization(boolean);
drop function if exists public.my_reading_profile();
drop function if exists public.refresh_reading_profile_recent(int);
drop function if exists public.refresh_reading_profile_all();
drop function if exists public._rebuild_reading_profile(uuid[]);
drop function if exists public._reading_min_mass();
drop table if exists public.user_reading_profile;
drop table if exists public.user_category_affinity;
alter table public.user_mood_affinity drop column if exists long_share, drop column if exists recent_share;
alter table public.user_settings drop column if exists personalize, drop column if exists profile_reset_at;
drop index if exists public.article_views_actor_idx;
-- หมายเหตุ: ต้อง restore feed_for_you / refresh_user_mood_affinity เวอร์ชัน init เองถ้าต้องการของเดิมกลับ
