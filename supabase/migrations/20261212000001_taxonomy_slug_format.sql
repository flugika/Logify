-- slug ของ category/mood ต้องตรงกับที่ saveArticle ตรวจ (SLUG_RE ใน articles/lib/actions.ts)
-- แก้ที่นี่ต้องแก้ regex ฝั่งโค้ดให้ตรงกันเสมอ
-- รันซ้ำได้: ลบ constraint เดิมก่อน

alter table public.categories drop constraint if exists categories_slug_fmt;
alter table public.moods      drop constraint if exists moods_slug_fmt;

alter table public.categories
  add constraint categories_slug_fmt check (slug ~* '^[a-z0-9-]{1,64}$');
alter table public.moods
  add constraint moods_slug_fmt check (slug ~* '^[a-z0-9-]{1,64}$');