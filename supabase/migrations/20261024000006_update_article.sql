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

  -- แก้ได้เฉพาะ draft ของตัวเอง (slug ไม่เปลี่ยน)
  update public.articles a set
    category_id = v_cat, title = r.title, cover_path = r.cover_path,
    lang = r.lang, lang_source = r.lang_source, content = r.content,
    plain_text = r.plain_text, excerpt = r.excerpt,
    word_count = r.word_count, reading_minutes = r.reading_minutes,
    music_clip_id = r.music_clip_id, hook_start_ms = r.hook_start_ms, hook_end_ms = r.hook_end_ms,
    status = r.status, ownership_confirmed_at = r.ownership_confirmed_at,
    published_at = r.published_at, updated_at = now()
  from jsonb_populate_record(null::public.articles, p_article) r
  where a.id = p_id and a.author_id = v_uid and a.status = 'draft' and a.deleted_at is null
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

grant execute on function public.update_article(uuid, jsonb, text, text[], uuid) to authenticated;
notify pgrst, 'reload schema';