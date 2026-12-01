-- =====================================================================
-- Report hardening: rate limit สองชั้น + กันบัญชีใหม่ปั่นรีพอร์ต
-- ลำดับ: รันไฟล์นี้ก่อน 20261123000001_support.sql
-- ไม่แตะ admin_reports_queue (ยังไม่ได้เห็นต้นฉบับ) จึงยังไม่มีฟิลด์ new_reporters ในหน้า admin
-- =====================================================================
begin;

-- 1) _rl_over: เหมือนเดิม แต่ไม่ลบแถว bucket รายวัน (key ลงท้าย ':d') ซึ่งเริ่มที่เที่ยงคืน
--    ถ้าไม่กัน แถวพวกนี้จะถูกล้างหลังเที่ยงคืน 2 ชั่วโมง แล้วโควตารายวันรีเซ็ตกลางวัน
create or replace function public._rl_over(p_key text, p_per_min integer, p_per_hour integer)
returns boolean
language plpgsql security definer set search_path = public
as $$
declare v_min integer; v_hour integer;
begin
  insert into rate_limits (key, window_start, hits)
  values (p_key, date_trunc('minute', now()), 1)
  on conflict (key, window_start) do update set hits = rate_limits.hits + 1
  returning hits into v_min;

  if random() < 0.02 then
    delete from rate_limits where window_start < now() - interval '2 hours' and key not like '%:d';
  end if;

  if v_min > p_per_min then return true; end if;

  select coalesce(sum(hits), 0) into v_hour
    from rate_limits
   where key = p_key and window_start > now() - interval '1 hour';

  return v_hour > p_per_hour;
end;
$$;
revoke all on function public._rl_over(text, integer, integer) from public, anon, authenticated;

-- 2) เพดานรายวัน (UTC) สำหรับ support / บัญชีใหม่
create or replace function public._rl_over_day(p_key text, p_limit integer)
returns boolean
language plpgsql security definer set search_path = public
as $$
declare v integer;
begin
  insert into rate_limits (key, window_start, hits)
  values (p_key || ':d', date_trunc('day', now()), 1)
  on conflict (key, window_start) do update set hits = rate_limits.hits + 1
  returning hits into v;

  if random() < 0.02 then
    delete from rate_limits where key like '%:d' and window_start < now() - interval '3 days';
  end if;
  return v > p_limit;
end;
$$;
revoke all on function public._rl_over_day(text, integer) from public, anon, authenticated;

-- 3) report_article
--    - นับ rate limit ก่อนแตะตารางอื่น: 3/นาที, 10/ชั่วโมง (เดิมมีแค่ 10/ชั่วโมง)
--    - บัญชีอายุ < 3 วัน: เพิ่มเพดาน 3/วัน
--    - ติดธง needs_review ต้องมีผู้รีพอร์ตที่บัญชีอายุ >= 3 วันอย่างน้อย 3 คน (รีพอร์ตจากบัญชีใหม่ยังเข้าคิวรอตรวจตามปกติ)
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

commit;

-- ---------------- ROLLBACK ----------------
-- รันไฟล์ 20261113000003_report_article.sql (ส่วน 5) กับ 20261113000005_engagement_rate_limit.sql (ส่วน _rl_over) ซ้ำ
