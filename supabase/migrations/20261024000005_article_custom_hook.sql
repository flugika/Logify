-- ช่วง hook เฉพาะบทความ: เก็บที่ articles เอง ไม่แตะ music_clips (ฮุคของแอดมินไม่เปลี่ยน)
alter table public.articles
  add column if not exists hook_start_ms integer,
  add column if not exists hook_end_ms   integer;

alter table public.articles
  add constraint articles_hook_range_chk check (
    (hook_start_ms is null and hook_end_ms is null)
    or (hook_start_ms >= 0 and hook_end_ms - hook_start_ms between 3000 and 120000)
  );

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
    visibility, status, ownership_confirmed_at, published_at)
  select
    v_uid, v_cat, r.slug, r.title, r.cover_path, r.lang, r.lang_source, r.content, r.plain_text, r.excerpt,
    r.word_count, r.reading_minutes, r.music_clip_id, r.hook_start_ms, r.hook_end_ms,
    r.visibility, r.status, r.ownership_confirmed_at, r.published_at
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

notify pgrst, 'reload schema';
