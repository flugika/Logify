-- Index สำหรับ query ที่ใช้บ่อย (ฟีดหน้าแรก, หน้า profile, แท็บ following)
-- ใช้ชื่อ + IF NOT EXISTS: ถ้ามี index ลักษณะเดียวกันอยู่แล้วก็ไม่พัง (แต่อาจซ้ำซ้อน ลองดู \di ก่อน apply)

-- ฟีด "latest" และฐานของ trending: เฉพาะเรื่องที่เผยแพร่และเปิดสาธารณะ
create index if not exists articles_feed_idx
  on public.articles (published_at desc)
  where status = 'published' and visibility = 'public' and deleted_at is null;

-- ฟีดกรองตามหมวด
create index if not exists articles_feed_category_idx
  on public.articles (category_id, published_at desc)
  where status = 'published' and visibility = 'public' and deleted_at is null;

-- หน้า profile / แท็บ following / drafts ของผู้เขียน
create index if not exists articles_author_idx
  on public.articles (author_id, published_at desc)
  where deleted_at is null;

-- แท็บ following
create index if not exists follows_follower_idx
  on public.follows (follower_id);

-- กรองตาม mood
create index if not exists article_moods_mood_idx
  on public.article_moods (mood_id);
