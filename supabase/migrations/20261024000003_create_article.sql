-- =====================================================================
-- create_article: สร้างบทความ + mood + หนังสือ ใน transaction เดียว (atomic)
-- แทนการ insert 3 ตารางจาก server action แล้ว rollback ด้วยการ delete เอง
--
-- SECURITY INVOKER (ค่าเริ่มต้น) → RLS/GRANT เดิมของตารางยังทำงาน เหมือนตอน insert ตรงๆ
-- author = auth.uid() เสมอ ไม่รับจาก client
-- ใช้ jsonb_populate_record เพื่อให้ Postgres แปลง type ของคอลัมน์ให้เอง (enum/timestamptz ฯลฯ)
-- unique ชน (slug) → โยน 23505 ออกไป ให้ action สุ่ม slug ใหม่แล้วเรียกซ้ำ (แต่ละครั้ง rollback สะอาด)
-- =====================================================================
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
    word_count, reading_minutes, music_clip_id, visibility, status, ownership_confirmed_at, published_at)
  select
    v_uid, v_cat, r.slug, r.title, r.cover_path, r.lang, r.lang_source, r.content, r.plain_text, r.excerpt,
    r.word_count, r.reading_minutes, r.music_clip_id, r.visibility, r.status, r.ownership_confirmed_at, r.published_at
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

revoke execute on function public.create_article(jsonb, text, text[], uuid) from public, anon;
grant  execute on function public.create_article(jsonb, text, text[], uuid) to authenticated;

-- ลบตัวเก่า (signature ต่างกัน ถ้าไม่ลบจะกลายเป็น overload สองตัวแล้ว PostgREST สับสน)
drop function if exists public.admin_approve_suggestion_hooks(uuid, jsonb, smallint[]);

create or replace function public.admin_approve_suggestion_hooks(
  p_id uuid,
  p_hooks jsonb,
  p_mood_ids smallint[],
  p_title text default null,
  p_artist text default null
) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_first jsonb; v_clip uuid; v_track uuid; h record;
  v_start int; v_end int;
begin
  if not public.is_moderator() then raise exception 'forbidden' using errcode = '42501'; end if;
  if jsonb_typeof(p_hooks) <> 'array' or jsonb_array_length(p_hooks) not between 1 and 10 then
    raise exception 'invalid hook range';
  end if;

  v_first := p_hooks -> 0;
  v_clip := public._approve_suggestion(
    p_id, (v_first->>'start')::int, (v_first->>'end')::int, v_first->>'label', p_mood_ids, auth.uid());

  select track_id into v_track from public.music_clips where id = v_clip;

  -- ตั้งชื่อเพลง/ศิลปินที่ admin ตรวจแล้ว (ถ้าเว้นว่างจะคงค่าเดิมไว้)
  update public.music_tracks
     set title  = coalesce(nullif(trim(p_title), ''), title),
         artist = coalesce(nullif(trim(p_artist), ''), artist)
   where id = v_track;

  for h in select value, ordinality from jsonb_array_elements(p_hooks) with ordinality where ordinality > 1 loop
    v_start := (h.value->>'start')::int;
    v_end   := (h.value->>'end')::int;
    if v_end <= v_start or v_end - v_start > 120000 or v_start < 0 then
      raise exception 'invalid hook range';
    end if;
    insert into public.music_clips(track_id, created_by, start_ms, end_ms, label, is_default)
    values (v_track, auth.uid(), v_start, v_end,
            nullif(left(coalesce(h.value->>'label', ''), 40), ''), false);
  end loop;

  return v_track;
end $$;

revoke execute on function public.admin_approve_suggestion_hooks(uuid, jsonb, smallint[], text, text) from public, anon;
grant  execute on function public.admin_approve_suggestion_hooks(uuid, jsonb, smallint[], text, text) to authenticated;

-- ให้ PostgREST โหลด schema ใหม่ทันที
notify pgrst, 'reload schema';