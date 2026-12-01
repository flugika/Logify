create or replace function public.purgeable_articles(p_days integer default 30, p_limit integer default 100)
returns table (article_id uuid, paths text[])
language sql
security definer
set search_path = public
as $$
  with due as (
    select a.id, a.author_id, a.cover_path, a.content
      from public.articles a
     where a.deleted_at is not null
       and a.deleted_at < now() - make_interval(days => p_days)
     order by a.deleted_at
     limit p_limit
  ),
  urls as (
    select d.id, d.cover_path as url from due d where d.cover_path is not null
    union
    select d.id, (jsonb_path_query(d.content, '$.** ? (@.type == "figure").attrs.src') #>> '{}')
      from due d
  ),
  rel as (
    select u.id,
           regexp_replace(u.url, '^.*/storage/v1/object/public/article-covers/', '') as path
      from urls u
     where u.url like '%/storage/v1/object/public/article-covers/%'
  ),
  keep as (  -- เฉพาะ path ของเจ้าของเอง และไม่มีบทความอื่นที่ยังไม่ถูกลบใช้ซ้ำ
    select r.id, r.path
      from rel r
      join due d on d.id = r.id
     where r.path like d.author_id::text || '/%'
       and not exists (
         select 1 from public.articles o
          where o.id <> r.id
            and o.deleted_at is null
            and (strpos(coalesce(o.cover_path, ''), r.path) > 0
                 or strpos(o.content::text, r.path) > 0)
       )
  )
  select d.id, coalesce(array_agg(distinct k.path) filter (where k.path is not null), '{}')
    from due d
    left join keep k on k.id = d.id
   group by d.id;
$$;

create or replace function public.hard_delete_articles(p_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare v_ids uuid[]; v_n integer;
begin
  -- กันเรียกผิด: ลบเฉพาะที่ soft delete แล้วเท่านั้น
  select coalesce(array_agg(id), '{}') into v_ids
    from public.articles where id = any(p_ids) and deleted_at is not null;

  delete from public.likes               where article_id = any(v_ids);
  delete from public.saves               where article_id = any(v_ids);
  delete from public.article_books       where article_id = any(v_ids);
  delete from public.article_moods       where article_id = any(v_ids);
  delete from public.article_trend       where article_id = any(v_ids);
  delete from public.article_daily_stats where article_id = any(v_ids);
  update public.events set article_id = null where article_id = any(v_ids);
  delete from public.reports where target_type = 'article' and target_id = any(v_ids);

  delete from public.articles where id = any(v_ids);
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke all on function public.purgeable_articles(integer, integer) from public, anon, authenticated;
revoke all on function public.hard_delete_articles(uuid[])          from public, anon, authenticated;
grant execute on function public.purgeable_articles(integer, integer) to service_role;
grant execute on function public.hard_delete_articles(uuid[])          to service_role;