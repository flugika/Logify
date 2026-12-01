-- OPTIONAL: ซ่อน needs_review / review_reasons / content_hash จากสาธารณะ (ตอนนี้ใครก็อ่านผ่าน REST ได้ -> รู้ว่าบทความไหนถูกรีพอร์ต)
-- grep ในโค้ดแล้ว: ไม่มี select('*') บน articles และ needs_review ถูกใช้แค่ผลของ RPC admin_reports_queue -> ปลอดภัย
-- ข้อควรระวัง: คอลัมน์ใหม่ของ articles ในอนาคตต้อง grant select เองทีละตัว
-- หลังรัน: เปิดหน้าแรก/บทความ/โปรไฟล์/ฉบับร่าง/แอดมินรีพอร์ต ถ้ามีหน้าไหน error "permission denied for table articles" ให้ rollback ด้านล่าง
begin;
do $$
declare cols text;
begin
  select string_agg(quote_ident(column_name), ',') into cols
    from information_schema.columns
   where table_schema = 'public' and table_name = 'articles'
     and column_name not in ('needs_review', 'review_reasons', 'content_hash');
  revoke select on public.articles from anon, authenticated;
  execute format('grant select (%s) on public.articles to anon, authenticated', cols);
end $$;
commit;
-- ROLLBACK: grant select on public.articles to anon, authenticated;
