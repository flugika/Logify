-- =====================================================================
-- Books: ราคา + ลิงก์ซื้อที่ตรวจโดเมน + หลายเล่มต่อบทความ (สูงสุด 3) + bucket ปก
-- รันซ้ำได้ (idempotent)
-- MVP2 (ระบบขายหนังสือ): ค่อยเพิ่มตาราง book_products / orders ภายหลัง
-- price_thb ใช้เป็นราคาอ้างอิงต่อได้เลย
-- =====================================================================

-- 1) ราคาอ้างอิงระดับหนังสือ -------------------------------------------
alter table public.books
  add column if not exists price_thb numeric(10,2)
  check (price_thb is null or (price_thb >= 0 and price_thb <= 100000));

grant insert (price_thb) on public.books to authenticated;
grant update (price_thb) on public.books to authenticated;

-- 2) รายชื่อโดเมนร้านที่อนุญาต (แก้ได้โดยไม่ต้อง deploy) ---------------
create table if not exists public.book_link_domains (
  domain     extensions.citext primary key
             check (domain::text ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$'),
  label      text not null check (char_length(label) between 1 and 30),
  kind       text not null default 'shop' check (kind in ('shop','ebook','marketplace','publisher')),
  sort_order smallint not null default 0,
  is_active  boolean not null default true
);
alter table public.book_link_domains enable row level security;
-- Supabase ให้สิทธิ์ตารางใหม่แก่ anon/authenticated โดยอัตโนมัติ จึงต้องถอนฝั่งเขียนเอง
revoke insert, update, delete, truncate on public.book_link_domains from anon, authenticated;
grant select on public.book_link_domains to anon, authenticated;
drop policy if exists book_link_domains_read on public.book_link_domains;
create policy book_link_domains_read on public.book_link_domains for select using (is_active);

insert into public.book_link_domains(domain, label, kind, sort_order) values
  ('meb.co.th',        'MEB',                'ebook',       1),
  ('ookbee.com',       'Ookbee',             'ebook',       2),
  ('naiin.com',        'นายอินทร์',           'shop',        3),
  ('se-ed.com',        'ซีเอ็ด',              'shop',        4),
  ('b2s.co.th',        'B2S',                'shop',        5),
  ('chulabook.com',    'ศูนย์หนังสือจุฬาฯ',   'shop',        6),
  ('asiabooks.com',    'Asia Books',         'shop',        7),
  ('kinokuniya.com',   'Kinokuniya',         'shop',        8),
  ('readawrite.com',   'ReadAWrite',         'ebook',       9),
  ('fictionlog.co',    'Fictionlog',         'ebook',      10),
  ('tunwalai.com',     'ธัญวลัย',             'ebook',      11),
  ('amarinbooks.com',  'อมรินทร์',            'publisher',  12),
  ('nanmeebooks.com',  'NanmeeBooks',        'publisher',  13),
  ('shopee.co.th',     'Shopee',             'marketplace',14),
  ('lazada.co.th',     'Lazada',             'marketplace',15),
  ('amazon.com',       'Amazon',             'marketplace',16),
  ('books.apple.com',  'Apple Books',        'ebook',      17),
  ('play.google.com',  'Google Play Books',  'ebook',      18),
  ('kobo.com',         'Kobo',               'ebook',      19)
on conflict (domain) do nothing;

-- 3) ตรวจ buy_links ทุกครั้งที่เขียน: https เท่านั้น, ไม่มี userinfo, โดเมนต้องอยู่ใน allowlist
create or replace function public.books_validate() returns trigger
language plpgsql set search_path = public, extensions as $$
declare l jsonb; v_url text; v_host text; v_label text;
begin
  if jsonb_typeof(new.buy_links) <> 'array' or jsonb_array_length(new.buy_links) > 5 then
    raise exception 'invalid_link' using errcode = '23514';
  end if;

  for l in select value from jsonb_array_elements(new.buy_links) loop
    if jsonb_typeof(l) <> 'object' then
      raise exception 'invalid_link' using errcode = '23514';
    end if;

    v_url   := lower(coalesce(l ->> 'url', ''));
    v_label := btrim(coalesce(l ->> 'label', ''));

    -- host ใช้ได้แค่ a-z 0-9 . - (ไม่มี '@' จึงกัน https://meb.co.th@evil.com)
    if char_length(v_url) > 500
       or v_url !~ '^https://[a-z0-9.-]+(:[0-9]{1,5})?([/?#][^[:space:]]*)?$'
       or char_length(v_label) not between 1 and 30 then
      raise exception 'invalid_link' using errcode = '23514';
    end if;

    if l ? 'price' and jsonb_typeof(l -> 'price') not in ('number', 'null') then
      raise exception 'invalid_link' using errcode = '23514';
    end if;
    if jsonb_typeof(l -> 'price') = 'number'
       and not ((l ->> 'price')::numeric between 0 and 100000) then
      raise exception 'invalid_link' using errcode = '23514';
    end if;

    v_host := substring(v_url from '^https://([a-z0-9.-]+)');
    if not exists (
      select 1 from public.book_link_domains d
       where d.is_active and (v_host = d.domain::text or v_host like '%.' || d.domain::text)
    ) then
      raise exception 'link_domain_not_allowed' using errcode = '23514', detail = v_host;
    end if;
  end loop;
  return new;
end $$;

drop trigger if exists books_validate_t on public.books;
create trigger books_validate_t before insert or update of buy_links on public.books
  for each row execute function public.books_validate();

-- 4) ขอเพิ่มร้าน: ผู้ใช้ส่งโดเมนเข้าคิว แอดมินอนุมัติ ------------------
create table if not exists public.book_domain_requests (
  id           uuid primary key default gen_random_uuid(),
  requested_by uuid not null default auth.uid() references public.users(id) on delete cascade,
  domain       text not null check (domain ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$'
                                    and char_length(domain) <= 100),
  url          text check (char_length(url) <= 500),
  note         text check (char_length(note) <= 200),
  status       text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at   timestamptz not null default now()
);
create unique index if not exists book_domain_requests_one_pending
  on public.book_domain_requests(requested_by, domain) where status = 'pending';

alter table public.book_domain_requests enable row level security;
revoke insert, update, delete, truncate on public.book_domain_requests from anon, authenticated;
grant select on public.book_domain_requests to authenticated;
grant insert (requested_by, domain, url, note) on public.book_domain_requests to authenticated;

drop policy if exists book_domain_requests_read   on public.book_domain_requests;
drop policy if exists book_domain_requests_insert on public.book_domain_requests;
create policy book_domain_requests_read on public.book_domain_requests for select
  using (requested_by = (select auth.uid()) or (select public.is_moderator()));
create policy book_domain_requests_insert on public.book_domain_requests for insert
  with check (requested_by = (select auth.uid()));

drop trigger if exists book_domain_requests_rl on public.book_domain_requests;
create trigger book_domain_requests_rl before insert on public.book_domain_requests
  for each row execute function public.trg_rate_limit('book_domain', 5, 3600);

create or replace function public.admin_approve_book_domain(p_request uuid, p_label text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare r public.book_domain_requests;
begin
  if not public.is_moderator() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into r from public.book_domain_requests where id = p_request and status = 'pending' for update;
  if not found then raise exception 'request_not_pending' using errcode = 'P0001'; end if;
  insert into public.book_link_domains(domain, label) values (r.domain, left(btrim(p_label), 30))
    on conflict (domain) do update set is_active = true;
  update public.book_domain_requests set status = 'approved' where id = p_request;
  perform public.log_moderation('book_domain.approve', 'book_domain', p_request, r.domain);
end $$;
revoke execute on function public.admin_approve_book_domain(uuid, text) from public, anon;
grant  execute on function public.admin_approve_book_domain(uuid, text) to authenticated;

-- 5) หลายเล่มต่อบทความ (สูงสุด 3) --------------------------------------
create or replace function public.article_books_limit() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if (select count(*) from public.article_books where article_id = new.article_id) >= 3 then
    raise exception 'too_many_books' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists article_books_limit_t on public.article_books;
create trigger article_books_limit_t before insert on public.article_books
  for each row execute function public.article_books_limit();

-- ตั้งชุดหนังสือของบทความทีเดียว (ลำดับใน array = position)
-- SECURITY INVOKER: RLS/GRANT เดิมของ article_books ยังคุมอยู่
create or replace function public.set_article_books(p_article uuid, p_book_ids uuid[])
returns void language plpgsql set search_path = public, extensions as $$
declare v_uid uuid := auth.uid(); v_ids uuid[];
begin
  if v_uid is null then raise exception 'unauthenticated' using errcode = '42501'; end if;
  if not exists (select 1 from public.articles where id = p_article and author_id = v_uid and deleted_at is null) then
    raise exception 'article_not_found';
  end if;

  select coalesce(array_agg(s.id order by s.ord), '{}') into v_ids from (
    select t.id, min(t.ord) as ord
      from unnest(coalesce(p_book_ids, '{}')) with ordinality as t(id, ord)
     group by t.id) s;

  if cardinality(v_ids) > 3 then raise exception 'too_many_books' using errcode = 'P0001'; end if;
  if (select count(*) from public.books where id = any (v_ids) and owner_id = v_uid and status = 'active')
       <> cardinality(v_ids) then
    raise exception 'book_not_found';
  end if;

  delete from public.article_books where article_id = p_article;
  insert into public.article_books(article_id, book_id, position)
  select p_article, t.id, (t.ord - 1)::smallint
    from unnest(v_ids) with ordinality as t(id, ord);
end $$;
revoke execute on function public.set_article_books(uuid, uuid[]) from public, anon;
grant  execute on function public.set_article_books(uuid, uuid[]) to authenticated;

-- 6) bucket ปกหนังสือ ({uid}/{hash}.webp) ------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('book-covers', 'book-covers', true, 2097152, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

drop policy if exists "book-covers public read"       on storage.objects;
drop policy if exists "book-covers insert own folder" on storage.objects;
drop policy if exists "book-covers update own"        on storage.objects;
drop policy if exists "book-covers delete own"        on storage.objects;

create policy "book-covers public read" on storage.objects for select
  using (bucket_id = 'book-covers');
create policy "book-covers insert own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'book-covers' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "book-covers update own" on storage.objects for update to authenticated
  using (bucket_id = 'book-covers' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "book-covers delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'book-covers' and (storage.foldername(name))[1] = auth.uid()::text);

notify pgrst, 'reload schema';
