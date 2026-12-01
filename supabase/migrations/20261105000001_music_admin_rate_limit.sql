create or replace function public.submit_music_suggestion(
    p_user uuid, p_url text, p_video text, p_title text, p_artist text, p_thumb text,
    p_duration int, p_embeddable boolean, p_start int, p_end int, p_moods smallint[], p_note text
) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid; v_hits int;
begin
    if p_user is null then raise exception 'unauthenticated' using errcode = '42501'; end if;
    if p_video !~ '^[A-Za-z0-9_-]{11}$' then raise exception 'invalid_link'; end if;
    if p_embeddable is false then raise exception 'not_embeddable'; end if;
    if p_end - p_start not between 5000 and 60000 or p_start < 0 then raise exception 'invalid_hook'; end if;
    if p_moods is null or cardinality(p_moods) not between 1 and 3
       or (select count(*) from public.moods m where m.id = any(p_moods) and m.is_active) <> cardinality(p_moods)
    then raise exception 'invalid_moods'; end if;

    -- ส่งซ้ำ (คลิกสองครั้ง / ส่งเพลงเดิมที่ยังรอตรวจ) -> คืน id เดิม
    select id into v_id from public.music_suggestions
     where suggested_by = p_user and provider_track_id = p_video and status::text in ('pending', 'duplicate')
     limit 1;
    if v_id is not null then return v_id; end if;

    -- ตรวจสอบสิทธิ์: ถ้าผู้ใช้ไม่ใช่ Admin หรือ Moderator ถึงจะทำการเช็คและจำกัด Rate Limit
    if not (
        coalesce((select role = 'admin' from public.users where id = p_user), false)
        or public.is_moderator()
    ) then
        insert into public.rate_limits(key, window_start, hits)
        values ('music_suggest:' || p_user, date_trunc('hour', now()), 1)
        on conflict (key, window_start) do update set hits = public.rate_limits.hits + 1
        returning hits into v_hits;
        if v_hits > 5 then raise exception 'rate_limited'; end if;
    end if;

    insert into public.music_suggestions(
        suggested_by, url, provider, provider_track_id, title, artist, thumb_url, duration_sec, embeddable,
        clip_start_ms, clip_end_ms, suggested_mood_ids, note)
    values (
        p_user, 'https://www.youtube.com/watch?v=' || p_video, 'youtube', p_video,
        left(p_title, 200), left(p_artist, 120), p_thumb, p_duration, p_embeddable,
        p_start, p_end, p_moods::smallint[], nullif(left(btrim(coalesce(p_note, '')), 200), ''))
    returning id into v_id;
    return v_id;
end $$;

create or replace function public.trg_rate_limit() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare 
  v_uid uuid := auth.uid();
  v_is_admin boolean;
begin
  if v_uid is null then return new; end if;

  -- ตรวจสอบว่าเป็น Admin หรือ Moderator หรือไม่
  select (role = 'admin' or public.is_moderator()) into v_is_admin
  from public.users where id = v_uid;

  -- ถ้าเป็น Admin/Moderator ให้ผ่านทันทีโดยไม่เช็ค Rate Limit
  if coalesce(v_is_admin, false) then
    return new;
  end if;

  -- สำหรับ User ทั่วไป ให้เช็ค Rate Limit ตามเดิม
  if not public.check_rate_limit(tg_argv[0] || ':' || v_uid, tg_argv[1]::int, tg_argv[2]::int) then
    raise exception 'rate_limited' using errcode = 'P0001', hint = 'too many requests';
  end if;
  
  return new;
end $$;

-- โหลด Schema ใหม่ให้ PostgREST ทันที
notify pgrst, 'reload schema';