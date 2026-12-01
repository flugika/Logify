-- trend: dead band กันลำดับสลับไปมาทุกรอบคำนวณ
-- คำนวณทุก 10 นาทีเหมือนเดิม แต่คะแนนที่เก็บใน article_trend จะอัปเดตเมื่อค่าใหม่ต่างจากค่าเดิม
-- เกิน max(15% ของค่าเดิม, 0.3 คะแนน) เท่านั้น การแกว่งเล็กน้อยจึงไม่ทำให้อันดับขยับ
-- (computed_at อัปเดตทุกรอบ เพื่อให้ delete ท้ายฟังก์ชันไม่ลบแถวที่ยังมีชีวิต)
-- ปรับความนิ่งที่ v_band_pct / v_band_min: ค่าสูงขึ้น = นิ่งขึ้น

create or replace function public.refresh_trending() returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_now      timestamptz := now();
  v_since    timestamptz := now() - interval '7 days';
  v_half_h   constant double precision := 48;   -- ครึ่งชีวิต (ชั่วโมง)
  v_cold_h   constant double precision := 12;   -- ช่วงโบนัสเรื่องใหม่ (ชั่วโมง)
  v_cold_max constant double precision := 3;    -- โบนัสสูงสุด
  v_band_pct constant double precision := 0.15; -- dead band สัดส่วน
  v_band_min constant double precision := 0.3;  -- dead band ขั้นต่ำ (คะแนน)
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
  on conflict (article_id) do update set
    score = case
              when abs(excluded.score - article_trend.score)
                   > greatest(v_band_pct * article_trend.score, v_band_min)
              then excluded.score
              else article_trend.score
            end,
    computed_at = excluded.computed_at;

  -- แถวที่ไม่ถูกคำนวณรอบนี้ (หมดแรง / ถูกลบ / ไม่เปิดสาธารณะ) ออกจากตาราง
  delete from article_trend where computed_at < v_now;
end $$;

revoke all on function public.refresh_trending() from public, anon, authenticated;
