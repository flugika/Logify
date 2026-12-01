-- แก้สิทธิ์ column, slug (รองรับภาษาไทย), และ RPC create/update_article
-- หมายเหตุ: ไม่ใช้ table-wide grant บน articles/article_moods เพราะจะเปิดให้ผู้ใช้แก้
-- like_count, save_count, needs_review, valence, ... เองได้ (RLS ตรวจแค่ author_id)

-- 1) column grants เฉพาะ column ใหม่ที่ RPC (security invoker) เขียน (idempotent)
grant insert (lang_source, hook_start_ms, hook_end_ms) on public.articles to authenticated;
grant update (lang_source, hook_start_ms, hook_end_ms) on public.articles to authenticated;
-- published_at / updated_at ไม่ grant: trigger articles_guard ตั้งให้เอง ผู้ใช้เลื่อนวันที่ขึ้น feed ไม่ได้

-- 2) slug: allow-list (ไทย + a-z + 0-9 คั่นด้วยขีดเดี่ยว) กัน ".", "..", อักขระควบคุม ฯลฯ
alter table public.articles drop constraint if exists articles_slug_check;
alter table public.articles add constraint articles_slug_check check (
  char_length(slug) between 1 and 80
  and slug ~ '^[a-z0-9\u0E00-\u0E7F]+(-[a-z0-9\u0E00-\u0E7F]+)*$'
  and slug = normalize(slug, NFC)
);

-- getArticle ค้นด้วย slug อย่างเดียว (maybeSingle) จึงต้องไม่ซ้ำข้ามผู้เขียน
create unique index if not exists articles_slug_key on public.articles(slug);

-- 3) create_article: ไม่ส่ง published_at (trigger ตั้งเมื่อ status = published)
create or replace function public.create_article(
  p_article jsonb, p_category_slug text, p_mood_slugs text[], p_book_id uuid
) returns uuid
language plpgsql
set search_path to 'public', 'extensions'
as $function$
declare
  v_uid uuid := auth.uid();
  v_cat int;
  v_id  uuid;
begin
  if v_uid is null then raise exception 'unauthenticated' using errcode = '42501'; end if;

  select id into v_cat from public.categories where slug = p_category_slug;
  if v_cat is null then raise exception 'category_not_found'; end if;

  if p_book_id is not null
     and not exists (select 1 from public.books where id = p_book_id and owner_id = v_uid) then
    raise exception 'book_not_found';
  end if;

  insert into public.articles(
    author_id, category_id, slug, title, cover_path, lang, lang_source, content, plain_text, excerpt,
    word_count, reading_minutes, music_clip_id, hook_start_ms, hook_end_ms,
    visibility, status, ownership_confirmed_at)
  select
    v_uid, v_cat, r.slug, r.title, r.cover_path, r.lang, r.lang_source, r.content, r.plain_text, r.excerpt,
    r.word_count, r.reading_minutes, r.music_clip_id, r.hook_start_ms, r.hook_end_ms,
    r.visibility, r.status, r.ownership_confirmed_at
  from jsonb_populate_record(null::public.articles, p_article) r
  returning id into v_id;

  insert into public.article_moods(article_id, mood_id, role, weight)
  select v_id, m.id,
         (case when m.rn = 1 then 'primary' else 'secondary' end)::public.mood_role,
         case when m.rn = 1 then 1 else 0.6 end
  from (
    select mo.id, row_number() over (order by min(s.ord)) as rn
    from unnest(coalesce(p_mood_slugs, '{}')) with ordinality as s(slug, ord)
    join public.moods mo on mo.slug = s.slug
    group by mo.id
  ) m
  where m.rn <= 3;

  if p_book_id is not null then
    insert into public.article_books(article_id, book_id, position) values (v_id, p_book_id, 0);
  end if;

  return v_id;
end $function$;

-- 4) update_article: รองรับ draft และ published ของตัวเอง ไม่แตะ published_at/updated_at
create or replace function public.update_article(
  p_id uuid, p_article jsonb, p_category_slug text, p_mood_slugs text[], p_book_id uuid
) returns text
language plpgsql
set search_path to 'public', 'extensions'
as $function$
declare
  v_uid  uuid := auth.uid();
  v_cat  int;
  v_slug text;
begin
  if v_uid is null then raise exception 'unauthenticated' using errcode = '42501'; end if;

  select id into v_cat from public.categories where slug = p_category_slug;
  if v_cat is null then raise exception 'category_not_found'; end if;

  if p_book_id is not null
     and not exists (select 1 from public.books where id = p_book_id and owner_id = v_uid) then
    raise exception 'book_not_found';
  end if;

  -- ถ้าเผยแพร่แล้วคง status เดิม (ไม่ย้อนเป็น draft); draft -> published ให้ trigger ตั้ง published_at
  update public.articles a set
    category_id = v_cat, title = r.title, cover_path = r.cover_path,
    lang = r.lang, lang_source = r.lang_source, content = r.content,
    plain_text = r.plain_text, excerpt = r.excerpt,
    word_count = r.word_count, reading_minutes = r.reading_minutes,
    music_clip_id = r.music_clip_id, hook_start_ms = r.hook_start_ms, hook_end_ms = r.hook_end_ms,
    status = case when a.status = 'published' then a.status else r.status end,
    ownership_confirmed_at = r.ownership_confirmed_at
  from jsonb_populate_record(null::public.articles, p_article) r
  where a.id = p_id and a.author_id = v_uid
    and a.status in ('draft', 'published') and a.deleted_at is null
  returning a.slug into v_slug;

  if v_slug is null then raise exception 'article_not_found'; end if;

  delete from public.article_moods where article_id = p_id;
  insert into public.article_moods(article_id, mood_id, role, weight)
  select p_id, m.id,
         (case when m.rn = 1 then 'primary' else 'secondary' end)::public.mood_role,
         case when m.rn = 1 then 1 else 0.6 end
  from (
    select mo.id, row_number() over (order by min(s.ord)) as rn
    from unnest(coalesce(p_mood_slugs, '{}')) with ordinality as s(slug, ord)
    join public.moods mo on mo.slug = s.slug
    group by mo.id
  ) m
  where m.rn <= 3;

  delete from public.article_books where article_id = p_id;
  if p_book_id is not null then
    insert into public.article_books(article_id, book_id, position) values (p_id, p_book_id, 0);
  end if;

  return v_slug;
end $function$;

revoke execute on function public.create_article(jsonb, text, text[], uuid) from public, anon;
revoke execute on function public.update_article(uuid, jsonb, text, text[], uuid) from public, anon;
grant execute on function public.create_article(jsonb, text, text[], uuid) to authenticated;
grant execute on function public.update_article(uuid, jsonb, text, text[], uuid) to authenticated;

notify pgrst, 'reload schema';
