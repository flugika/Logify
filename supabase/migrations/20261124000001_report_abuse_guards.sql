-- =====================================================================
-- Report abuse guards + ตัวเลขคิวรีพอร์ตให้ตรงกับหน้า admin
-- ลำดับ: รันหลัง 20261123000003_admin_reports_new_reporters.sql และ 20261124000000_notifications.sql
--
-- 1) report_article (ต้นฉบับ 20261123000000_report_hardening.sql + 2 ด่านใหม่ มี -- NEW กำกับ)
--    - เคยถูก dismiss แล้ว: คนเดิมรีพอร์ตบทความเดิมซ้ำไม่ได้ 30 วัน (กันวงวน รีพอร์ต -> dismiss -> รีพอร์ต)
--    - คนเดียวรีพอร์ตงานของนักเขียนคนเดียวกันได้ไม่เกิน 3 ชิ้น/วัน (กันถล่มทั้งบัญชี)
-- 2) _staff_counts: reports_open นับ "บทความ" ที่มีรีพอร์ต open/reviewing และยังไม่ถูกลบ
--    (เดิมนับแถวรีพอร์ต ทำให้เลขบนแถบไม่ตรงกับหน้า /admin/reports)
-- 3) index รองรับด่านใหม่
-- =====================================================================
begin;

-- ---------- 3) index ----------
create index if not exists reports_by_reporter
  on public.reports (reporter_id, created_at desc)
  where target_type = 'article';

-- ---------- 1) report_article ----------
create or replace function public.report_article(
  p_article_id uuid, p_topic_id smallint, p_reason text default null
) returns text
language plpgsql security definer set search_path = public
as $$
declare
  c_min_age constant interval := interval '3 days';
  v_uid uuid := auth.uid();
  v_author uuid;
  v_open int;
  v_new boolean;
  v_reason text := left(nullif(btrim(coalesce(p_reason, '')), ''), 200);
begin
  if v_uid is null then return 'login'; end if;

  select created_at > now() - c_min_age into v_new
    from users where id = v_uid and deleted_at is null;
  if not found then return 'login'; end if;

  if _rl_over('report:' || v_uid, 3, 10) then return 'rate_limited'; end if;
  if v_new and _rl_over_day('reportnew:' || v_uid, 3) then return 'rate_limited'; end if;

  select author_id into v_author
    from articles
   where id = p_article_id and deleted_at is null
     and status = 'published' and visibility = 'public';
  if not found then return 'not_found'; end if;
  if v_author = v_uid then return 'own'; end if;

  if not exists (select 1 from report_topics
                  where id = p_topic_id and is_active and 'article' = any(applies_to))
  then return 'bad_topic'; end if;

  -- NEW: เคยถูก dismiss แล้ว รีพอร์ตบทความเดิมซ้ำไม่ได้ 30 วัน
  if exists (select 1 from reports
              where reporter_id = v_uid and target_type = 'article'
                and target_id = p_article_id and status = 'dismissed'
                and handled_at > now() - interval '30 days')
  then return 'duplicate'; end if;

  -- NEW: งานของนักเขียนคนเดียวกัน รีพอร์ตได้ไม่เกิน 3 ชิ้น/วัน/คน
  if (select count(*) from reports r
        join articles a on a.id = r.target_id
       where r.reporter_id = v_uid and r.target_type = 'article'
         and a.author_id = v_author
         and r.created_at > now() - interval '1 day') >= 3
  then return 'rate_limited'; end if;

  insert into reports (reporter_id, target_type, target_id, topic_id, reason)
  values (v_uid, 'article', p_article_id, p_topic_id, v_reason)
  on conflict (reporter_id, target_type, target_id) where status = 'open' do nothing;
  if not found then return 'duplicate'; end if;

  select count(distinct r.reporter_id) into v_open
    from reports r
    join users u on u.id = r.reporter_id
   where r.target_type = 'article' and r.target_id = p_article_id and r.status = 'open'
     and u.created_at <= now() - c_min_age;

  if v_open >= 3 then
    update articles
       set needs_review = true,
           review_reasons = case when 'reported' = any(review_reasons)
                                 then review_reasons
                                 else array_append(review_reasons, 'reported') end
     where id = p_article_id;
  end if;

  return 'ok';
end;
$$;

revoke all on function public.report_article(uuid, smallint, text) from public, anon;
grant execute on function public.report_article(uuid, smallint, text) to authenticated;

-- ---------- 2) _staff_counts ----------
-- เหมือน 20261124000000_notifications.sql ทุกคิว ยกเว้น reports_open
create or replace function public._staff_counts() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'music_pending',      (select count(*) from music_suggestions where status = 'pending'),
    'reports_open',       (select count(distinct r.target_id)
                             from reports r
                             join articles a on a.id = r.target_id and a.deleted_at is null
                            where r.target_type = 'article' and r.status in ('open', 'reviewing')),
    'support_new',        (select count(*) from support_tickets where status = 'new' and deleted_at is null),
    'articles_review',    (select count(*) from articles where needs_review and deleted_at is null),
    'payments_attention', (select count(*) from subscriptions where status = 'past_due'),
    'music_unavailable',  (select count(*) from music_tracks where status = 'approved' and availability = 'unavailable'));
$$;
revoke all on function public._staff_counts() from public, anon, authenticated;

commit;
notify pgrst, 'reload schema';

-- ---------------- ROLLBACK ----------------
-- report_article: รัน 20261123000000_report_hardening.sql (ส่วน 3) ซ้ำ
-- _staff_counts:  รัน 20261124000000_notifications.sql (ส่วน _staff_counts) ซ้ำ
-- drop index if exists public.reports_by_reporter;
