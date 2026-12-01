-- =====================================================================
-- Admin music: RPC (security definer + เช็ค is_moderator) ไม่ต้องพึ่ง GRANT/RLS ของตาราง
-- =====================================================================

-- ---------- 0) enum: รัน "บล็อกนี้แยกก่อน" แล้วค่อยรันที่เหลือ ----------
-- ดูค่าที่มีอยู่ก่อน:
--   select t.typname, e.enumlabel from pg_enum e join pg_type t on t.oid = e.enumtypid
--   where t.typname in ('suggestion_status','clip_status','track_status') order by 1, e.enumsortorder;
alter type suggestion_status add value if not exists 'approved';
alter type suggestion_status add value if not exists 'rejected';
alter type clip_status       add value if not exists 'disabled';

-- ---------- 1) ตรวจเพลงซ้ำ / cover ----------
create extension if not exists pg_trgm with schema extensions;

-- ตัดคำที่ไม่ใช่ชื่อเพลงออก ( (Official MV), [Lyrics], cover, live ... ) แล้วเทียบ
create or replace function public.norm_title(t text) returns text
language sql immutable as $$
  select btrim(regexp_replace(lower(
    regexp_replace(
      regexp_replace(coalesce(t, ''), '\(.*?\)|\[.*?\]', ' ', 'g'),
      '\m(official|music video|mv|lyrics?|audio|hd|cover|ver|version|live|feat|ft)\M', ' ', 'gi')
  ), '\s+', ' ', 'g'))
$$;

create or replace function public.similar_tracks(p_title text, p_artist text, p_video text)
returns table(track_id uuid, title text, artist text, provider_track_id text, kind text, score real)
language sql stable security definer set search_path = public, extensions as $$
  select t.id, t.title, t.artist, t.provider_track_id,
         case when t.provider_track_id = p_video then 'same_video' else 'similar' end,
         case when t.provider_track_id = p_video then 1::real
              else similarity(public.norm_title(t.title), public.norm_title(p_title)) end
  from public.music_tracks t
  where t.provider_track_id = p_video
     or similarity(public.norm_title(t.title), public.norm_title(p_title)) >= 0.55
  order by 6 desc
  limit 5
$$;

-- ---------- 2) อนุมัติ (ตัวใน ใช้ร่วมระหว่างแอดมิน/auto) ----------
create or replace function public._approve_suggestion(
  p_id uuid, p_start int, p_end int, p_label text, p_moods smallint[], p_actor uuid
) returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare s public.music_suggestions%rowtype; v_track uuid; v_clip uuid;
begin
  select * into s from public.music_suggestions where id = p_id for update;
  if not found or s.status::text not in ('pending','duplicate') then raise exception 'suggestion is not pending'; end if;
  if p_end <= p_start or p_end - p_start > 120000 then raise exception 'invalid hook range'; end if;

  -- วิดีโอเดียวกันมีในคลังแล้ว → เพิ่มเป็นฮุคใหม่ของเพลงเดิม ไม่สร้างเพลงซ้ำ
  select id into v_track from public.music_tracks
   where provider = s.provider and provider_track_id = s.provider_track_id limit 1;

  if v_track is null then
    insert into public.music_tracks(provider, provider_track_id, title, artist, thumb_url,
                                    duration_sec, embeddable, suggested_by, approved_by, approved_at)
    values (s.provider, s.provider_track_id, coalesce(s.title, 'Untitled'), s.artist, s.thumb_url,
            greatest(coalesce(s.duration_sec, 1), 1), coalesce(s.embeddable, true),
            s.suggested_by, p_actor, now())
    returning id into v_track;
  end if;

  insert into public.music_clips(track_id, created_by, start_ms, end_ms, label, is_default)
  values (v_track, s.suggested_by, p_start, p_end, nullif(left(coalesce(p_label, ''), 40), ''),
          not exists (select 1 from public.music_clips c where c.track_id = v_track and c.is_default))
  returning id into v_clip;

  insert into public.music_track_moods(track_id, mood_id)
  select v_track, m from unnest(coalesce(p_moods, s.suggested_mood_ids::smallint[])) m
  on conflict do nothing;

  update public.music_suggestions
     set status = 'approved', track_id = v_track, clip_id = v_clip,
         reviewed_by = p_actor, reviewed_at = now()
   where id = p_id;

  -- บทความที่รอเพลงนี้อยู่ → ผูกเพลงให้อัตโนมัติ (ผู้เขียนไม่ต้องทำอะไร)
  update public.articles set music_clip_id = v_clip, pending_suggestion_id = null
   where pending_suggestion_id = p_id;

  insert into public.moderation_log(actor_id, action, target_type, target_id, note)
  values (p_actor, 'music_approve', 'music_suggestion', p_id, case when p_actor is null then 'auto' end);
  return v_clip;
end $$;

create or replace function public.admin_approve_suggestion(
  p_id uuid, p_start_ms int, p_end_ms int, p_label text, p_mood_ids smallint[]
) returns uuid language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.is_moderator() then raise exception 'forbidden' using errcode = '42501'; end if;
  return public._approve_suggestion(p_id, p_start_ms, p_end_ms, p_label, p_mood_ids, auth.uid());
end $$;

create or replace function public.admin_reject_suggestion(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.is_moderator() then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.music_suggestions
     set status = 'rejected', reason = left(p_reason, 200), reviewed_by = auth.uid(), reviewed_at = now()
   where id = p_id and status::text in ('pending','duplicate');
  if not found then raise exception 'suggestion is not pending'; end if;
  -- บทความที่รออยู่ยังเผยแพร่ได้ตามปกติ แค่ไม่มีเพลง
  update public.articles set pending_suggestion_id = null where pending_suggestion_id = p_id;
  insert into public.moderation_log(actor_id, action, target_type, target_id, note)
  values (auth.uid(), 'music_reject', 'music_suggestion', p_id, left(p_reason, 200));
end $$;

-- ---------- 3) คลังเพลง: เพิ่ม/แก้ฮุค, เปิด-ปิดเพลง ----------
create or replace function public.admin_save_clip(
  p_track uuid, p_clip uuid, p_start int, p_end int, p_label text, p_default boolean
) returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare v uuid;
begin
  if not public.is_moderator() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_end <= p_start or p_end - p_start > 120000 then raise exception 'invalid hook range'; end if;
  if p_clip is null then
    insert into public.music_clips(track_id, created_by, start_ms, end_ms, label, is_default)
    values (p_track, auth.uid(), p_start, p_end, nullif(left(coalesce(p_label, ''), 40), ''), false)
    returning id into v;
  else
    update public.music_clips
       set start_ms = p_start, end_ms = p_end, label = nullif(left(coalesce(p_label, ''), 40), '')
     where id = p_clip and track_id = p_track returning id into v;
    if v is null then raise exception 'clip not found'; end if;
  end if;
  if p_default then
    update public.music_clips set is_default = (id = v) where track_id = p_track;
  end if;
  insert into public.moderation_log(actor_id, action, target_type, target_id)
  values (auth.uid(), 'music_clip_save', 'music_clip', v);
  return v;
end $$;

create or replace function public.admin_set_track_enabled(p_track uuid, p_enabled boolean)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.is_moderator() then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.music_clips
     set status = (case when p_enabled then 'active' else 'disabled' end)::clip_status
   where track_id = p_track;
  insert into public.moderation_log(actor_id, action, target_type, target_id)
  values (auth.uid(), case when p_enabled then 'music_enable' else 'music_disable' end, 'music_track', p_track);
end $$;

-- ---------- 4) อ่านข้อมูลให้หน้า admin ----------
create or replace function public.admin_music_queue(p_status text default 'pending')
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.is_moderator() then raise exception 'forbidden' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', s.id, 'url', s.url, 'video_id', s.provider_track_id, 'title', s.title, 'artist', s.artist,
      'thumb_url', s.thumb_url, 'duration_sec', s.duration_sec, 'embeddable', s.embeddable,
      'start_ms', s.clip_start_ms, 'end_ms', s.clip_end_ms, 'mood_ids', s.suggested_mood_ids,
      'note', s.note, 'status', s.status, 'reason', s.reason, 'ai_verdict', s.ai_verdict,
      'created_at', s.created_at,
      'by', (select jsonb_build_object('username', u.username, 'pen_name', u.pen_name)
               from public.users u where u.id = s.suggested_by),
      'waiting', (select count(*) from public.articles a
                   where a.pending_suggestion_id = s.id and a.deleted_at is null),
      'dups', (select coalesce(jsonb_agg(to_jsonb(d)), '[]'::jsonb)
                 from public.similar_tracks(s.title, s.artist, s.provider_track_id) d)
    ))
    from (select * from public.music_suggestions
           where (case when p_status = 'pending' then status::text in ('pending','duplicate')
                        else status::text = p_status end)
           order by created_at desc limit 200) s
  ), '[]'::jsonb);
end $$;

create or replace function public.admin_music_library()
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.is_moderator() then raise exception 'forbidden' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', t.id, 'video_id', t.provider_track_id, 'title', t.title, 'artist', t.artist,
      'thumb_url', t.thumb_url, 'duration_sec', t.duration_sec, 'embeddable', t.embeddable,
      'created_at', t.created_at,
      'clips', (select coalesce(jsonb_agg(jsonb_build_object(
                  'id', c.id, 'start_ms', c.start_ms, 'end_ms', c.end_ms, 'label', c.label,
                  'is_default', c.is_default, 'status', c.status, 'use_count', c.use_count
                ) order by c.is_default desc, c.created_at), '[]'::jsonb)
                from public.music_clips c where c.track_id = t.id)
    ))
    from (select * from public.music_tracks order by created_at desc limit 500) t
  ), '[]'::jsonb);
end $$;

-- ---------- 5) สิทธิ์ ----------
revoke execute on function public._approve_suggestion(uuid,int,int,text,smallint[],uuid) from public, anon, authenticated;
revoke execute on function public.admin_approve_suggestion(uuid,int,int,text,smallint[]) from public, anon;
revoke execute on function public.admin_reject_suggestion(uuid,text) from public, anon;
revoke execute on function public.admin_save_clip(uuid,uuid,int,int,text,boolean) from public, anon;
revoke execute on function public.admin_set_track_enabled(uuid,boolean) from public, anon;
revoke execute on function public.admin_music_queue(text) from public, anon;
revoke execute on function public.admin_music_library() from public, anon;
revoke execute on function public.similar_tracks(text,text,text) from public, anon;
grant execute on function public.admin_approve_suggestion(uuid,int,int,text,smallint[]) to authenticated;
grant execute on function public.admin_reject_suggestion(uuid,text) to authenticated;
grant execute on function public.admin_save_clip(uuid,uuid,int,int,text,boolean) to authenticated;
grant execute on function public.admin_set_track_enabled(uuid,boolean) to authenticated;
grant execute on function public.admin_music_queue(text) to authenticated;
grant execute on function public.admin_music_library() to authenticated;
grant execute on function public.similar_tracks(text,text,text) to authenticated;

-- ---------- 6) แก้ปัญหา "เพลงยังไม่มี แต่อยากลงบทความเลย" ----------
-- (a) นักเขียนอ่านคำขอของตัวเองได้ เพื่อเลือกเป็น "เพลงรออนุมัติ" ตอนเขียน
grant select on public.music_suggestions to authenticated;
drop policy if exists ms_owner_read on public.music_suggestions;
create policy ms_owner_read on public.music_suggestions
  for select to authenticated using (suggested_by = (select auth.uid()));

-- (b) OPTIONAL: อนุมัติอัตโนมัติสำหรับผู้ส่งที่น่าเชื่อถือ (เปิดเมื่อพร้อม)
--     เงื่อนไข: ฝังได้ + ฮุค 5-60 วิ + ไม่มีเพลงคล้าย/ซ้ำในคลัง + ผู้ส่งเคยผ่าน >= 3 และไม่เคยถูกปฏิเสธ
--     ค่า embeddable/duration ต้องมาจาก YouTube Data API ฝั่ง server ไม่ใช่ค่าจาก client
create or replace function public.music_suggestion_auto_review() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare ok_n int; bad_n int;
begin
  if new.status::text <> 'pending' or coalesce(new.embeddable, false) = false then return new; end if;
  if new.clip_end_ms - new.clip_start_ms not between 5000 and 60000 then return new; end if;
  if exists (select 1 from public.similar_tracks(new.title, new.artist, new.provider_track_id)) then return new; end if;
  select count(*) filter (where status::text = 'approved'), count(*) filter (where status::text = 'rejected')
    into ok_n, bad_n from public.music_suggestions where suggested_by = new.suggested_by and id <> new.id;
  if ok_n >= 3 and bad_n = 0 then
    perform public._approve_suggestion(new.id, new.clip_start_ms, new.clip_end_ms, 'Hook', null, null);
  end if;
  return new;
end $$;

-- drop trigger if exists music_suggestion_auto on public.music_suggestions;
-- create trigger music_suggestion_auto after insert on public.music_suggestions
--   for each row execute function public.music_suggestion_auto_review();

-- =====================================================================
-- ส่งคำขอเพลง (writer -> admin queue)
-- เรียกผ่าน server action ด้วย service_role เท่านั้น เพราะ metadata (title / embeddable / duration)
-- ต้องมาจาก YouTube API ฝั่ง server ไม่ใช่ค่าจาก browser
-- =====================================================================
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

  -- จำกัด 5 คำขอ/ชั่วโมง/คน
  insert into public.rate_limits(key, window_start, hits)
  values ('music_suggest:' || p_user, date_trunc('hour', now()), 1)
  on conflict (key, window_start) do update set hits = public.rate_limits.hits + 1
  returning hits into v_hits;
  if v_hits > 5 then raise exception 'rate_limited'; end if;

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

revoke execute on function public.submit_music_suggestion(uuid,text,text,text,text,text,int,boolean,int,int,smallint[],text)
  from public, anon, authenticated;
grant execute on function public.submit_music_suggestion(uuid,text,text,text,text,text,int,boolean,int,int,smallint[],text)
  to service_role;

-- ถ้า suggested_mood_ids เป็น smallint[] อยู่แล้ว บรรทัด ::smallint[] ข้างบนไม่มีผลเสีย
-- ถ้าตาราง rate_limits ยังไม่มี unique/PK (key, window_start) ให้ตรวจก่อน (ใน schema เป็น PK แล้ว)

-- =====================================================================
-- คลังเพลงสาธารณะ (หน้า /music) — security definer ไม่พึ่ง GRANT/RLS ของตารางเพลง
-- คืนเฉพาะเพลงที่ฝังได้ อนุมัติแล้ว พร้อมใช้ และมีฮุคที่เปิดอยู่อย่างน้อย 1 ท่อน
-- =====================================================================
create or replace function public.music_library_public(p_limit int default 200)
returns jsonb language sql stable security definer set search_path = public, extensions as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.use_count desc, x.created_at desc), '[]'::jsonb)
  from (
    select t.id, t.provider_track_id as video_id, t.title, t.artist, t.thumb_url, t.duration_sec, t.created_at,
           coalesce((select array_agg(m.mood_id) from public.music_track_moods m where m.track_id = t.id), '{}') as mood_ids,
           c.start_ms, c.end_ms,
           (select coalesce(sum(k.use_count), 0) from public.music_clips k where k.track_id = t.id)::int as use_count
    from public.music_tracks t
    join lateral (
      select k.start_ms, k.end_ms from public.music_clips k
       where k.track_id = t.id and k.status::text = 'active'
       order by k.is_default desc, k.created_at limit 1
    ) c on true
    where t.embeddable and t.status::text = 'approved' and t.availability::text = 'available'
    order by use_count desc, t.created_at desc
    limit greatest(1, least(coalesce(p_limit, 200), 500))
  ) x
$$;

revoke execute on function public.music_library_public(int) from public;
grant execute on function public.music_library_public(int) to anon, authenticated;