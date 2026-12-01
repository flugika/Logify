-- สถิติการแชร์/ดาวน์โหลดการ์ดบทความ (นับคนจริง ไม่นับกดซ้ำ)
-- กติกา: 1 คน × 1 บทความ × 1 การกระทำ × 1 วัน(UTC) = นับครั้งเดียว
-- ปรับเป็น "ตลอดชีพ" ได้โดยเอา day ออกจาก unique ด้านล่าง
--   link       = คัดลอก/แชร์ลิงก์
--   card_share = แชร์รูปการ์ดผ่านเมนูแชร์ของเครื่อง
--   download   = ดาวน์โหลดรูปการ์ด

create table public.share_events (
  id bigint generated always as identity primary key,
  article_id uuid not null references public.articles(id) on delete cascade,
  actor_key text not null check (char_length(actor_key) between 3 and 80),
  user_id uuid references public.users(id) on delete set null,
  action text not null check (action in ('link', 'card_share', 'download')),
  day date not null default ((now() at time zone 'utc')::date),
  meta jsonb not null default '{}'::jsonb check (pg_column_size(meta) <= 512),
  created_at timestamptz not null default now(),
  unique (article_id, actor_key, action, day)
);
create index share_events_article_idx on public.share_events (article_id, action, day);

alter table public.share_events enable row level security;
revoke all on public.share_events from anon, authenticated;
grant select on public.share_events to authenticated;
-- เจ้าของบทความอ่านสถิติของบทความตัวเองได้ (เขียนผ่าน record_share เท่านั้น)
create policy share_events_author_read on public.share_events for select
  using (exists (select 1 from public.articles a where a.id = article_id and a.author_id = auth.uid()));

create view public.article_share_totals with (security_invoker = true) as
  select article_id, action, count(*) as events, count(distinct actor_key) as people
  from public.share_events group by article_id, action;
grant select on public.article_share_totals to authenticated;

create or replace function public.record_share(
  p_article_id uuid, p_action text, p_actor text, p_meta jsonb default '{}'::jsonb
) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_actor text;
  v_rows int;
begin
  if p_action not in ('link', 'card_share', 'download') then return false; end if;

  -- ล็อกอินแล้ว: ใช้ id จริงเสมอ (ไม่เชื่อค่าจากผู้เรียก); ไม่ล็อกอิน: ห้ามอ้างเป็น user
  if v_uid is not null then
    v_actor := 'u:' || v_uid::text;
  else
    if p_actor is null or p_actor !~ '^a:[0-9a-f]{16,64}$' then return false; end if;
    v_actor := p_actor;
    -- เพดานกันปั่นยอดด้วยตัวตนปลอม: ผู้ไม่ล็อกอินนับได้ไม่เกิน 300 ครั้ง/การกระทำ/บทความ/วัน
    if (select count(*) from share_events
        where article_id = p_article_id and action = p_action
          and day = (now() at time zone 'utc')::date and user_id is null) >= 300 then
      return false;
    end if;
  end if;

  if not exists (select 1 from articles
                 where id = p_article_id and status = 'published' and visibility = 'public' and deleted_at is null) then
    return false;
  end if;

  insert into share_events (article_id, actor_key, user_id, action, meta)
  values (p_article_id, v_actor, v_uid, p_action,
          case when jsonb_typeof(p_meta) = 'object' then p_meta else '{}'::jsonb end)
  on conflict do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then return false; end if; -- ซ้ำ = ไม่นับ

  -- ยอดรวมที่แสดงในระบบเดิม: นับเฉพาะการแชร์ (ดาวน์โหลดไม่รวม)
  -- ⚠️ ถ้ามี trigger/job อื่นอัปเดต share_count อยู่แล้ว ให้ลบบรรทัดนี้ เพื่อไม่ให้นับซ้ำ
  if p_action in ('link', 'card_share') then
    update articles set share_count = share_count + 1 where id = p_article_id;
  end if;
  return true;
end $$;
revoke all on function public.record_share(uuid, text, text, jsonb) from public;
grant execute on function public.record_share(uuid, text, text, jsonb) to anon, authenticated;
