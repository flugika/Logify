-- DB-INT-06: hook 5-60 วินาที ตรงกับ hook-limits.ts
begin;

create or replace function public.articles_validate_media()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
declare
  v_base text := (select value from public.app_config where key = 'storage_public_base') || 'article-covers/';
  v_own  text := v_base || new.author_id::text || '/';
  v_in   text := v_base || new.author_id::text || '/inline/';
  v_src  text;
begin
  if auth.uid() is null then return new; end if;    -- service_role / cron

  -- ไม่มีค่า config = ปฏิเสธ (ถ้าปล่อยเป็น null เงื่อนไขด้านล่างจะผ่านทั้งหมด)
  if v_base is null then raise exception 'invalid_media: config' using errcode = 'P0001'; end if;

  if new.cover_path is not null
     and not (left(new.cover_path, length(v_own)) = v_own
              and substr(new.cover_path, length(v_own) + 1) ~ '^[A-Za-z0-9_-]+\.(webp|jpe?g|png)$') then
    raise exception 'invalid_media: cover' using errcode = 'P0001';
  end if;

  if tg_op = 'INSERT' or new.content is distinct from old.content then
    for v_src in
      select jsonb_path_query(new.content, '$.** ? (@.type == "figure").attrs.src') #>> '{}'
    loop
      if v_src is not null
         and not (left(v_src, length(v_in)) = v_in
                  and substr(v_src, length(v_in) + 1) ~ '^[A-Za-z0-9_-]+\.(webp|jpe?g|png)$') then
        raise exception 'invalid_media: image' using errcode = 'P0001';
      end if;
    end loop;
  end if;

  if (new.hook_start_ms is null) <> (new.hook_end_ms is null)
     or (new.hook_start_ms is not null
         and (new.hook_start_ms < 0 or new.hook_end_ms - new.hook_start_ms not between 5000 and 60000)) then
    raise exception 'invalid_media: hook' using errcode = 'P0001';
  end if;

  if new.music_clip_id is not null
     and (tg_op = 'INSERT' or new.music_clip_id is distinct from old.music_clip_id)
     and not exists (select 1 from public.music_clips c join public.music_tracks t on t.id = c.track_id
                      where c.id = new.music_clip_id and c.status::text = 'active' and t.status::text = 'approved') then
    raise exception 'invalid_media: clip' using errcode = 'P0001';
  end if;
  return new;
end $$;

commit;
