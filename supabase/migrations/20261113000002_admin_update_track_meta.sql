-- =====================================================================
-- admin แก้ชื่อเพลง / ศิลปิน / อารมณ์ ของเพลงที่อยู่ในคลังแล้ว
--  1) admin_update_track_meta: แก้ 3 อย่างใน transaction เดียว
--  2) admin_music_library: คืน mood_ids เพิ่ม (signature เดิม คืน jsonb เหมือนเดิม
--     จึงใช้ create or replace ได้เลย ไม่ต้อง drop)
-- =====================================================================

create or replace function public.admin_update_track_meta(
  p_track uuid, p_title text, p_artist text, p_mood_ids smallint[]
) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_moods smallint[];
begin
  if not public.is_moderator() then raise exception 'forbidden' using errcode = '42501'; end if;
  if coalesce(btrim(p_title), '') = '' then raise exception 'title_required'; end if;

  -- ตัดค่าซ้ำก่อนนับ
  select coalesce(array_agg(distinct m), '{}') into v_moods from unnest(coalesce(p_mood_ids, '{}')) m;
  if cardinality(v_moods) not between 1 and 3 then raise exception 'mood_count'; end if;
  if (select count(*) from public.moods where id = any(v_moods)) <> cardinality(v_moods) then
    raise exception 'invalid_moods';
  end if;

  -- ล็อกแถวเพลง กันสองแอดมินแก้พร้อมกัน
  perform 1 from public.music_tracks where id = p_track for update;
  if not found then raise exception 'track_not_found'; end if;

  update public.music_tracks
     set title  = left(btrim(p_title), 200),
         artist = nullif(left(btrim(coalesce(p_artist, '')), 120), '')  -- ลบศิลปินให้ว่างได้
   where id = p_track;

  delete from public.music_track_moods where track_id = p_track and mood_id <> all(v_moods);
  insert into public.music_track_moods(track_id, mood_id)
  select p_track, m from unnest(v_moods) m
  on conflict do nothing;

  insert into public.moderation_log(actor_id, action, target_type, target_id)
  values (auth.uid(), 'music_track_meta', 'music_track', p_track);
end $$;

revoke execute on function public.admin_update_track_meta(uuid, text, text, smallint[]) from public, anon;
grant  execute on function public.admin_update_track_meta(uuid, text, text, smallint[]) to authenticated;

-- ---------------------------------------------------------------------
-- admin_music_library: เพิ่ม 'mood_ids' (นอกนั้นเหมือน 20261021000010)
-- ---------------------------------------------------------------------
create or replace function public.admin_music_library()
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.is_moderator() then raise exception 'forbidden' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', t.id, 'video_id', t.provider_track_id, 'title', t.title, 'artist', t.artist,
      'thumb_url', t.thumb_url, 'duration_sec', t.duration_sec, 'embeddable', t.embeddable,
      'created_at', t.created_at,
      'mood_ids', (select coalesce(jsonb_agg(m.mood_id order by m.mood_id), '[]'::jsonb)
                     from public.music_track_moods m where m.track_id = t.id),
      'clips', (select coalesce(jsonb_agg(jsonb_build_object(
                  'id', c.id, 'start_ms', c.start_ms, 'end_ms', c.end_ms, 'label', c.label,
                  'is_default', c.is_default, 'status', c.status, 'use_count', c.use_count
                ) order by c.is_default desc, c.created_at), '[]'::jsonb)
                from public.music_clips c where c.track_id = t.id)
    ))
    from (select * from public.music_tracks order by created_at desc limit 500) t
  ), '[]'::jsonb);
end $$;

notify pgrst, 'reload schema';