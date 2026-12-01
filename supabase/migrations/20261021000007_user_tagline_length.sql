do $$
declare c text;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.users'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%tagline%'
  loop
    execute format('alter table public.users drop constraint %I', c);
  end loop;
end $$;

alter table public.users
  add constraint users_tagline_check
  check (char_length(tagline) <= 50) not valid;