-- เพลงประจำตัวบนโปรไฟล์: 1 คน 1 clip (nullable) เพลง/คลิปถูกลบแล้วโปรไฟล์ต้องไม่พัง
alter table public.users
  add column if not exists theme_clip_id uuid;

alter table public.users
  add constraint users_theme_clip_id_fkey
  foreign key (theme_clip_id) references public.music_clips(id) on delete set null;

-- ตรวจ migration 20261021000006_grant_user.sql: ถ้า users ใช้ column-level grant ต้องเพิ่มคอลัมน์ใหม่ด้วย
grant update (theme_clip_id) on public.users to authenticated;
