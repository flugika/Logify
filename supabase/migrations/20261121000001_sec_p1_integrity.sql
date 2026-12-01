-- =====================================================================
-- SEC P1-B : integrity (trigger / signup / storage)
-- รัน 00_phase0_checks.sql ข้อ 0.7 ให้ว่างก่อน และยืนยันว่า host ด้านล่างตรงกับ NEXT_PUBLIC_SUPABASE_URL
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1) articles_guard: เพิ่ม "ห้ามผู้เขียนกู้บทความที่ถูกลบ/ซ่อนโดยทีมงาน"  (ตัวอื่นคงเดิมตาม prod)
-- ---------------------------------------------------------------------
create or replace function public.articles_guard()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
declare v_becoming_published boolean;
begin
  if tg_op = 'INSERT' then
    if new.status in ('hidden','removed') then new.status := 'draft'; end if;
    v_becoming_published := new.status = 'published';
  else
    if new.status is distinct from old.status and auth.uid() is not null and not public.is_moderator()
       and (new.status in ('hidden','removed') or old.status in ('hidden','removed')) then
      raise exception 'status change not allowed' using errcode = '42501';
    end if;
    -- NEW: ลบแล้วกู้เองไม่ได้ (กัน PATCH deleted_at = null ข้ามการลบของแอดมิน)
    if old.deleted_at is not null and new.deleted_at is null
       and auth.uid() is not null and not public.is_moderator() then
      raise exception 'restore not allowed' using errcode = '42501';
    end if;
    new.updated_at := now();
    v_becoming_published := new.status = 'published' and old.status is distinct from 'published';
  end if;

  if v_becoming_published and auth.uid() is not null then
    if new.ownership_confirmed_at is null then raise exception 'ownership_required'; end if;
    if length(btrim(coalesce(new.plain_text, ''))) < 1 then raise exception 'empty_content'; end if;
  end if;

  if new.status = 'published' and new.published_at is null then new.published_at := now(); end if;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- 2) ตรวจ media ที่ DB (เดิมตรวจแค่ใน server action ซึ่งถูกข้ามได้ด้วยการยิง PostgREST ตรง)
--    - cover_path / รูปใน content ต้องมาจาก bucket article-covers ของผู้เขียนเอง
--    - hook ต้องเป็นคู่ และยาว 3–120 วินาที
--    - music_clip_id ต้องเป็น clip ที่ active ของเพลงที่ approved
-- ---------------------------------------------------------------------
create or replace function public.articles_validate_media()
returns trigger language plpgsql set search_path = public, extensions as $$
declare
  v_base constant text := 'https://qjcdnsfrbjqxpyxvbfum.supabase.co/storage/v1/object/public/article-covers/';  -- << ตรวจให้ตรง
  v_own  text := v_base || new.author_id::text || '/';
  v_in   text := v_base || new.author_id::text || '/inline/';
  v_src  text;
begin
  if auth.uid() is null then return new; end if;    -- service_role / cron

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

drop trigger if exists articles_media_t on public.articles;
create trigger articles_media_t
  before insert or update of content, cover_path, music_clip_id, hook_start_ms, hook_end_ms on public.articles
  for each row execute function public.articles_validate_media();
revoke execute on function public.articles_validate_media() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 3) users.links / avatar_path / cover_path
--    - links: ต้องเป็น object และ url เป็น http(s) เท่านั้น (กัน javascript: / data:)
--    - avatar_path / cover_path: เดิมตรวจแค่ใน updateProfile (server action) ซึ่งถูกข้ามได้ด้วย PATCH ตรง
--      ต้องเป็นไฟล์ใน bucket profile-images ของเจ้าของเอง
-- ---------------------------------------------------------------------
create or replace function public.users_validate_links()
returns trigger language plpgsql set search_path = public, extensions as $$
declare
  l jsonb;
  v_pre constant text := 'https://qjcdnsfrbjqxpyxvbfum.supabase.co/storage/v1/object/public/profile-images/';  -- << ตรวจให้ตรง
  v_own text := v_pre || new.id::text || '/';
begin
  for l in select value from jsonb_array_elements(coalesce(new.links, '[]'::jsonb)) loop
    if jsonb_typeof(l) <> 'object' then raise exception 'invalid_link' using errcode = '23514'; end if;
    if l ? 'url' and coalesce(l ->> 'url', '') !~* '^https?://[^[:space:]]{1,500}$' then
      raise exception 'invalid_link' using errcode = '23514';
    end if;
  end loop;

  if auth.uid() is not null then   -- ข้ามตอน handle_new_user / service_role
    if new.avatar_path is not null and left(new.avatar_path, length(v_own)) <> v_own then
      raise exception 'invalid_media: avatar' using errcode = 'P0001';
    end if;
    if new.cover_path is not null and left(new.cover_path, length(v_own)) <> v_own then
      raise exception 'invalid_media: cover' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists users_links_t on public.users;
create trigger users_links_t before insert or update of links, avatar_path, cover_path on public.users
  for each row execute function public.users_validate_links();
revoke execute on function public.users_validate_links() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 4) handle_new_user: แก้บั๊กใน prod
--    - ต่อสตริงผิด (left(v_base,12) '_' || ...) และ v_base เป็น NULL เมื่อ username มาจาก metadata -> สมัครล้มเมื่อชื่อชน
--    - pen_name ซ้ำทำให้ insert ล้ม (unique) -> สมัครไม่ได้
--    - pen_name ตรงกับคำสงวน (เช่น "Logify", "Admin") ถูกใช้ปลอมเป็นทีมงานได้
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
declare
  v_username text; v_base text; v_pen text; v_try int := 0;
begin
  v_username := lower(btrim(coalesce(new.raw_user_meta_data ->> 'username', '')));
  if v_username !~ '^[a-z0-9_]{3,20}$' then
    v_username := left(regexp_replace(lower(split_part(coalesce(new.email, ''), '@', 1)), '[^a-z0-9_]', '', 'g'), 14);
    if char_length(v_username) < 3 then v_username := 'user'; end if;
  end if;
  v_base := left(v_username, 14);

  while exists (select 1 from public.users where username = v_username)
     or exists (select 1 from public.reserved_names where lower(name::text) = v_username)
     or exists (select 1 from public.user_name_history where old_username = v_username) loop
    v_try := v_try + 1;
    v_username := v_base || '_' ||
      case when v_try < 20 then (floor(random() * 9000) + 1000)::int::text
           else substr(md5(random()::text || clock_timestamp()::text), 1, 5) end;
    exit when v_try > 40;
  end loop;

  v_pen := btrim(coalesce(nullif(btrim(new.raw_user_meta_data ->> 'pen_name'), ''),
                          nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
                          nullif(btrim(new.raw_user_meta_data ->> 'name'), ''), v_username));
  v_pen := btrim(left(v_pen, 40));
  if char_length(v_pen) < 2 then v_pen := v_username; end if;

  v_try := 0;
  while exists (select 1 from public.users where pen_name = v_pen::extensions.citext)
     or exists (select 1 from public.reserved_names where lower(name::text) = lower(v_pen)) loop
    v_try := v_try + 1;
    v_pen := btrim(left(v_pen, 34)) || ' ' || substr(md5(random()::text || clock_timestamp()::text), 1, 4);
    exit when v_try > 20;
  end loop;

  insert into public.users(id, username, pen_name) values (new.id, v_username, v_pen);
  insert into public.user_settings(user_id) values (new.id);
  return new;
end $$;

-- ---------------------------------------------------------------------
-- 5) Storage: bucket สาธารณะไม่ต้องมี SELECT policy กว้าง ๆ (URL รูปทำงานได้ปกติ แต่ list ไฟล์ทั้ง bucket ไม่ได้)
--    ให้เจ้าของเห็นเฉพาะโฟลเดอร์ตัวเอง (storage remove/upsert ต้องใช้ select)
-- ---------------------------------------------------------------------
drop policy if exists "article-covers public read" on storage.objects;
drop policy if exists "book-covers public read"    on storage.objects;
drop policy if exists "profile-images read"        on storage.objects;

create policy "article-covers select own" on storage.objects for select to authenticated
  using (bucket_id = 'article-covers' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "book-covers select own" on storage.objects for select to authenticated
  using (bucket_id = 'book-covers' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "profile-images select own" on storage.objects for select to authenticated
  using (bucket_id = 'profile-images' and (storage.foldername(name))[1] = (select auth.uid())::text);

commit;   -- ลองรันครั้งแรก: เปลี่ยนเป็น rollback;

-- ---------------- ROLLBACK ----------------
-- drop trigger articles_media_t on public.articles;  drop trigger users_links_t on public.users;
-- create policy "article-covers public read" on storage.objects for select to public using (bucket_id='article-covers');
-- (และของ book-covers / profile-images เช่นกัน)
