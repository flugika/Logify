-- รันครั้งเดียวใน SQL editor: ให้ DB เรียก endpoint ส่ง push ทุกนาที (Vercel Hobby ถี่ได้แค่วันละครั้ง)
-- ต้องเปิด extension pg_cron + pg_net ใน Supabase ก่อน
-- แนะนำเก็บ secret ใน Vault แทนการเขียนตรง ๆ
select cron.schedule('notif-dispatch', '* * * * *', $$
  select net.http_post(
    url     := 'https://YOUR_DOMAIN/api/cron/dispatch-push',
    headers := jsonb_build_object('Authorization', 'Bearer YOUR_CRON_SECRET', 'Content-Type', 'application/json'),
    body    := '{}'::jsonb)
$$);
-- ยกเลิก: select cron.unschedule('notif-dispatch');
