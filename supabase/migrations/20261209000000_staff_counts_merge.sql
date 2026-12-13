-- =====================================================================
-- แก้ regression ของ _staff_counts()
-- ที่มา: 20261206000000_error_monitoring.sql ทำ create or replace _staff_counts จากต้นฉบับ
--   20261124000000_notifications.sql จึงทับการแก้ reports_open ของ 20261124000001_report_abuse_guards.sql
--   ผล: reports_open กลับไปนับ "แถวรีพอร์ต" (รวมบทความที่ลบแล้ว ไม่นับ reviewing)
--       ไม่ตรงกับ admin_reports_open_count() และหน้า /admin/reports
-- ไฟล์นี้รวมสองส่วนไว้ในนิยามเดียว:
--   reports_open = จำนวนบทความที่มีรีพอร์ต open/reviewing และยังไม่ถูกลบ  (จาก report_abuse_guards)
--   errors_new   = จำนวนกลุ่ม error สถานะ new                              (จาก error_monitoring)
-- กติกาต่อไป: ใครแก้ _staff_counts ต้องเริ่มจากนิยามล่าสุด (pg_get_functiondef) ไม่ใช่จากไฟล์เก่า
-- =====================================================================
begin;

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
    'music_unavailable',  (select count(*) from music_tracks where status = 'approved' and availability = 'unavailable'),
    'errors_new',         (select count(*) from error_groups where status = 'new'));
$$;
revoke all on function public._staff_counts() from public, anon, authenticated;

commit;
notify pgrst, 'reload schema';

-- ROLLBACK: รันนิยาม _staff_counts จาก 20261206000000_error_monitoring.sql ซ้ำ (จะกลับไปมีบั๊ก reports_open)
