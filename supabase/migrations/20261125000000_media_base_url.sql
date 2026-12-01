-- URL ของ storage แยกตาม environment แทนการเขียนตายตัวใน articles_validate_media() และ users_validate_links()
begin;

create table if not exists public.app_config (
  key   text primary key,
  value text not null
);
alter table public.app_config enable row level security;
revoke all on public.app_config from public, anon, authenticated;
grant all on public.app_config to service_role;

-- ค่าเริ่มต้น = production เดิม (ต้องลงท้ายด้วย /)
insert into public.app_config (key, value) values
  ('storage_public_base', 'https://qjcdnsfrbjqxpyxvbfum.supabase.co/storage/v1/object/public/')
on conflict (key) do nothing;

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
         and (new.hook_start_ms < 0 or new.hook_end_ms - new.hook_start_ms not between 3000 and 120000)) then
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

revoke execute on function public.articles_validate_media() from public, anon, authenticated;

-- ---------- รูปโปรไฟล์ ----------
create or replace function public.users_validate_links()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
declare
  l jsonb;
  v_pre text := (select value from public.app_config where key = 'storage_public_base') || 'profile-images/';
  v_own text := v_pre || new.id::text || '/';
begin
  for l in select value from jsonb_array_elements(coalesce(new.links, '[]'::jsonb)) loop
    if jsonb_typeof(l) <> 'object' then raise exception 'invalid_link' using errcode = '23514'; end if;
    -- เดิมใช้ {1,500} ซึ่ง Postgres รับได้สูงสุด 255 จึง error ทุกครั้ง: แยกตรวจรูปแบบกับความยาว
    if l ? 'url' and (coalesce(l ->> 'url', '') !~* '^https?://[^[:space:]]+$'
                      or char_length(regexp_replace(l ->> 'url', '^https?://', '', 'i')) > 500) then
      raise exception 'invalid_link' using errcode = '23514';
    end if;
  end loop;

  if auth.uid() is not null then   -- ข้ามตอน handle_new_user / service_role
    -- ไม่มีค่า config = ปฏิเสธการตั้งรูป (ถ้าปล่อยเป็น null เงื่อนไขด้านล่างจะผ่านทั้งหมด)
    if v_own is null and (new.avatar_path is not null or new.cover_path is not null) then
      raise exception 'invalid_media: config' using errcode = 'P0001';
    end if;
    if new.avatar_path is not null and left(new.avatar_path, length(v_own)) <> v_own then
      raise exception 'invalid_media: avatar' using errcode = 'P0001';
    end if;
    if new.cover_path is not null and left(new.cover_path, length(v_own)) <> v_own then
      raise exception 'invalid_media: cover' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.users_validate_links() from public, anon, authenticated;

commit;
