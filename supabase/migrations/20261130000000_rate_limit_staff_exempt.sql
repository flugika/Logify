-- =====================================================================
-- Rate limit: ยกเว้นทีมงาน (admin/moderator) โดยไม่เปิดช่องสวมรอย
--   1) submit_music_suggestion: ใส่ guard auth.uid() กลับ (เคยมีใน 20261106000001
--      แต่หายไปจากเวอร์ชันที่ยกเว้น admin) + เช็กบทบาทจาก p_user
--      ใช้ได้ทั้ง user client และ service_role (auth.uid() เป็น null)
--   2) trg_rate_limit: ทีมงานผ่านโดยไม่เช็ก limit, ปิดสิทธิ์ EXECUTE ของ client
-- ต้อง apply หลัง 20261129000000_test_findings_fixes.sql
-- สมมติฐาน: is_moderator() คืน true สำหรับ admin ด้วย
--   (ตรวจ: select pg_get_functiondef('public.is_moderator'::regproc);)
-- =====================================================================
begin;

-- ───────────── 1) submit_music_suggestion ─────────────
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
    if p_end - p_start not between 5000 and 60000 or p_start < 0 then raise exception 'invalid_hook'; end if;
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

-- create or replace ไม่เปลี่ยน ACL เดิม แต่ย้ำไว้ให้ชัด (service_role เท่านั้น ตาม 20261121000002)
-- ถ้า ACL จริงของคุณต่างจากนี้ ให้ลบ 2 บรรทัดนี้ออก
-- revoke execute on function public.submit_music_suggestion(uuid,text,text,text,text,text,int,boolean,int,int,smallint[],text) from public, anon, authenticated;
-- grant  execute on function public.submit_music_suggestion(uuid,text,text,text,text,text,int,boolean,int,int,smallint[],text) to service_role;

-- ───────────── 2) trg_rate_limit ─────────────
create or replace function public.trg_rate_limit() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then return new; end if;               -- service_role / cron / security definer
  if public.is_moderator() then return new; end if;       -- ทีมงาน (รวม admin) ผ่านทันที
  if not public.check_rate_limit(TG_ARGV[0] || ':' || v_uid, TG_ARGV[1]::int, TG_ARGV[2]::int) then
    raise exception 'rate_limited' using errcode = 'P0001', hint = 'too many requests';
  end if;
  return new;
end $$;

revoke all on function public.trg_rate_limit() from public, anon, authenticated;

commit;

-- โหลด schema ใหม่ให้ PostgREST
notify pgrst, 'reload schema';

-- ---------------- ROLLBACK ----------------
-- คืนเวอร์ชันก่อนหน้าด้วยการ create or replace จาก 20261106000001 (submit_music_suggestion)
-- และจากไฟล์ migration เดิมของ trg_rate_limit
