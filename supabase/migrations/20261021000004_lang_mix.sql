-- 0004: รองรับหลายภาษา (ไทย อังกฤษ ญี่ปุ่น เกาหลี จีน) + เก็บสัดส่วนต่อภาษาใน lang_mix
begin;

-- 1) สัดส่วนต่อภาษา เช่น {"en":0.5,"ja":0.5}
alter table public.articles
  add column if not exists lang_mix jsonb not null default '{}'::jsonb;

-- 2) ตัวตรวจภาษาแบบหลายสคริปต์
--    คืน lang หลัก + confidence + mix; ตัวอักษรรวมน้อยกว่า 20 = ไม่ตัดสิน (ไม่คืนแถว)
--    ใช้ \u escape ผ่าน chr() ไม่ได้ใน bracket จึงเขียนช่วงเป็นตัวอักษรตรง ๆ
create or replace function public.detect_article_lang_mix(txt text)
returns table (lang text, confidence numeric, mix jsonb)
language plpgsql
immutable
as $$
declare
  sample text := left(coalesce(txt, ''), 20000);
  th int := length(regexp_replace(sample, '[^ก-๙]', '', 'g'));
  en int := length(regexp_replace(sample, '[^A-Za-z]', '', 'g'));
  ja int := length(regexp_replace(sample, '[^぀-ヿ]', '', 'g'));      -- ฮิรางานะ + คาตากานะ
  ko int := length(regexp_replace(sample, '[^가-힣ᄀ-ᇿ]', '', 'g')); -- ฮันกึล
  zh int := length(regexp_replace(sample, '[^一-鿿]', '', 'g'));      -- ฮั่นจื้อ/คันจิ
  total int;
  r record;
  m jsonb := '{}'::jsonb;
  top_lang text;
  top_ratio numeric;
begin
  if ja > 0 then ja := ja + zh; zh := 0; end if;  -- มีคานะ = ญี่ปุ่น คันจิรวมเข้าด้วย
  total := th + en + ja + ko + zh;
  if total < 20 then
    return;
  end if;

  for r in
    select v.k, v.c
    from (values ('th', th), ('en', en), ('ja', ja), ('ko', ko), ('zh', zh)) v(k, c)
    order by v.c desc, v.k
  loop
    if r.c::numeric / total >= 0.05 then          -- ตัดเศษน้อยกว่า 5%
      m := m || jsonb_build_object(r.k, round(r.c::numeric / total, 2));
      if top_lang is null then
        top_lang := r.k;
        top_ratio := round(r.c::numeric / total, 3);
      end if;
    end if;
  end loop;

  return query select top_lang, top_ratio, m;
end;
$$;

-- 3) แทนที่ trigger function เดิม (ชื่อเดิม) ให้ใช้ตัวตรวจใหม่
create or replace function public.articles_set_lang()
returns trigger
language plpgsql
as $$
declare
  d record;
begin
  -- ข้อความไม่เปลี่ยน = ไม่คำนวณซ้ำ (ยกเว้นตอน insert และตอนผู้เขียนเปลี่ยนกลับเป็น auto)
  if tg_op = 'UPDATE'
     and new.plain_text is not distinct from old.plain_text
     and new.lang_source is not distinct from old.lang_source then
    return new;
  end if;

  select * into d from public.detect_article_lang_mix(new.plain_text);
  if d.lang is not null then
    new.lang_mix := d.mix;                        -- เก็บ mix เสมอ แม้ผู้เขียนเลือกภาษาเอง
    if new.lang_source <> 'author' then           -- ผู้เขียนเลือกเอง = ไม่ทับ lang
      new.lang := d.lang;
      new.lang_confidence := d.confidence;
    end if;
  end if;
  return new;
end;
$$;

-- สร้าง trigger ใหม่ให้แน่ใจว่ามีตัวเดียว
drop trigger if exists trg_articles_set_lang on public.articles;
create trigger trg_articles_set_lang
  before insert or update of plain_text, lang_source on public.articles
  for each row execute function public.articles_set_lang();

-- 4) backfill บทความเดิม
update public.articles a
set lang_mix = d.mix,
    lang = case when a.lang_source = 'auto' then d.lang else a.lang end,
    lang_confidence = case when a.lang_source = 'auto' then d.confidence else a.lang_confidence end
from (
  select s.id, x.lang, x.confidence, x.mix
  from public.articles s
  cross join lateral public.detect_article_lang_mix(s.plain_text) x
) d
where d.id = a.id;

-- 5) กรอง "มีภาษานี้ปนอยู่ไหม" เช่น  where not (lang_mix ? 'th')
create index if not exists articles_lang_mix_gin
  on public.articles using gin (lang_mix);

commit;