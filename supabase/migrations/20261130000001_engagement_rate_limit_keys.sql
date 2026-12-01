-- วางที่ supabase/migrations/20261130000001_engagement_rate_limit_keys.sql
-- F-NEW-50: _rl_over (ใน RPC) และ trigger *_rl ใช้ key + window_start เดียวกัน ('like:<uid>', ต้นนาที)
-- ทำให้การกดหนึ่งครั้งที่มี insert ถูกนับสองครั้ง
-- แก้: ให้ trigger ใช้ key แยก (*_row) เพดานเดิม (120 / 120 / 60 ต่อ 60 วินาที) ซึ่งสูงกว่าเพดาน RPC (30 / 30 / 10)
-- trigger ยังจำกัดการ insert ตรงเข้าตารางเหมือนเดิม
begin;

drop trigger if exists likes_rl on public.likes;
create trigger likes_rl before insert on public.likes
  for each row execute function public.trg_rate_limit('like_row', '120', '60');

drop trigger if exists saves_rl on public.saves;
create trigger saves_rl before insert on public.saves
  for each row execute function public.trg_rate_limit('save_row', '120', '60');

drop trigger if exists follows_rl on public.follows;
create trigger follows_rl before insert on public.follows
  for each row execute function public.trg_rate_limit('follow_row', '60', '60');

commit;

-- ROLLBACK: รันบล็อกเดียวกันโดยเปลี่ยน key กลับเป็น 'like', 'save', 'follow'
