-- รันครั้งเดียวใน SQL editor: ให้ DB เรียก endpoint ส่ง push ทุกนาที (Vercel Hobby ถี่ได้แค่วันละครั้ง)
-- ต้องเปิด extension pg_cron + pg_net + supabase_vault ใน Supabase ก่อน
--
-- secret อยู่ใน Vault เท่านั้น: ห้ามใส่ใน cron.job (ใครอ่าน cron.job ได้ก็เห็น) และห้ามบันทึกใน file/git
-- ถ้าเคย commit หรือเคยวาง secret จริงในไฟล์/cron.job มาก่อน ให้ rotate CRON_SECRET (Vercel env + Vault) ก่อน
--
-- 1) ครั้งเดียว พิมพ์ในหน้า SQL editor แล้ว "ไม่ต้อง save เป็น snippet":
--      select vault.create_secret('<ค่า CRON_SECRET จริง>', 'cron_secret');
--    เปลี่ยนค่าภายหลัง:
--      select vault.update_secret((select id from vault.secrets where name = 'cron_secret'), '<ค่าใหม่>');
--
-- 2) ตั้งเวลา (ชื่อ job ซ้ำ = อัปเดตของเดิม) — Authorization ถูกประกอบตอนรันจาก Vault
select cron.schedule('notif-dispatch', '* * * * *', $$
  select net.http_post(
    url     := 'https://YOUR_DOMAIN/api/cron/dispatch-push',
    headers := jsonb_build_object(
                 'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret'),
                 'Content-Type', 'application/json'),
    body    := '{}'::jsonb)
$$);

-- ตรวจ: command ต้องไม่มีค่า secret จริง (มีแต่ชื่อ 'cron_secret')
-- select jobname, schedule, active, command from cron.job where jobname = 'notif-dispatch';
-- ดูผลย้อนหลัง (401 = secret ใน Vault ไม่ตรงกับ env ของแอป):
-- select status, return_message, start_time from cron.job_run_details order by start_time desc limit 10;
-- ยกเลิก: select cron.unschedule('notif-dispatch');