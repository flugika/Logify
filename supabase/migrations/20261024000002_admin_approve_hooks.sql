-- =====================================================================
-- อนุมัติคำขอเพลง + เพิ่มฮุคทั้งชุดใน transaction เดียว (atomic)
-- แทนการเรียก admin_approve_suggestion แล้วโหลด admin_music_library มา .find() ที่ฝั่ง Next
-- p_hooks = [{"start": 12000, "end": 30000, "label": "Chorus"}, ...]  (ตัวแรก = ฮุคหลักที่ผูกกับ suggestion)
-- คืน track_id ของเพลงที่อนุมัติ/ผูกแล้ว
-- =====================================================================
create or replace function public.admin_approve_suggestion_hooks(
  p_id uuid, p_hooks jsonb, p_mood_ids smallint[]
) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_first jsonb; v_clip uuid; v_track uuid; h record;
  v_start int; v_end int;
begin
  if not public.is_moderator() then raise exception 'forbidden' using errcode = '42501'; end if;
  if jsonb_typeof(p_hooks) <> 'array' or jsonb_array_length(p_hooks) not between 1 and 10 then
    raise exception 'invalid hook range';
  end if;

  v_first := p_hooks -> 0;
  v_clip := public._approve_suggestion(
    p_id, (v_first->>'start')::int, (v_first->>'end')::int, v_first->>'label', p_mood_ids, auth.uid());

  select track_id into v_track from public.music_clips where id = v_clip;

  -- ฮุคที่เหลือ (ถ้าตัวใดตัวหนึ่งผิด ทั้งฟังก์ชัน rollback รวมถึงการอนุมัติด้านบน)
  for h in select value, ordinality from jsonb_array_elements(p_hooks) with ordinality where ordinality > 1 loop
    v_start := (h.value->>'start')::int;
    v_end   := (h.value->>'end')::int;
    if v_end <= v_start or v_end - v_start > 120000 or v_start < 0 then
      raise exception 'invalid hook range';
    end if;
    insert into public.music_clips(track_id, created_by, start_ms, end_ms, label, is_default)
    values (v_track, auth.uid(), v_start, v_end,
            nullif(left(coalesce(h.value->>'label', ''), 40), ''), false);
  end loop;

  return v_track;
end $$;

revoke execute on function public.admin_approve_suggestion_hooks(uuid, jsonb, smallint[]) from public, anon;
grant  execute on function public.admin_approve_suggestion_hooks(uuid, jsonb, smallint[]) to authenticated;
