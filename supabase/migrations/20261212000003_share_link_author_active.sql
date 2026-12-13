create or replace function public.resolve_share_link(p_code text, p_slug text)
returns table(query text, sig text)
language sql stable security definer set search_path to 'public' as $$
  select l.query, l.sig
  from share_links l join articles a on a.id = l.article_id
  where l.code = p_code and a.slug = p_slug
    and a.status = 'published' and a.visibility = 'public' and a.deleted_at is null
    and public._author_active(a.author_id)
$$;