-- can_add: a negative used-count must never grant access (limit 0 + used -1 returned true)
create or replace function public.can_add(p_key text, p_used integer)
returns boolean
language sql stable security definer set search_path = public, extensions
as $$
  select case when x.l = -1 then true else p_used >= 0 and p_used < x.l end
    from (select public.feature_limit(p_key) as l) x
$$;