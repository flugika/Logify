-- 1) คอลัมน์ cover (avatar_path มีอยู่แล้ว)
alter table public.users add column if not exists cover_path text;

-- 2) bucket สาธารณะ จำกัดขนาด 5MB และชนิดไฟล์ที่ฝั่ง server (กันข้าม client validation)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-images', 'profile-images', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update
  set file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- 3) ใครก็อ่านได้ แต่เขียน/แก้/ลบได้เฉพาะโฟลเดอร์ของตัวเอง ({user_id}/...)
create policy "profile-images read" on storage.objects
  for select using (bucket_id = 'profile-images');

create policy "profile-images insert own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'profile-images' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "profile-images update own" on storage.objects
  for update to authenticated
  using (bucket_id = 'profile-images' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "profile-images delete own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'profile-images' and (storage.foldername(name))[1] = auth.uid()::text);