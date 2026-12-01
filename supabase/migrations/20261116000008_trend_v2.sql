-- trend v2: คะแนนจากพฤติกรรมจริงในช่วง 7 วันล่าสุด, decay ที่เวลาของแต่ละ event (ครึ่งชีวิต 48 ชม.)
--
-- สัญญาณ (น้ำหนักเริ่มต้น ปรับได้ในฟังก์ชัน)
--   view  1  จาก article_views.first_at          (guest x0.5)
--   read  2  จาก article_views completed=true     (guest x0.5)  เวลา = updated_at
--   like  3  จาก likes.created_at
--   save  4  จาก saves.created_at
--   share 5  จาก share_events link/card_share     (guest x0.5)  ไม่รวม download
-- like/save/share ของผู้เขียนเองไม่นับ (view ถูกกันใน record_view อยู่แล้ว)
-- cold start: เรื่องที่เพิ่งเผยแพร่ใน 12 ชม.แรกได้โบนัสสูงสุด 3 คะแนน ลดลงเป็น 0 เมื่อครบ 12 ชม.
-- ตาราง events ว่างและไม่ถูกใช้ในสูตรนี้อีกต่อไป

-- ───────────── index สำหรับกวาดช่วงเวลา ─────────────
create index if not exists article_views_first_at_idx
  on public.article_views (first_at);
create index if not exists article_views_read_at_idx
  on public.article_views (updated_at) where completed;
create index if not exists share_events_created_idx
  on public.share_events (created_at);
create index if not exists likes_created_idx
  on public.likes (created_at);
create index if not exists saves_created_idx
  on public.saves (created_at);

-- ───────────── คำนวณ trend ─────────────
create or replace function public.refresh_trending() returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_now      timestamptz := now();
  v_since    timestamptz := now() - interval '7 days';
  v_half_h   constant double precision := 48;   -- ครึ่งชีวิต (ชั่วโมง)
  v_cold_h   constant double precision := 12;   -- ช่วงโบนัสเรื่องใหม่ (ชั่วโมง)
  v_cold_max constant double precision := 3;    -- โบนัสสูงสุด
begin
  with
  sig as (
    select v.article_id, v.first_at as at,
           1.0 * case when v.actor_key like 'a:%' then 0.5 else 1 end as w
      from article_views v
     where v.first_at > v_since
    union all
    select v.article_id, v.updated_at,
           2.0 * case when v.actor_key like 'a:%' then 0.5 else 1 end
      from article_views v
     where v.completed and v.updated_at > v_since
    union all
    select l.article_id, l.created_at, 3.0
      from likes l join articles a on a.id = l.article_id
     where l.created_at > v_since and l.user_id <> a.author_id
    union all
    select s.article_id, s.created_at, 4.0
      from saves s join articles a on a.id = s.article_id
     where s.created_at > v_since and s.user_id <> a.author_id
    union all
    select e.article_id, e.created_at,
           5.0 * case when e.user_id is null then 0.5 else 1 end
      from share_events e join articles a on a.id = e.article_id
     where e.created_at > v_since
       and e.action in ('link', 'card_share')
       and (e.user_id is null or e.user_id <> a.author_id)
  ),
  scored as (
    select article_id,
           sum(w * power(0.5, extract(epoch from v_now - at) / 3600.0 / v_half_h)) as raw
      from sig
     group by article_id
  ),
  live as (
    select id, published_at
      from articles
     where status = 'published' and visibility = 'public' and deleted_at is null
       and published_at is not null
  ),
  final as (
    select l.id as article_id,
           coalesce(sc.raw, 0)
           + case when l.published_at > v_now - make_interval(hours => v_cold_h::int)
                  then v_cold_max * (1 - extract(epoch from v_now - l.published_at) / 3600.0 / v_cold_h)
                  else 0 end as score
      from live l
      left join scored sc on sc.article_id = l.id
  )
  insert into article_trend (article_id, score, computed_at)
  select article_id, score, v_now
    from final
   where score > 0.01
  on conflict (article_id) do update
    set score = excluded.score, computed_at = excluded.computed_at;

  -- แถวที่ไม่ถูกคำนวณรอบนี้ (หมดแรง / ถูกลบ / ไม่เปิดสาธารณะ) ออกจากตาราง
  delete from article_trend where computed_at < v_now;
end $$;

revoke all on function public.refresh_trending() from public, anon, authenticated;

-- ───────────── pg_cron: ทุก 10 นาที (แทนงานเดิมที่รันทุก 15 นาที) ─────────────
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'refresh-trending') then
      perform cron.unschedule('refresh-trending');
    end if;
    perform cron.schedule('refresh-trending', '*/10 * * * *', 'select public.refresh_trending()');
  end if;
end $$;

-- รันครั้งแรกทันที
select public.refresh_trending();

revoke insert, delete on public.likes, public.saves from authenticated;