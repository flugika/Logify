-- ทำให้ article_moods / article_books เขียนได้ผ่าน RPC (security invoker) แน่นอน
-- รันซ้ำได้: drop policy if exists แล้วสร้างใหม่

-- ---------- article_moods ----------
alter table public.article_moods enable row level security;

grant select on public.article_moods to anon, authenticated;
grant insert (article_id, mood_id, source, role, weight) on public.article_moods to authenticated;
grant delete on public.article_moods to authenticated;

drop policy if exists article_moods_read   on public.article_moods;
drop policy if exists article_moods_insert on public.article_moods;
drop policy if exists article_moods_delete on public.article_moods;

-- อ่านได้เมื่อมองเห็นบทความนั้น (RLS ของ articles กรองให้)
create policy article_moods_read on public.article_moods for select
  using (exists (select 1 from public.articles a where a.id = article_id));

-- ผู้เขียนเขียนได้เฉพาะ source = 'owner' ของบทความตัวเอง (ai/admin ผ่าน service role)
create policy article_moods_insert on public.article_moods for insert with check (
  source = 'owner'
  and exists (select 1 from public.articles a where a.id = article_id and a.author_id = (select auth.uid())));

create policy article_moods_delete on public.article_moods for delete using (
  source = 'owner'
  and exists (select 1 from public.articles a where a.id = article_id and a.author_id = (select auth.uid())));

-- ---------- article_books ----------
alter table public.article_books enable row level security;

grant select on public.article_books to anon, authenticated;
grant insert, update, delete on public.article_books to authenticated;

drop policy if exists article_books_read   on public.article_books;
drop policy if exists article_books_write  on public.article_books;
drop policy if exists article_books_update on public.article_books;
drop policy if exists article_books_delete on public.article_books;

create policy article_books_read on public.article_books for select
  using (exists (select 1 from public.articles a where a.id = article_id));

create policy article_books_write on public.article_books for insert with check (
  exists (select 1 from public.articles a where a.id = article_id and a.author_id = (select auth.uid()))
  and exists (select 1 from public.books b where b.id = book_id and b.owner_id = (select auth.uid())));

create policy article_books_update on public.article_books for update
  using (exists (select 1 from public.articles a where a.id = article_id and a.author_id = (select auth.uid())));

create policy article_books_delete on public.article_books for delete
  using (exists (select 1 from public.articles a where a.id = article_id and a.author_id = (select auth.uid())));

notify pgrst, 'reload schema';
