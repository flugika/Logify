-- DB-ENT-28: hook เป็น null = invalid_hook
begin;

create or replace function public.submit_music_suggestion(
    p_user uuid, p_url text, p_video text, p_title text, p_artist text, p_thumb text,
    p_duration int, p_embeddable boolean, p_start int, p_end int, p_moods smallint[], p_note text
) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid; v_hits int;
begin
    if p_user is null then raise exception 'unauthenticated' using errcode = '42501'; end if;
    -- ห้ามสวมรอย: เรียกผ่าน user client ต้องเป็นตัวเองเท่านั้น (service_role: auth.uid() เป็น null)
    if auth.uid() is not null and p_user is distinct from auth.uid() then
        raise exception 'forbidden' using errcode = '42501';
    end if;
    if p_video !~ '^[A-Za-z0-9_-]{11}$' then raise exception 'invalid_link'; end if;
    if p_embeddable is false then raise exception 'not_embeddable'; end if;
    if p_start is null or p_end is null or p_end - p_start not between 5000 and 60000 or p_start < 0 then raise exception 'invalid_hook'; end if;
    if p_moods is null or cardinality(p_moods) not between 1 and 3
       or (select count(*) from public.moods m where m.id = any(p_moods) and m.is_active) <> cardinality(p_moods)
    then raise exception 'invalid_moods'; end if;

    -- ส่งซ้ำ (คลิกสองครั้ง / ส่งเพลงเดิมที่ยังรอตรวจ) -> คืน id เดิม
    select id into v_id from public.music_suggestions
     where suggested_by = p_user and provider_track_id = p_video and status::text in ('pending', 'duplicate')
     limit 1;
    if v_id is not null then return v_id; end if;

    -- ทีมงานไม่ถูกจำกัด rate limit (เช็กบทบาทจาก p_user ซึ่งผ่าน guard ข้างบนแล้ว)
    if not coalesce((select role::text in ('admin', 'moderator') from public.users where id = p_user), false) then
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

commit;
