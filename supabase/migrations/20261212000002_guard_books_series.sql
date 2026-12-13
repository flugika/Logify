create or replace function public.books_guard() returns trigger
language plpgsql set search_path = public, extensions as $$
begin
  if old.status = 'hidden' and new.status is distinct from old.status
     and auth.uid() is not null and not public.is_moderator() then
    raise exception 'status change not allowed' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger books_guard_t before update of status on public.books
  for each row execute function public.books_guard();

create or replace function public.series_guard() returns trigger
language plpgsql set search_path = public, extensions as $$
begin
  if old.deleted_at is not null and new.deleted_at is null
     and auth.uid() is not null and not public.is_moderator() then
    raise exception 'restore not allowed' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger series_guard_t before update of deleted_at on public.series
  for each row execute function public.series_guard();