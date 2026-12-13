-- DB-INT-10: users.links accepted any number of items of any size (10 000 items went through).
-- Adds two limits to users_validate_links(); everything else is identical to 20261212000005_users_media_no_traversal.sql:
--   * at most 10 links
--   * each link object at most 1000 characters as JSON text (url itself is still capped at 500 after the scheme)
create or replace function public.users_validate_links() returns trigger
language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare
  l jsonb;
  v_pre text := (select value from public.app_config where key = 'storage_public_base') || 'profile-images/';
  v_own text := v_pre || new.id::text || '/';
begin
  if jsonb_typeof(coalesce(new.links, '[]'::jsonb)) = 'array'
     and jsonb_array_length(coalesce(new.links, '[]'::jsonb)) > 10 then
    raise exception 'invalid_link' using errcode = '23514';
  end if;

  for l in select value from jsonb_array_elements(coalesce(new.links, '[]'::jsonb)) loop
    if jsonb_typeof(l) <> 'object' then raise exception 'invalid_link' using errcode = '23514'; end if;
    if char_length(l::text) > 1000 then raise exception 'invalid_link' using errcode = '23514'; end if;
    if l ? 'url' and (coalesce(l ->> 'url', '') !~* '^https?://[^[:space:]]+$'
                      or char_length(regexp_replace(l ->> 'url', '^https?://', '', 'i')) > 500) then
      raise exception 'invalid_link' using errcode = '23514';
    end if;
  end loop;

  if auth.uid() is not null then   -- ข้ามตอน handle_new_user / service_role
    if v_own is null and (new.avatar_path is not null or new.cover_path is not null) then
      raise exception 'invalid_media: config' using errcode = 'P0001';
    end if;
    if new.avatar_path is not null
       and (left(new.avatar_path, length(v_own)) <> v_own or new.avatar_path ~* '\.\.|%2e|\\') then
      raise exception 'invalid_media: avatar' using errcode = 'P0001';
    end if;
    if new.cover_path is not null
       and (left(new.cover_path, length(v_own)) <> v_own or new.cover_path ~* '\.\.|%2e|\\') then
      raise exception 'invalid_media: cover' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
