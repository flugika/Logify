-- 20261106000001_entitlements_enforcement.sql
-- Phase 4a: บังคับสิทธิ์ที่ฐานข้อมูล + ปิดช่องที่ยืนยันแล้วจากผล grants
-- ต้อง apply หลัง 20261106000000_entitlements_core.sql
--
-- ข้อสังเกตที่ใช้ออกแบบ:
--   * authenticated เขียน articles / series ตรงได้ (grant รายคอลัมน์) -> gate ใน Next.js อย่างเดียวไม่พอ
--   * policy ที่เรียก has_feature ใช้ "to authenticated" เพราะ anon ไม่มี EXECUTE
--     ถ้าใช้ role public แล้ว anon query ตารางนั้น จะได้ permission denied for function แทนที่จะได้ 0 แถว
--   * error ของฟีเจอร์ใช้รูปแบบ 'feature_required:<key>' (errcode P0001)
--     ไม่ใช้ 42501 เพราะ saveArticle แปลง 42501 เป็น "กรุณาเข้าสู่ระบบ"

-- ============================================================
-- 1) defense in depth: ตารางที่ไม่มี policy ไม่ควรมี SELECT ให้ client
--    (ตอนนี้ปลอดภัยเพราะ RLS deny by default แต่ policy ที่เผลอเพิ่มทีหลังจะเปิดข้อมูลทันที)
--    ทุกตารางนี้ถูกเข้าถึงผ่านฟังก์ชัน security definer / service_role เท่านั้น
-- ============================================================
revoke select on public.ai_cache, public.rate_limits, public.events, public.reserved_names
  from anon, authenticated;

-- ============================================================
-- 2) submit_music_suggestion: ห้ามเชื่อ p_user จาก caller
--    ก่อนแก้: ส่ง uuid ของ admin (อ่านได้จาก users.role) = ข้าม rate limit และสวมรอย,
--    ส่ง uuid คนอื่น = เผาโควตา 5 ครั้ง/ชั่วโมงของเขา
--    guard ปลอดภัยทั้งเรียกด้วย user client (auth.uid() = p_user)
--    และ service_role (auth.uid() เป็น null)
--    CREATE OR REPLACE ไม่เปลี่ยน ACL เดิม
-- ============================================================
create or replace function public.submit_music_suggestion(
  p_user uuid, p_url text, p_video text, p_title text, p_artist text, p_thumb text,
  p_duration integer, p_embeddable boolean, p_start integer, p_end integer,
  p_moods smallint[], p_note text)
returns uuid
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare v_id uuid; v_hits int;
begin
    if p_user is null then raise exception 'unauthenticated' using errcode = '42501'; end if;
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

    -- Admin / Moderator ไม่ถูกจำกัด rate limit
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
end $function$;

-- ============================================================
-- 3) analytics.access: เดิมผู้เขียนอ่าน article_daily_stats ของตัวเองได้ตรงๆ ทุกคน
--    (ใช้ (select ...) ครอบเพื่อให้ planner คำนวณครั้งเดียว ตามแบบ policy เดิมของโปรเจกต์)
-- ============================================================
drop policy if exists daily_stats_read on public.article_daily_stats;
create policy daily_stats_read on public.article_daily_stats
  for select to authenticated
  using (
    (select is_moderator())
    or ((select public.has_feature('analytics.access'))
        and exists (select 1 from public.articles a
                     where a.id = article_daily_stats.article_id
                       and a.author_id = (select auth.uid())))
  );

-- ============================================================
-- 4) article.series: ทั้งตาราง series และ articles.series_id เขียนตรงได้
--    4a) สร้าง series ใหม่ต้องมีสิทธิ์ (แก้/ลบของเดิมยังทำได้ ไม่ทำให้ข้อมูลเดิมเสีย)
--    4b) ผูกบทความเข้ากับ series ต้องมีสิทธิ์ (เฉพาะตอนค่า series_id เปลี่ยน)
--    หมายเหตุ: ก่อนเปิดขาย Plus ไม่มีใครมี article.series -> สร้าง series ไม่ได้
--    (ตอนนี้ไม่มีหน้าไหนใช้ series จึงไม่กระทบ)
-- ============================================================
drop policy if exists series_insert on public.series;
create policy series_insert on public.series
  for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and (select public.has_feature('article.series'))
  );

create or replace function public.articles_entitlement_guard()
returns trigger
language plpgsql
set search_path = public, extensions
as $$
begin
  if auth.uid() is null then return new; end if;  -- service_role / cron / security definer
  if new.series_id is not null
     and (tg_op = 'INSERT' or new.series_id is distinct from old.series_id)
     and not public.has_feature('article.series') then
    raise exception 'feature_required:article.series';
  end if;
  return new;
end $$;

create trigger articles_entitlement_guard_t
  before insert or update of series_id on public.articles
  for each row execute function public.articles_entitlement_guard();

revoke all on function public.articles_entitlement_guard() from public, anon, authenticated;
