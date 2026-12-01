-- สร้าง bucket แบบ public (โค้ดใช้ URL /object/public/ จึงต้อง public)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'article-covers', 'article-covers', true,
  5242880, -- 5 MB
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

-- อ่านได้ทุกคน
create policy "article-covers public read"
on storage.objects for select
using (bucket_id = 'article-covers');

-- อัปโหลดได้เฉพาะ folder ของตัวเอง: {uid}/xxx.jpg
create policy "article-covers insert own folder"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'article-covers'
  and (storage.foldername(name))[1] = auth.uid()::text
);

-- แก้ไข/ลบได้เฉพาะไฟล์ของตัวเอง
create policy "article-covers update own"
on storage.objects for update to authenticated
using (bucket_id = 'article-covers' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "article-covers delete own"
on storage.objects for delete to authenticated
using (bucket_id = 'article-covers' and (storage.foldername(name))[1] = auth.uid()::text);