-- บั๊ก: trigger BEFORE INSERT (article_moods_guard) เรียก trg_article_mood() ที่ "return null"
-- ใน BEFORE row trigger การคืน null = ข้ามแถวนั้นเงียบๆ จึงไม่มี mood ถูกบันทึกเลย
-- แก้: แยก guard (BEFORE, คืน new) ออกจากตัวสรุปค่า valence/arousal (AFTER, คืน null)

create or replace function public.trg_article_mood_guard() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if new.source = 'owner'
     and (select count(*) from public.article_moods
           where article_id = new.article_id and source = 'owner') >= 3 then
    raise exception 'at most 3 moods per article' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- ฟังก์ชันเดิม เหลือเฉพาะส่วนสรุปค่า (ใช้กับ AFTER trigger เท่านั้น)
create or replace function public.trg_article_mood() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if tg_op = 'DELETE' then perform public.recompute_article_mood(old.article_id);
  else perform public.recompute_article_mood(new.article_id); end if;
  return null;
end $$;

drop trigger if exists article_moods_guard on public.article_moods;
create trigger article_moods_guard before insert on public.article_moods
  for each row execute function public.trg_article_mood_guard();

drop trigger if exists article_moods_sum on public.article_moods;
create trigger article_moods_sum after insert or update or delete on public.article_moods
  for each row execute function public.trg_article_mood();

notify pgrst, 'reload schema';
