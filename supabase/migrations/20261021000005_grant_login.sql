grant execute on function public.resolve_login_identifier(text) to anon, authenticated;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_username text;
  v_pen      text;
  v_base     text;
begin
  -- 1. ดึง username จาก metadata ถ้ามี หรือตัดเอาข้างหน้า @
  v_username := lower(coalesce(new.raw_user_meta_data ->> 'username', ''));
  if v_username !~ '^[a-z0-9_]{3,20}$' then
    -- ตัดเอาเฉพาะตัวอักษรภาษาอังกฤษและตัวเลขข้างหน้า @ (ความยาวไม่เกิน 15 ตัว)
    v_base := left(regexp_replace(lower(split_part(coalesce(new.email, ''), '@', 1)), '[^a-z0-9_]', '', 'g'), 15);
    if char_length(v_base) < 3 then v_base := 'user'; end if;
    v_username := v_base;
  end if;

  -- 2. ถ้าชื่อซ้ำ ค่อยเติมตัวเลขสั้นๆ ต่อท้ายแบบควบคุมได้ (แทนที่จะเป็นสุ่ม md5 ยาวๆ)
  while exists (select 1 from public.users where username = v_username)
     or exists (select 1 from public.reserved_names where name = v_username)
     or exists (select 1 from public.user_name_history where old_username = v_username) loop
    v_username := left(v_base, 12) '_' || floor(random() * 900 + 100)::text; -- เติมเลขสุ่ม 3 หลัก เช่น user_482
  end loop;

  -- 3. จัดการเรื่องนามปากกา (Pen name) ให้ดึงจาก metadata หรือใช้ username
  v_pen := btrim(coalesce(new.raw_user_meta_data ->> 'pen_name',
                          new.raw_user_meta_data ->> 'full_name',
                          new.raw_user_meta_data ->> 'name', v_username));
  v_pen := left(v_pen, 40);
  if char_length(v_pen) < 2 then v_pen := v_username; end if;

  -- บันทึกลงตาราง users และ user_settings
  insert into public.users(id, username, pen_name) values (new.id, v_username, v_pen);
  insert into public.user_settings(user_id) values (new.id);
  return new;
end $$;

-- Migration: Add Social Media Links and Cover Image to public.users Table

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS cover_path text,
  ADD COLUMN IF NOT EXISTS website_url text CHECK (website_url IS NULL OR website_url ~* '^https?://.+'),
  ADD COLUMN IF NOT EXISTS facebook_url text CHECK (facebook_url IS NULL OR facebook_url ~* '^https?://.+'),
  ADD COLUMN IF NOT EXISTS instagram_url text CHECK (instagram_url IS NULL OR instagram_url ~* '^https?://.+'),
  ADD COLUMN IF NOT EXISTS x_url text CHECK (x_url IS NULL OR x_url ~* '^https?://.+');

-- เพิ่มคำอธิบายคอลัมน์เพื่อความชัดเจน
COMMENT ON COLUMN public.users.cover_path IS 'Path หรือ URL สำหรับภาพปก (Header Banner) ของผู้ใช้';
COMMENT ON COLUMN public.users.website_url IS 'ลิงก์เว็บไซต์ส่วนตัวของผู้ใช้';
COMMENT ON COLUMN public.users.facebook_url IS 'ลิงก์ Facebook Profile/Page';
COMMENT ON COLUMN public.users.instagram_url IS 'ลิงก์ Instagram Profile';
COMMENT ON COLUMN public.users.x_url IS 'ลิงก์ Twitter/X Profile';