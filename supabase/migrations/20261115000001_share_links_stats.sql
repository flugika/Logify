-- ลิงก์แชร์แบบสั้น (?c=xxxxxxxx) + สถิติการแชร์สำหรับผู้เขียน

------------------------------------------------------------------
-- 1) share_links: จำตัวเลือกการ์ดของลิงก์ที่แชร์ (ท่อนที่เลือก สไตล์ ฯลฯ)
------------------------------------------------------------------
create table public.share_links (
  code text primary key check (code ~ '^[0-9a-f]{8}$'),
  article_id uuid not null references public.articles(id) on delete cascade,
  query text not null check (char_length(query) <= 400),
  -- ลายเซ็น HMAC ที่ออกโดยเซิร์ฟเวอร์เฉพาะผู้มีสิทธิ์ Plus (พื้นหลังสีเอง); ไม่มี = ใช้ไม่ได้
  sig text check (sig is null or sig ~ '^[0-9a-f]{24}$'),
  created_by uuid references public.users(id) on delete set null,
  actor_key text not null,
  created_at timestamptz not null default now()
);
-- ตัวเลือกเดิม + ลายเซ็นเดิม = ลิงก์เดิม (กดคัดลอกซ้ำไม่สร้างลิงก์ใหม่)
create unique index share_links_dedupe on public.share_links (article_id, query, coalesce(sig, ''));
create index share_links_article_day on public.share_links (article_id, created_at);

alter table public.share_links enable row level security;
revoke all on public.share_links from anon, authenticated;

-- สร้าง/ขอลิงก์เดิม คืนรหัสสั้น (null = ถูกจำกัดหรือบทความไม่เปิดสาธารณะ)
create or replace function public.create_share_link(
  p_article_id uuid, p_query text, p_actor text, p_sig text default null
) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_actor text;
  v_code text;
begin
  if p_query is null or char_length(p_query) > 400 or p_query !~ '^[A-Za-z0-9=&._%-]+$' then return null; end if;
  if p_sig is not null and p_sig !~ '^[0-9a-f]{24}$' then p_sig := null; end if;

  if v_uid is not null then v_actor := 'u:' || v_uid::text;
  elsif p_actor ~ '^a:[0-9a-f]{16,64}$' then v_actor := p_actor;
  else return null; end if;

  if not exists (select 1 from articles
                 where id = p_article_id and status = 'published' and visibility = 'public' and deleted_at is null) then
    return null;
  end if;

  select code into v_code from share_links
   where article_id = p_article_id and query = p_query and coalesce(sig, '') = coalesce(p_sig, '');
  if v_code is not null then return v_code; end if;

  -- เพดานกันสแปม: ต่อคน 60 ลิงก์/วัน, ต่อบทความ 300 ลิงก์/วัน
  if (select count(*) from share_links where actor_key = v_actor and created_at > now() - interval '1 day') >= 60 then return null; end if;
  if (select count(*) from share_links where article_id = p_article_id and created_at > now() - interval '1 day') >= 300 then return null; end if;

  for i in 1..6 loop
    v_code := substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
    begin
      insert into share_links (code, article_id, query, sig, created_by, actor_key)
      values (v_code, p_article_id, p_query, p_sig, v_uid, v_actor);
      return v_code;
    exception when unique_violation then
      select code into v_code from share_links
       where article_id = p_article_id and query = p_query and coalesce(sig, '') = coalesce(p_sig, '');
      if v_code is not null then return v_code; end if;
    end;
  end loop;
  return null;
end $$;
revoke all on function public.create_share_link(uuid, text, text, text) from public;
grant execute on function public.create_share_link(uuid, text, text, text) to anon, authenticated;

-- เปิดลิงก์: ต้องตรงกับบทความ (slug) และบทความยังเปิดสาธารณะ
create or replace function public.resolve_share_link(p_code text, p_slug text)
returns table (query text, sig text)
language sql stable security definer set search_path = public as $$
  select l.query, l.sig
  from share_links l join articles a on a.id = l.article_id
  where l.code = p_code and a.slug = p_slug
    and a.status = 'published' and a.visibility = 'public' and a.deleted_at is null
$$;
revoke all on function public.resolve_share_link(text, text) from public;
grant execute on function public.resolve_share_link(text, text) to anon, authenticated;

------------------------------------------------------------------
-- 2) สถิติสำหรับผู้เขียน: ยอดรวม (ครั้ง/คนไม่ซ้ำ) + 14 วันล่าสุด (นับ "คน-วัน" ตามกติกาไม่นับซ้ำ)
------------------------------------------------------------------
create or replace function public.share_stats(p_article_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not exists (select 1 from articles where id = p_article_id and author_id = auth.uid()) then
    return null;
  end if;
  return jsonb_build_object(
    'totals', coalesce((
      select jsonb_object_agg(action, jsonb_build_object('events', events, 'people', people))
      from (select action, count(*) as events, count(distinct actor_key) as people
            from share_events where article_id = p_article_id group by action) t
    ), '{}'::jsonb),
    'days', (
      select jsonb_agg(jsonb_build_object('day', d::date,
               'link', coalesce(c.link, 0), 'card_share', coalesce(c.card_share, 0), 'download', coalesce(c.download, 0))
             order by d)
      from generate_series((now() at time zone 'utc')::date - 13, (now() at time zone 'utc')::date, interval '1 day') d
      left join (
        select day,
               count(*) filter (where action = 'link') as link,
               count(*) filter (where action = 'card_share') as card_share,
               count(*) filter (where action = 'download') as download
        from share_events where article_id = p_article_id group by day
      ) c on c.day = d::date
    )
  );
end $$;
revoke all on function public.share_stats(uuid) from public;
grant execute on function public.share_stats(uuid) to authenticated;
