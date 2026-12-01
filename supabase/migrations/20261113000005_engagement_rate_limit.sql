-- วางที่ supabase/migrations/20261113000005_engagement_rate_limit.sql
-- ปรับ rate limit ของ like / save / follow
--  1) สองชั้น: ต่อนาที (กันกดรัว) + ต่อชั่วโมง (กันสคริปต์ที่ยิงช้าๆ แต่ยิงทั้งวัน และกัน burst ตรงรอยต่อนาที)
--  2) นับก่อนแตะตารางอื่น: คนที่ถูกจำกัดแล้วไม่ทำให้ DB ทำงานเพิ่ม
--  3) ล้างแถวเก่าเองแบบสุ่มเป็นครั้งคราว ไม่ต้องพึ่ง cron
--  4) ปิดสิทธิ์/เปิด RLS ของ rate_limits ให้ client แตะตรงๆ ไม่ได้
-- เพดาน: like/save 30 ต่อนาที · 300 ต่อชั่วโมง / follow 10 ต่อนาที · 60 ต่อชั่วโมง
-- (client ส่งเฉพาะค่าสุดท้ายหลังหยุดกด 350 ms ผู้ใช้จริงจึงแทบไม่ถึงเพดานนี้)

-- ───────────── ตัวช่วย rate limit ─────────────
drop function if exists public._rl_over(text, integer);

create or replace function public._rl_over(p_key text, p_per_min integer, p_per_hour integer)
returns boolean
language plpgsql security definer set search_path = public
as $$
declare v_min integer; v_hour integer;
begin
  insert into rate_limits (key, window_start, hits)
  values (p_key, date_trunc('minute', now()), 1)
  on conflict (key, window_start) do update set hits = rate_limits.hits + 1
  returning hits into v_min;

  -- ล้างแถวที่เกิน 2 ชั่วโมง (เฉลี่ย 1 ใน 50 ครั้ง)
  if random() < 0.02 then
    delete from rate_limits where window_start < now() - interval '2 hours';
  end if;

  if v_min > p_per_min then return true; end if;

  select coalesce(sum(hits), 0) into v_hour
    from rate_limits
   where key = p_key and window_start > now() - interval '1 hour';

  return v_hour > p_per_hour;
end;
$$;
revoke all on function public._rl_over(text, integer, integer) from public, anon, authenticated;

-- ───────────── like ─────────────
create or replace function public.set_article_like(p_article_id uuid, p_on boolean)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare v_uid uuid := auth.uid(); v_count integer;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'code', 'login'); end if;

  if _rl_over('like:' || v_uid, 30, 300) then
    return jsonb_build_object('ok', false, 'code', 'rate_limited');
  end if;

  perform 1 from articles
   where id = p_article_id and deleted_at is null
     and status = 'published' and visibility = 'public';
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;

  if p_on then
    insert into likes (user_id, article_id) values (v_uid, p_article_id) on conflict do nothing;
  else
    delete from likes where user_id = v_uid and article_id = p_article_id;
  end if;

  select count(*) into v_count from likes where article_id = p_article_id;
  update articles set like_count = v_count
   where id = p_article_id and like_count is distinct from v_count;

  return jsonb_build_object('ok', true, 'on', p_on, 'count', v_count);
end;
$$;

-- ───────────── save ─────────────
create or replace function public.set_article_save(p_article_id uuid, p_on boolean)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare v_uid uuid := auth.uid(); v_count integer;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'code', 'login'); end if;

  if _rl_over('save:' || v_uid, 30, 300) then
    return jsonb_build_object('ok', false, 'code', 'rate_limited');
  end if;

  perform 1 from articles
   where id = p_article_id and deleted_at is null
     and status = 'published' and visibility = 'public';
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;

  if p_on then
    insert into saves (user_id, article_id) values (v_uid, p_article_id) on conflict do nothing;
  else
    delete from saves where user_id = v_uid and article_id = p_article_id;
  end if;

  select count(*) into v_count from saves where article_id = p_article_id;
  update articles set save_count = v_count
   where id = p_article_id and save_count is distinct from v_count;

  return jsonb_build_object('ok', true, 'on', p_on, 'count', v_count);
end;
$$;

-- ───────────── follow ─────────────
create or replace function public.set_follow(p_user_id uuid, p_on boolean)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare v_uid uuid := auth.uid(); v_followers integer; v_following integer;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'code', 'login'); end if;
  if v_uid = p_user_id then return jsonb_build_object('ok', false, 'code', 'self'); end if;

  if _rl_over('follow:' || v_uid, 10, 60) then
    return jsonb_build_object('ok', false, 'code', 'rate_limited');
  end if;

  perform 1 from users where id = p_user_id and deleted_at is null;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;

  if p_on then
    insert into follows (follower_id, following_id) values (v_uid, p_user_id) on conflict do nothing;
  else
    delete from follows where follower_id = v_uid and following_id = p_user_id;
  end if;

  select count(*) into v_followers from follows where following_id = p_user_id;
  select count(*) into v_following from follows where follower_id  = v_uid;

  update users set follower_count = v_followers
   where id = p_user_id and follower_count is distinct from v_followers;
  update users set following_count = v_following
   where id = v_uid and following_count is distinct from v_following;

  return jsonb_build_object('ok', true, 'on', p_on, 'count', v_followers);
end;
$$;

-- ───────────── ปิดทางตรงของตาราง rate_limits ─────────────
-- ฟังก์ชัน security definer ทำงานในนามเจ้าของตาราง จึงไม่กระทบ
alter table public.rate_limits enable row level security;
revoke all on public.rate_limits from anon, authenticated;

-- ล้างแถวเก่าที่ค้างอยู่ตอนนี้ (ตั้งแต่ 11 พ.ย.)
delete from public.rate_limits where window_start < now() - interval '2 hours';
