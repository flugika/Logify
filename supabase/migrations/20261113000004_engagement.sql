-- like / save / follow
-- หลักคิด: client ไม่เขียนตาราง likes/saves/follows ตรงๆ ให้ผ่าน RPC (security definer) ทั้งหมด
--  - ส่งสถานะที่ "ต้องการ" (p_on) ไม่ใช่ toggle: กดรัวหรือยิงซ้ำแล้วผลไม่เพี้ยน
--  - ตัวนับ (like_count, save_count, follower_count, following_count) คำนวณใหม่จากตารางจริงทุกครั้ง
--    จึงไม่นับซ้ำ แม้ในตารางมี trigger นับอยู่แล้ว
--  - จำกัดความถี่ต่อผู้ใช้ต่อนาที

-- ───────────── index สำหรับนับ ─────────────
create index if not exists likes_article_idx   on public.likes   (article_id);
create index if not exists saves_article_idx   on public.saves   (article_id);
create index if not exists follows_following_idx on public.follows (following_id);

-- ───────────── ตัวช่วย rate limit (ใช้ภายใน) ─────────────
create or replace function public._rl_over(p_key text, p_limit integer)
returns boolean
language plpgsql security definer set search_path = public
as $$
declare v_hits integer;
begin
  insert into rate_limits (key, window_start, hits)
  values (p_key, date_trunc('minute', now()), 1)
  on conflict (key, window_start) do update set hits = rate_limits.hits + 1
  returning hits into v_hits;
  return v_hits > p_limit;
end;
$$;
revoke all on function public._rl_over(text, integer) from public, anon, authenticated;

-- ───────────── like ─────────────
create or replace function public.set_article_like(p_article_id uuid, p_on boolean)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare v_uid uuid := auth.uid(); v_count integer;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'code', 'login'); end if;

  perform 1 from articles
   where id = p_article_id and deleted_at is null
     and status = 'published' and visibility = 'public';
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;

  if _rl_over('like:' || v_uid, 60) then
    return jsonb_build_object('ok', false, 'code', 'rate_limited');
  end if;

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

  perform 1 from articles
   where id = p_article_id and deleted_at is null
     and status = 'published' and visibility = 'public';
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;

  if _rl_over('save:' || v_uid, 60) then
    return jsonb_build_object('ok', false, 'code', 'rate_limited');
  end if;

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

  perform 1 from users where id = p_user_id and deleted_at is null;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;

  if _rl_over('follow:' || v_uid, 30) then
    return jsonb_build_object('ok', false, 'code', 'rate_limited');
  end if;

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

-- ───────────── สถานะของผู้ดู (ใช้ตอนโหลดหน้า) ─────────────
create or replace function public.viewer_article_state(p_article_id uuid)
returns jsonb
language sql stable security definer set search_path = public
as $$
  select jsonb_build_object(
    'liked',     exists (select 1 from likes l where l.user_id = auth.uid() and l.article_id = p_article_id),
    'saved',     exists (select 1 from saves s where s.user_id = auth.uid() and s.article_id = p_article_id),
    'following', exists (select 1 from follows f
                           join articles a on a.id = p_article_id
                          where f.follower_id = auth.uid() and f.following_id = a.author_id)
  );
$$;

-- สำหรับหน้าโปรไฟล์ (ไม่มีบทความให้อิง)
create or replace function public.viewer_follows(p_user_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from follows where follower_id = auth.uid() and following_id = p_user_id);
$$;

-- ───────────── สิทธิ์ ─────────────
revoke all on function public.set_article_like(uuid, boolean)  from public, anon;
revoke all on function public.set_article_save(uuid, boolean)  from public, anon;
revoke all on function public.set_follow(uuid, boolean)        from public, anon;
revoke all on function public.viewer_article_state(uuid)       from public, anon;
revoke all on function public.viewer_follows(uuid)             from public, anon;
grant execute on function public.set_article_like(uuid, boolean)  to authenticated;
grant execute on function public.set_article_save(uuid, boolean)  to authenticated;
grant execute on function public.set_follow(uuid, boolean)        to authenticated;
grant execute on function public.viewer_article_state(uuid)       to authenticated;
grant execute on function public.viewer_follows(uuid)             to authenticated;

-- ถ้าไม่มีโค้ดอื่นเขียนตารางเหล่านี้ตรงๆ แนะนำให้ปิดทางลัด (เอา comment ออกเมื่อมั่นใจ)
-- revoke insert, update, delete on public.likes, public.saves, public.follows from anon, authenticated;
