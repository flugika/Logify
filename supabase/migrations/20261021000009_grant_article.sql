grant insert, update, delete on public.articles to authenticated;
grant insert, update, delete on public.article_moods to authenticated;

alter table public.articles drop constraint articles_slug_check;

alter table public.articles add constraint articles_slug_check check (
  char_length(slug) between 1 and 80
  and slug !~ '[[:space:][:cntrl:]/\\?#%&=+"''<>]'   -- ห้ามอักขระอันตราย/ช่องว่าง/คุมการแสดงผล
  and slug !~ '^-|-$|--'                              -- ห้ามขีดหัว ท้าย หรือซ้อน
  and slug = lower(slug)
);