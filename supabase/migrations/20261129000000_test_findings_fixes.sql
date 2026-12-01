-- Fixes for findings from the DB test batches (docs/test-findings.md)
--   F-B8-01  support_events: let the FK action "on delete set null" (actor_id) through the append-only trigger
--   F-B8-05  save_share_preset: btrim AFTER cutting to 24 chars (no trailing whitespace)
--   F-B8-06  purgeable_articles: deterministic order (oldest first)
-- save_share_preset / purgeable_articles are re-created from 20261116000004 / 20261113000001; if a later migration changed them, merge by hand.
begin;

-- ───── F-B8-01 ─────
-- Deleting an account fires "update support_events set actor_id = null" (FK ON DELETE SET NULL); the old trigger rejected it,
-- so any staff account that had ever acted on a ticket could not be deleted. Only that one transition is allowed now.
create or replace function public.support_events_immutable() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE'
     and old.actor_id is not null and new.actor_id is null
     and (to_jsonb(new) - 'actor_id') = (to_jsonb(old) - 'actor_id') then
    return new;
  end if;
  raise exception 'support_events is append-only' using errcode = '42501';
end $$;

-- ───── F-B8-05 ─────
create or replace function public.save_share_preset(p_name text, p_q text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_name text := btrim(left(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), 24));
  v_id uuid;
begin
  if v_uid is null or v_name = '' or p_q is null or char_length(p_q) > 700 or p_q !~ '^[A-Za-z0-9=&._%-]+$' then return null; end if;
  if coalesce((public.my_entitlements() -> 'features' -> 'share.presets' ->> 'enabled')::boolean, false) is not true then
    raise exception 'feature_required:share.presets';
  end if;
  update share_presets set q = p_q where user_id = v_uid and lower(name) = lower(v_name) returning id into v_id;
  if v_id is not null then return v_id; end if;
  if (select count(*) from share_presets where user_id = v_uid) >= 12 then raise exception 'preset_limit'; end if;
  insert into share_presets (user_id, name, q) values (v_uid, v_name, p_q) returning id into v_id;
  return v_id;
end $$;

-- ───── F-B8-06 ─────
create or replace function public.purgeable_articles(p_days integer default 30, p_limit integer default 100)
returns table (article_id uuid, paths text[])
language sql
security definer
set search_path = public
as $$
  with due as (
    select a.id, a.author_id, a.cover_path, a.content, a.deleted_at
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
  keep as (  -- only the owner's own paths, and not used by another article that is still live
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
   group by d.id, d.deleted_at
   order by d.deleted_at, d.id;
$$;

commit;
