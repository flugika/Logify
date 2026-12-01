-- =====================================================================
-- กติกา: เพลงหนึ่งต้องมีฮุคหลัก (is_default) "1 อันพอดี" เสมอ
--  1) แก้ข้อมูลเดิมให้เหลือ default 1 อันต่อเพลง
--  2) partial unique index กัน default ซ้อนกัน (ด่านสุดท้ายที่ DB)
--  3) admin_save_clip บังคับกติกาเอง ไม่เชื่อค่าจาก client
--       - สร้างฮุคใหม่ในเพลงที่ยังไม่มี default  -> เป็น default อัตโนมัติ
--       - แก้ฮุคที่เป็น default อยู่            -> ปลดตรงๆ ไม่ได้ (ยังเป็น true)
--       - ติ๊ก default ที่ฮุคอื่น                -> ฮุคเดิมถูกปลดเป็น false ใน transaction เดียวกัน
-- =====================================================================

-- ---------- 1) แก้ข้อมูลเดิม ----------
-- ลำดับเลือกตัวที่จะเป็น default: ฮุคที่เปิดอยู่ > ที่เคยเป็น default > เก่าสุด
with ranked as (
  select id,
         row_number() over (
           partition by track_id
           order by (status::text = 'active') desc, is_default desc, created_at, id
         ) as rn
  from public.music_clips
)
update public.music_clips c
   set is_default = (r.rn = 1)
  from ranked r
 where c.id = r.id
   and c.is_default is distinct from (r.rn = 1);

-- ---------- 2) unique index ----------
create unique index if not exists music_clips_one_default_per_track
  on public.music_clips (track_id) where is_default;

-- ---------- 3) admin_save_clip (signature เดิม สิทธิ์ GRANT เดิมยังอยู่) ----------
create or replace function public.admin_save_clip(
  p_track uuid, p_clip uuid, p_start int, p_end int, p_label text, p_default boolean
) returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare
  v uuid;
  v_final boolean;
  v_was_default boolean;
  v_has_default boolean;
begin
  if not public.is_moderator() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_start < 0 or p_end <= p_start or p_end - p_start > 120000 then raise exception 'invalid hook range'; end if;

  -- ล็อกแถวเพลง: กันสองแอดมินแก้ default พร้อมกัน
  perform 1 from public.music_tracks where id = p_track for update;
  if not found then raise exception 'track not found'; end if;

  if p_clip is null then
    select exists (select 1 from public.music_clips where track_id = p_track and is_default)
      into v_has_default;

    insert into public.music_clips(track_id, created_by, start_ms, end_ms, label, is_default)
    values (p_track, auth.uid(), p_start, p_end, nullif(left(coalesce(p_label, ''), 40), ''), false)
    returning id into v;

    -- ยังไม่มี default เลย -> ฮุคนี้เป็น default ทันที
    v_final := coalesce(p_default, false) or not v_has_default;
  else
    select is_default into v_was_default
      from public.music_clips where id = p_clip and track_id = p_track for update;
    if not found then raise exception 'clip not found'; end if;

    update public.music_clips
       set start_ms = p_start, end_ms = p_end, label = nullif(left(coalesce(p_label, ''), 40), '')
     where id = p_clip and track_id = p_track
    returning id into v;

    -- ฮุคที่เป็น default อยู่ปลดตรงๆ ไม่ได้ ต้องไปตั้งอีกฮุคแทน
    v_final := coalesce(p_default, false) or v_was_default;
  end if;

  if v_final then
    -- ปลดตัวเก่าก่อนตั้งตัวใหม่ (ไม่ให้ชน unique index)
    update public.music_clips set is_default = false
     where track_id = p_track and id <> v and is_default;
    update public.music_clips set is_default = true where id = v and not is_default;
  end if;

  insert into public.moderation_log(actor_id, action, target_type, target_id)
  values (auth.uid(), 'music_clip_save', 'music_clip', v);
  return v;
end $$;
