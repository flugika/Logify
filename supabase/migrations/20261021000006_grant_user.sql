grant update (facebook_url, instagram_url, x_url, website_url, cover_path)
  on public.users to authenticated;

alter table public.users drop constraint if exists users_tagline_len;
alter table public.users drop constraint if exists users_tagline_check;
alter table public.users
  add constraint users_tagline_check check (char_length(tagline) <= 50) not valid;