-- รอบ 2 (Plus): พรีเซ็ตสไตล์ของตัวเอง + ขยายเพดานความยาว query ของลิงก์สั้น (พื้นหลังจัดเอง/หลายช่วงทำให้ query ยาวขึ้น)

------------------------------------------------------------------
-- 1) share_links: query ยาวได้ถึง 700 ตัวอักษร
------------------------------------------------------------------
alter table public.share_links drop constraint if exists share_links_query_check;
alter table public.share_links add constraint share_links_query_check check (char_length(query) <= 700);

create or replace function public.create_share_link(
  p_article_id uuid, p_query text, p_actor text, p_sig text default null
) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_actor text;
  v_code text;
begin
  if p_query is null or char_length(p_query) > 700 or p_query !~ '^[A-Za-z0-9=&._%-]+$' then return null; end if;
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

------------------------------------------------------------------
-- 2) share_presets: สไตล์ที่บันทึกไว้ (ไม่รวมท่อนที่เลือก) คนละไม่เกิน 12 อัน
------------------------------------------------------------------
create table public.share_presets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 24),
  q text not null check (char_length(q) <= 700 and q ~ '^[A-Za-z0-9=&._%-]+$'),
  created_at timestamptz not null default now()
);
create index share_presets_user on public.share_presets (user_id, created_at);

alter table public.share_presets enable row level security;
-- อ่านได้เฉพาะของตัวเอง; เขียน/ลบผ่านฟังก์ชันด้านล่างเท่านั้น
create policy share_presets_read_own on public.share_presets for select to authenticated using (user_id = auth.uid());
revoke all on public.share_presets from anon, authenticated;
grant select on public.share_presets to authenticated;

create or replace function public.save_share_preset(p_name text, p_q text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_name text := left(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), 24);
  v_id uuid;
begin
  if v_uid is null or v_name = '' or p_q is null or char_length(p_q) > 700 or p_q !~ '^[A-Za-z0-9=&._%-]+$' then return null; end if;
  -- ชื่อซ้ำ = อัปเดตของเดิม (ไม่นับเป็นอันใหม่)
  update share_presets set q = p_q where user_id = v_uid and lower(name) = lower(v_name) returning id into v_id;
  if v_id is not null then return v_id; end if;
  if (select count(*) from share_presets where user_id = v_uid) >= 12 then raise exception 'preset_limit'; end if;
  insert into share_presets (user_id, name, q) values (v_uid, v_name, p_q) returning id into v_id;
  return v_id;
end $$;
revoke all on function public.save_share_preset(text, text) from public;
grant execute on function public.save_share_preset(text, text) to authenticated;

create or replace function public.delete_share_preset(p_id uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  delete from share_presets where id = p_id and user_id = auth.uid();
  return found;
end $$;
revoke all on function public.delete_share_preset(uuid) from public;
grant execute on function public.delete_share_preset(uuid) to authenticated;
