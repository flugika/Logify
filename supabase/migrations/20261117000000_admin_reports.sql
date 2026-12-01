-- =====================================================================
-- Admin: จัดการรีพอร์ตบทความ
--  หน่วยของคิว = บทความ (รวมรีพอร์ตทุกใบของบทความนั้น) ไม่ใช่รีพอร์ตเดี่ยว
--  * reports ถูกปิดอ่าน/เขียนตรง (ดู 20261113000003) จึงอ่านผ่าน RPC security definer เท่านั้น
--  * ไม่ส่ง reporter_id ออกไปเลย เหลือแค่จำนวนคนที่ไม่ซ้ำ กันแอดมินตามหาผู้รีพอร์ต
--  * ทุก action เขียน moderation_log ผ่าน log_moderation
--  * report_status มีค่า open/reviewing/resolved/dismissed อยู่แล้ว (ไม่ต้อง alter type)
-- =====================================================================

-- ---------- 1) คิว: p_status = 'pending' | 'done' ----------
--  pending : บทความที่ยังมีรีพอร์ต open/reviewing  (นับเฉพาะรีพอร์ตที่ยังเปิด)
--  done    : บทความที่ปิดรีพอร์ตครบแล้ว           (นับเฉพาะรีพอร์ตที่ปิดแล้ว)
--  เรียง pending: ติดธง needs_review ก่อน → คนรีพอร์ตมากก่อน → รอนานก่อน
--  เรียง done   : ปิดล่าสุดก่อน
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
         -- บทความที่ผู้เขียนลบเองแล้ว ไม่ต้องให้แอดมินตัดสินอีก (ไม่งั้นค้างคิวถาวร)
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
             min(s.created_at)                                          as first_at,
             max(s.created_at)                                          as last_at,
             max(s.handled_at)                                          as handled_at,
             bool_and(s.status = 'dismissed')                           as all_dismissed,
             (array_agg(s.resolution order by s.handled_at desc nulls last)
                filter (where s.resolution is not null))[1]             as resolution,
             (array_agg(s.handled_by order by s.handled_at desc nulls last)
                filter (where s.handled_by is not null))[1]             as handled_by
        from scoped s
       group by s.target_id
    ),
    ranked as (
      select g.*,
             a.slug, a.title, a.cover_path, a.status as a_status, a.visibility,
             a.needs_review, a.review_reasons, a.published_at, a.deleted_at, a.author_id,
             row_number() over (
               order by case when v_pending then a.needs_review::int else 0 end desc,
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

-- ---------- 2) เนื้อหาบทความ (โหลดตอนแอดมินกด "ดูเนื้อหา" เท่านั้น ไม่ฝังในคิว) ----------
--  จำกัดเฉพาะบทความที่เคยถูกรีพอร์ต: ไม่เป็นช่องอ่านฉบับร่างของใครก็ได้
create or replace function public.admin_report_article_content(p_article uuid)
returns jsonb
language plpgsql stable security definer set search_path = public, extensions
as $$
declare v_content jsonb;
begin
  if not public.is_moderator() then raise exception 'forbidden' using errcode = '42501'; end if;
  if not exists (select 1 from public.reports
                  where target_type = 'article' and target_id = p_article) then
    raise exception 'not_reported';
  end if;
  select content into v_content from public.articles where id = p_article;
  if not found then raise exception 'article_not_found'; end if;
  return jsonb_build_object('content', v_content);
end $$;

-- ---------- 3) ตัดสินรีพอร์ต: dismiss (ไม่ผิด) | hide (ซ่อนบทความ) ----------
create or replace function public.admin_resolve_article_reports(
  p_article uuid, p_action text, p_note text default null
) returns void
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_open int;
  v_note text := left(nullif(btrim(coalesce(p_note, '')), ''), 200);
begin
  if not public.is_moderator() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_action not in ('dismiss', 'hide') then raise exception 'invalid_action'; end if;

  -- ล็อกแถวบทความ กันสองแอดมินตัดสินพร้อมกัน
  perform 1 from public.articles where id = p_article for update;
  if not found then raise exception 'article_not_found'; end if;

  select count(*) into v_open from public.reports
   where target_type = 'article' and target_id = p_article and status in ('open', 'reviewing');
  if v_open = 0 then raise exception 'nothing_to_resolve'; end if;

  update public.reports
     set status      = (case when p_action = 'dismiss' then 'dismissed' else 'resolved' end)::public.report_status,
         handled_by  = auth.uid(),
         handled_at  = now(),
         resolution  = v_note
   where target_type = 'article' and target_id = p_article and status in ('open', 'reviewing');

  if p_action = 'hide' then
    update public.articles set status = 'hidden'
     where id = p_article and deleted_at is null and status <> 'hidden';
  end if;

  -- เคลียร์เฉพาะธง 'reported' ส่วนธง url/long_number (ตั้งจากเนื้อหา) คงไว้
  update public.articles
     set review_reasons = array_remove(review_reasons, 'reported'),
         needs_review   = cardinality(array_remove(review_reasons, 'reported')) > 0
   where id = p_article;

  perform public.log_moderation(
    case when p_action = 'dismiss' then 'report.dismiss' else 'article.hide' end,
    'article', p_article, coalesce(v_note, '') || ' [' || v_open || ' open]');
end $$;

-- ---------- 4) คืนบทความที่ถูกซ่อน ----------
--  หมายเหตุ: articles_guard จะตรวจ ownership/เนื้อหาซ้ำตอน hidden → published
--  บทความเก่าที่ไม่มี ownership_confirmed_at จะ raise 'ownership_required' (UI แปลเป็นข้อความให้)
create or replace function public.admin_restore_article(p_article uuid, p_note text default null)
returns void
language plpgsql security definer set search_path = public, extensions
as $$
begin
  if not public.is_moderator() then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.articles set status = 'published'
   where id = p_article and status = 'hidden' and deleted_at is null;
  if not found then raise exception 'not_hidden'; end if;
  perform public.log_moderation('article.restore', 'article', p_article,
                                left(nullif(btrim(coalesce(p_note, '')), ''), 200));
end $$;

-- ---------- 5) ลบ (soft delete) : admin เท่านั้น ----------
--  ตั้ง deleted_at แล้วให้ cron purge_deleted_articles ลบจริงตามรอบ (30 วัน)
--  ปิดรีพอร์ตที่ค้างให้ด้วย เพราะ hard_delete_articles จะลบแถว reports ทิ้ง
--  หลักฐานจึงอยู่ที่ moderation_log
create or replace function public.admin_delete_article(p_article uuid, p_note text default null)
returns void
language plpgsql security definer set search_path = public, extensions
as $$
declare v_note text := left(nullif(btrim(coalesce(p_note, '')), ''), 200);
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;

  update public.articles set deleted_at = now(), needs_review = false
   where id = p_article and deleted_at is null;
  if not found then raise exception 'article_not_found'; end if;

  update public.reports
     set status = 'resolved', handled_by = auth.uid(), handled_at = now(),
         resolution = coalesce(v_note, 'deleted')
   where target_type = 'article' and target_id = p_article and status in ('open', 'reviewing');

  perform public.log_moderation('article.delete', 'article', p_article, v_note);
end $$;

-- ---------- 6) จำนวนบทความที่รอตรวจ (ไว้ทำป้ายบนเมนู) ----------
create or replace function public.admin_reports_open_count()
returns int
language plpgsql stable security definer set search_path = public, extensions
as $$
begin
  if not public.is_moderator() then return 0; end if;
  return (select count(distinct r.target_id)::int
            from public.reports r
            join public.articles a on a.id = r.target_id and a.deleted_at is null
           where r.target_type = 'article' and r.status in ('open', 'reviewing'));
end $$;

-- ---------- 7) สิทธิ์ ----------
revoke execute on function public.admin_reports_queue(text)                         from public, anon;
revoke execute on function public.admin_report_article_content(uuid)                from public, anon;
revoke execute on function public.admin_resolve_article_reports(uuid, text, text)   from public, anon;
revoke execute on function public.admin_restore_article(uuid, text)                 from public, anon;
revoke execute on function public.admin_delete_article(uuid, text)                  from public, anon;
revoke execute on function public.admin_reports_open_count()                        from public, anon;

grant execute on function public.admin_reports_queue(text)                          to authenticated;
grant execute on function public.admin_report_article_content(uuid)                 to authenticated;
grant execute on function public.admin_resolve_article_reports(uuid, text, text)    to authenticated;
grant execute on function public.admin_restore_article(uuid, text)                  to authenticated;
grant execute on function public.admin_delete_article(uuid, text)                   to authenticated;
grant execute on function public.admin_reports_open_count()                         to authenticated;

-- คิวเรียงตาม status + created_at อยู่แล้ว (reports_queue) เพิ่ม index ตามบทความสำหรับ group by
create index if not exists reports_by_article
  on public.reports (target_id, status) where target_type = 'article';

notify pgrst, 'reload schema';
