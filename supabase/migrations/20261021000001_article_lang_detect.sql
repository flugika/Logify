-- 0002: ตรวจภาษาของบทความจากตัวอักษรส่วนใหญ่ แล้วเก็บไว้ใน articles.lang
-- คำนวณครั้งเดียวตอน plain_text เปลี่ยน (trigger) ไม่ต้องคำนวณตอนอ่าน/แสดง feed

begin;

alter table public.articles
  add column if not exists lang_source text not null default 'auto'
    check (lang_source in ('auto', 'author')),
  add column if not exists lang_confidence numeric
    check (lang_confidence is null or (lang_confidence >= 0 and lang_confidence <= 1));

-- ฟังก์ชันตรวจภาษา: นับตัวอักษรไทย vs ละติน (ไม่นับเลข เครื่องหมาย เว้นวรรค เครื่องหมายคำพูด)
-- คืน (lang, confidence); ถ้าตัวอักษรน้อยกว่า 20 ตัว คืน null = ไม่ตัดสิน
create or replace function public.detect_article_lang(txt text)
returns table (lang text, confidence numeric)
language plpgsql
immutable
as $$
declare
  sample text := left(coalesce(txt, ''), 20000);  -- พอสำหรับการเดา กันบทความยาวมาก
  th int := length(regexp_replace(sample, '[^ก-๙]', '', 'g'));
  en int := length(regexp_replace(sample, '[^A-Za-z]', '', 'g'));
  total int := th + en;
begin
  if total < 20 then
    return;
  end if;
  if th >= en then
    return query select 'th'::text, round(th::numeric / total, 3);
  else
    return query select 'en'::text, round(en::numeric / total, 3);
  end if;
end;
$$;

create or replace function public.articles_set_lang()
returns trigger
language plpgsql
as $$
declare
  d record;
begin
  -- ผู้เขียนเลือกเองแล้ว = ไม่แตะ
  if new.lang_source = 'author' then
    return new;
  end if;
  -- ข้อความไม่เปลี่ยน = ไม่คำนวณซ้ำ
  if tg_op = 'UPDATE' and new.plain_text is not distinct from old.plain_text then
    return new;
  end if;

  select * into d from public.detect_article_lang(new.plain_text);
  if d.lang is not null then
    new.lang := d.lang;
    new.lang_confidence := d.confidence;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_articles_set_lang on public.articles;
create trigger trg_articles_set_lang
  before insert or update of plain_text, lang_source on public.articles
  for each row execute function public.articles_set_lang();

-- backfill บทความเดิม
update public.articles a
set lang = d.lang, lang_confidence = d.confidence
from (
  select s.id, x.lang, x.confidence
  from public.articles s
  cross join lateral public.detect_article_lang(s.plain_text) x
) d
where d.id = a.id and a.lang_source = 'auto';

-- ใช้กรอง feed ตามภาษา
create index if not exists articles_lang_published_idx
  on public.articles (lang, published_at desc)
  where status = 'published' and deleted_at is null;

commit;