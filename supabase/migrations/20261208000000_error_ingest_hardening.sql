-- =====================================================================
-- error_ingest_svc hardening (แทนที่ฟังก์ชันจาก 20261206000000 ด้วย create or replace · signature/สิทธิ์เดิม)
-- ช่องโหว่ที่ปิด (ผลจากการทบทวน security):
--  1) เพดานรวม 'err:all' ใช้ร่วมกันทั้ง client และ server -> คนยิง /api/errors ท่วมจนกลบ error จริงของเซิร์ฟเวอร์ได้
--     => แยกถังเป็น err:all:client / err:all:server (kind = 'client' มาจากสาธารณะ จึงไม่แย่งโควตาของ server/action/api)
--  2) ยิง error ที่ข้อความไม่ซ้ำกันเพื่อสร้างกลุ่มใหม่ไม่จำกัด (ตารางโต + คิวทีมงานท่วม + push รัว)
--     => จำกัดจำนวน "กลุ่มใหม่" จาก client ที่ 30/นาที และ 200/ชั่วโมง (error ที่มีกลุ่มอยู่แล้วยังนับต่อได้ตามปกติ)
-- =====================================================================
begin;

create or replace function public.error_ingest_svc(
  p_fingerprint text, p_kind text, p_name text, p_message text, p_stack text, p_top_frame text,
  p_url text, p_locale text, p_release text, p_user uuid, p_ua text, p_ip_hash text, p_ctx jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_msg    text := left(btrim(coalesce(p_message, '')), 500);
  v_ctx    jsonb := case when jsonb_typeof(p_ctx) = 'object' then p_ctx else '{}'::jsonb end;
  v_locale text := case when p_locale in ('th','en') then p_locale end;
  v_day    date := (now() at time zone 'utc')::date;
  v_id     uuid; v_new boolean; v_prev text; v_reopened boolean := false;
begin
  if coalesce(p_kind, '') not in ('server','client','action','api')
     or coalesce(p_fingerprint, '') !~ '^[0-9a-f]{32}$'
     or char_length(v_msg) < 1 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if pg_column_size(v_ctx) > 1024 then v_ctx := '{}'::jsonb; end if;

  -- rate limit: ต่อแหล่งที่มา (แฮช IP ของ client) -> เพดานรวม "แยกตามต้นทาง"
  if p_ip_hash is not null and _rl_over('err:ip:' || p_ip_hash, 20, 120) then
    return jsonb_build_object('ok', false, 'code', 'rate_limited');
  end if;
  if _rl_over(case when p_kind = 'client' then 'err:all:client' else 'err:all:server' end, 300, 3000) then
    return jsonb_build_object('ok', false, 'code', 'rate_limited');
  end if;

  -- ล็อกแถวเดิม (ถ้ามี) เพื่อรู้สถานะก่อนอัปเดต · ingest ของ fingerprint เดียวกันจึงเรียงคิวกัน
  select status into v_prev from error_groups where fingerprint = p_fingerprint for update;

  -- กลุ่มใหม่จาก client: จำกัดอัตราการเกิดกลุ่ม (กันถูกยิงข้อความสุ่มให้ตาราง/คิว/push ท่วม)
  if v_prev is null and p_kind = 'client' and _rl_over('err:newgrp', 30, 200) then
    return jsonb_build_object('ok', false, 'code', 'rate_limited');
  end if;
  v_reopened := coalesce(v_prev = 'resolved', false);

  insert into error_groups as g
    (fingerprint, kind, name, message, top_frame, stack, last_url, last_release, last_locale)
  values
    (p_fingerprint, p_kind, left(nullif(btrim(coalesce(p_name, '')), ''), 100), v_msg,
     left(p_top_frame, 300), left(p_stack, 4000), left(p_url, 300), left(p_release, 40), v_locale)
  on conflict (fingerprint) do update set
    count        = g.count + 1,
    last_seen    = now(),
    last_url     = coalesce(excluded.last_url, g.last_url),
    last_release = coalesce(excluded.last_release, g.last_release),
    last_locale  = coalesce(excluded.last_locale, g.last_locale),
    stack        = coalesce(g.stack, excluded.stack),
    top_frame    = coalesce(g.top_frame, excluded.top_frame),
    status       = case when g.status = 'resolved' then 'new' else g.status end,
    reopened_at  = case when g.status = 'resolved' then now() else g.reopened_at end
  returning g.id, (g.xmax = 0)
  into v_id, v_new;

  insert into error_occurrences (group_id, url, locale, release, user_id, ua, ctx)
  values (v_id, left(p_url, 300), v_locale, left(p_release, 40), p_user, left(p_ua, 200), v_ctx);
  delete from error_occurrences
   where id in (select id from error_occurrences where group_id = v_id order by id desc offset 20);

  insert into error_daily (group_id, day, n) values (v_id, v_day, 1)
  on conflict (group_id, day) do update set n = error_daily.n + 1;

  if v_reopened then
    insert into error_events (group_id, action, from_status, to_status) values (v_id, 'reopen', 'resolved', 'new');
  end if;

  return jsonb_build_object('ok', true, 'id', v_id, 'is_new', v_new, 'reopened', v_reopened);
end $$;

-- สิทธิ์คงเดิม (create or replace ไม่แตะ) แต่ย้ำไว้เพื่อให้ไฟล์นี้อ่านจบในตัว
revoke all on function public.error_ingest_svc(text,text,text,text,text,text,text,text,text,uuid,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.error_ingest_svc(text,text,text,text,text,text,text,text,text,uuid,text,text,jsonb) to service_role;

commit;

-- ROLLBACK: รันนิยาม error_ingest_svc จาก 20261206000000_error_monitoring.sql ซ้ำ
