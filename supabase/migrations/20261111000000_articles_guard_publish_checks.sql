-- เพิ่มเงื่อนไขก่อนเผยแพร่ในชั้น DB (เดิมตรวจแค่ใน saveArticle จึงถูกข้ามได้ถ้าเรียก RPC ตรง)
--
-- ออกแบบให้ไม่กระทบของเดิม:
--  1) ตรวจเฉพาะ "จังหวะที่กลายเป็น published" (INSERT เป็น published หรือ UPDATE จาก draft -> published)
--     บทความที่เผยแพร่อยู่แล้วแก้ไข/นับไลก์/นับเซฟได้ตามปกติ แม้ข้อมูลเก่าไม่มี ownership_confirmed_at
--  2) ตรวจเฉพาะคำขอจากผู้ใช้ (auth.uid() is not null) ส่วน service role / SQL Editor / seed ไม่โดน
--  3) ไม่ใช้ errcode 23514 เพราะ saveArticle แมปรหัสนี้เป็น "เนื้อหายาวเกินไป"
--     ใช้ข้อความ ownership_required / empty_content ให้ saveArticle แมปเป็นข้อความที่ถูกต้อง
--
-- mood ตรวจในชั้น DB ที่ trigger นี้ไม่ได้ (ถูกเขียนลง article_moods หลังบันทึกบทความ)

create or replace function public.articles_guard() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_becoming_published boolean;
begin
  if tg_op = 'INSERT' then
    if new.status in ('hidden','removed') then new.status := 'draft'; end if;
    v_becoming_published := new.status = 'published';
  else
    -- ผู้เขียนห้าม hide/remove เอง และห้ามปลดล็อกบทความที่ถูกซ่อน
    if new.status is distinct from old.status and auth.uid() is not null and not public.is_moderator()
       and (new.status in ('hidden','removed') or old.status in ('hidden','removed')) then
      raise exception 'status change not allowed' using errcode = '42501';
    end if;
    new.updated_at := now();
    v_becoming_published := new.status = 'published' and old.status is distinct from 'published';
  end if;

  if v_becoming_published and auth.uid() is not null then
    if new.ownership_confirmed_at is null then
      raise exception 'ownership_required';
    end if;
    if length(btrim(coalesce(new.plain_text, ''))) < 1 then
      raise exception 'empty_content';
    end if;
  end if;

  if new.status = 'published' and new.published_at is null then new.published_at := now(); end if;
  return new;
end $$;

-- trigger articles_guard_t มีอยู่แล้ว ชี้ที่ฟังก์ชันเดิม create or replace ข้างบนจึงมีผลทันที ไม่ต้องสร้างใหม่

-- ตรวจก่อนรัน (ข้อมูลเก่าที่เผยแพร่แต่ไม่มี ownership จะไม่พัง แต่ควรรู้ว่ามีกี่แถว):
--   select count(*) from public.articles where status = 'published' and ownership_confirmed_at is null;
