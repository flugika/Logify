-- =====================================================================
-- รันทีละบล็อก ตามลำดับ  (ก่อน Phase 1)
-- ก่อนใช้: แทน REPLACE_WITH_ADMIN_EMAIL ด้วยอีเมลแอดมินจริง (อย่า commit อีเมลจริงลง git)
-- =====================================================================

-- STEP 1: ยืนยันว่าบัญชีจริงเข้าได้และเป็น admin  (ล็อกอินที่เว็บให้สำเร็จก่อน!)
select u.username, u.role, au.email from public.users u join auth.users au on au.id = u.id
where au.email = 'REPLACE_WITH_ADMIN_EMAIL';

-- STEP 2: ดูว่าบัญชี seed มีเนื้อหาอะไรที่จะหายไปพร้อมบัญชี (cascade)
select u.username, u.role,
       (select count(*) from public.articles a where a.author_id = u.id) as articles,
       (select count(*) from public.books    b where b.owner_id  = u.id) as books,
       (select count(*) from public.follows  f where f.follower_id = u.id or f.following_id = u.id) as follows
from public.users u join auth.users au on au.id = u.id
where au.email like '%@seed.example.test'
order by u.role desc, u.username;

-- STEP 3: ถอด admin + ลบบัญชี seed (ถ้าเงื่อนไขไม่ผ่าน DO block จะ raise และ transaction ถูกยกเลิกเอง)
begin;
  update public.users set role = 'user'
   where id in (select id from auth.users where email like '%@seed.example.test');

  delete from auth.users where email like '%@seed.example.test';   -- cascade ไป public.users

  do $$
  begin
    if (select count(*) from public.users where role = 'admin') < 1 then
      raise exception 'abort: no admin left after cleanup';
    end if;
    if exists (select 1 from auth.users where email like '%@seed.example.test') then
      raise exception 'abort: seed accounts still present';
    end if;
  end $$;

  select (select count(*) from public.users where role <> 'user')                  as privileged_left,
         (select string_agg(username, ',') from public.users where role <> 'user') as who,
         (select count(*) from auth.users where email like '%@seed.example.test') as seed_left;
commit;

-- STEP 4: ลบ policy ของ bucket เก่า (avatars/covers ว่างเปล่า)
drop policy if exists "own images select" on storage.objects;
drop policy if exists "own images insert" on storage.objects;
drop policy if exists "own images update" on storage.objects;
drop policy if exists "own images delete" on storage.objects;
-- แล้วลบ bucket 'avatars' และ 'covers' ที่ Dashboard -> Storage

-- STEP 5: ส่งผลนี้กลับมา — body ของฟังก์ชันที่ยังไม่ได้ตรวจ (feed_for_you เป็น SECURITY DEFINER ซึ่งข้าม RLS ของ articles)
select p.oid::regprocedure::text as sig, pg_get_functiondef(p.oid) as def
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('feed_for_you','my_reading_profile','reset_reading_profile',
                    'set_reading_personalization','refresh_reading_profile_all','refresh_reading_profile_recent');

-- STEP 6: ยืนยันว่าไม่มีใครมีสิทธิ์ Plus ค้างอยู่
select count(*) as live_subs from public.subscriptions where status in ('active','trialing','past_due');
select count(*) as overrides   from public.user_entitlement_overrides;