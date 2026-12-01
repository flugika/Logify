-- =====================================================================
-- admin_reports_queue: เพิ่มฟิลด์ new_reporters (จำนวนผู้รีพอร์ตที่บัญชีอายุ < 3 วัน)
-- ใช้ต้นฉบับจาก 20261117000000_admin_reports.sql แก้ 3 จุด (มี -- NEW กำกับ) ที่เหลือเหมือนเดิมทุกตัวอักษร
-- ค่า 3 วันต้องตรงกับ c_min_age ใน report_article (20261123000000_report_hardening.sql)
-- ไม่ส่ง reporter_id ออกไปเหมือนเดิม: ส่งแค่จำนวน จึงยังนิรนาม
-- =====================================================================
begin;

create or replace function public.admin_reports_queue(p_status text default 'pending')
returns jsonb
language plpgsql stable security definer set search_path = public, extensions
as $$
declare v_pending boolean := (p_status = 'pending');
begin
  if not public.is_moderator() then raise exception 'forbidden' using errcode = '42501'; end if;

  return coalesce((
    with scoped as (
      select r.reporter_id, r.target_id, r.topic_id, r.reason, r.status,
             r.handled_by, r.handled_at, r.resolution, r.created_at
        from public.reports r
       where r.target_type = 'article'
         and (not v_pending or exists (select 1 from public.articles d
                                        where d.id = r.target_id and d.deleted_at is null))
         and case when v_pending
                  then r.status in ('open', 'reviewing')
                  else r.status in ('resolved', 'dismissed')
                       and not exists (select 1 from public.reports o
                                        where o.target_type = 'article'
                                          and o.target_id = r.target_id
                                          and o.status in ('open', 'reviewing'))
             end
    ),
    g as (
      select s.target_id,
             count(distinct s.reporter_id)::int                         as reporters,
             -- NEW: ผู้รีพอร์ตที่บัญชีใหม่ (ไม่นับเข้าเกณฑ์ติดธงอัตโนมัติ)
             (count(distinct s.reporter_id)
                filter (where ru.created_at > now() - interval '3 days'))::int as new_reporters,
             min(s.created_at)                                          as first_at,
             max(s.created_at)                                          as last_at,
             max(s.handled_at)                                          as handled_at,
             bool_and(s.status = 'dismissed')                           as all_dismissed,
             (array_agg(s.resolution order by s.handled_at desc nulls last)
                filter (where s.resolution is not null))[1]             as resolution,
             (array_agg(s.handled_by order by s.handled_at desc nulls last)
                filter (where s.handled_by is not null))[1]             as handled_by
        from scoped s
        left join public.users ru on ru.id = s.reporter_id              -- NEW
       group by s.target_id
    ),
    ranked as (
      select g.*,
             a.slug, a.title, a.cover_path, a.status as a_status, a.visibility,
             a.needs_review, a.review_reasons, a.published_at, a.deleted_at, a.author_id,
             row_number() over (
               order by case when v_pending then a.needs_review::int else 0 end desc,
                        case when v_pending then g.reporters - g.new_reporters else 0 end desc,  -- NEW: ผู้รีพอร์ตบัญชีเก่าน้ำหนักมากกว่า
                        case when v_pending then g.reporters else 0 end desc,
                        case when v_pending then extract(epoch from g.first_at)
                             else -extract(epoch from g.handled_at) end asc
             ) as rn
        from g
        join public.articles a on a.id = g.target_id
    )
    select jsonb_agg(jsonb_build_object(
             'article_id',     k.target_id,
             'slug',           k.slug,
             'title',          k.title,
             'cover_path',     k.cover_path,
             'status',         k.a_status,
             'visibility',     k.visibility,
             'needs_review',   k.needs_review,
             'review_reasons', to_jsonb(k.review_reasons),
             'published_at',   k.published_at,
             'deleted_at',     k.deleted_at,
             'reporters',      k.reporters,
             'new_reporters',  k.new_reporters,                          -- NEW
             'first_at',       k.first_at,
             'last_at',        k.last_at,
             'handled_at',     k.handled_at,
             'outcome',        case when k.handled_at is null then null
                                    when k.all_dismissed then 'dismissed'
                                    else 'resolved' end,
             'resolution',     k.resolution,
             'handled_by',     (select u.pen_name::text from public.users u where u.id = k.handled_by),
             'author',         (select jsonb_build_object(
                                  'username', u.username,
                                  'pen_name', u.pen_name,
                                  'published_count', (select count(*) from public.articles x
                                                       where x.author_id = u.id and x.status = 'published' and x.deleted_at is null),
                                  'hidden_count',    (select count(*) from public.articles x
                                                       where x.author_id = u.id and x.status in ('hidden', 'removed') and x.deleted_at is null))
                                  from public.users u where u.id = k.author_id),
             'topics',         (select coalesce(jsonb_agg(jsonb_build_object(
                                          'id', t.id, 'name_th', t.name_th, 'name_en', t.name_en, 'n', c.n)
                                        order by c.n desc, t.id), '[]'::jsonb)
                                  from (select s.topic_id, count(*)::int as n
                                          from scoped s where s.target_id = k.target_id
                                         group by s.topic_id) c
                                  join public.report_topics t on t.id = c.topic_id),
             'reasons',        (select coalesce(jsonb_agg(jsonb_build_object(
                                          'topic_id', z.topic_id, 'reason', z.reason, 'at', z.created_at)
                                        order by z.created_at desc), '[]'::jsonb)
                                  from (select s.topic_id, s.reason, s.created_at
                                          from scoped s
                                         where s.target_id = k.target_id and s.reason is not null
                                         order by s.created_at desc limit 20) z)
           ) order by k.rn)
      from ranked k
     where k.rn <= 200
  ), '[]'::jsonb);
end $$;

-- create or replace คงสิทธิ์เดิมไว้ แต่ยืนยันซ้ำ
revoke execute on function public.admin_reports_queue(text) from public, anon;
grant  execute on function public.admin_reports_queue(text) to authenticated;

commit;
notify pgrst, 'reload schema';
-- ROLLBACK: รัน admin_reports_queue จาก 20261117000000_admin_reports.sql ซ้ำ
