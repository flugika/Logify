-- 20261113000003_report_article.sql

-- ───────────── 1) schema: คำบรรยายสองภาษา ─────────────
alter table public.report_topics
  add column if not exists description_th text,
  add column if not exists description_en text;

-- ถ้ามีคำบรรยายภาษาเดียว อีกภาษาต้องมีด้วย (กันหลุดภาษา)
alter table public.report_topics
  drop constraint if exists report_topics_desc_both;
alter table public.report_topics
  add constraint report_topics_desc_both
  check ((description_th is null) = (description_en is null));

-- ───────────── 2) กันรายงานซ้ำ (เฉพาะที่ยัง open) ─────────────
create unique index if not exists reports_one_open_per_reporter
  on public.reports (reporter_id, target_type, target_id)
  where status = 'open';

-- ───────────── 3) RLS / policy / grant ─────────────
alter table public.reports       enable row level security;
alter table public.report_topics enable row level security;

drop policy if exists report_topics_read on public.report_topics;
create policy report_topics_read on public.report_topics
  for select to anon, authenticated using (is_active);

drop policy if exists reports_read_own on public.reports;
create policy reports_read_own on public.reports
  for select to authenticated using (reporter_id = auth.uid());

grant select (id, name_th, name_en, description_th, description_en, applies_to, sort_order, is_active)
  on public.report_topics to anon, authenticated;
grant select (id, target_type, target_id, status, created_at)
  on public.reports to authenticated;
revoke insert, update, delete on public.reports from anon, authenticated;

-- ───────────── 4) seed หัวข้อ (ข้ามถ้ามี name_en ซ้ำ) ─────────────
insert into public.report_topics
  (name_th, name_en, description_th, description_en, applies_to, sort_order)
select v.name_th, v.name_en, v.d_th, v.d_en, v.applies::report_target[], v.sort_order
from (values
  ('สแปม/โฆษณา', 'Spam / ads',
   'โฆษณา ชวนซื้อ หรือโพสต์ซ้ำๆ ที่ไม่เกี่ยวกับเรื่อง',
   'Advertising, promotion or repetitive off-topic posts',
   '{article,user}', 1),
  ('คุกคาม/ล่วงละเมิด', 'Harassment',
   'ข่มขู่ ด่าทอ เหยียด หรือรังควานผู้อื่น',
   'Threats, abuse, hate or harassment toward others',
   '{article,user}', 2),
  ('เนื้อหาไม่เหมาะสม', 'Inappropriate',
   'ทางเพศ ความรุนแรง',
   'Sexual content or graphic violence',
   '{article,music_clip}', 3),
  ('ละเมิดลิขสิทธิ์/ลอกงาน', 'Plagiarism / copyright',
   'คัดลอกงานของผู้อื่นหรือใช้โดยไม่ได้รับอนุญาต',
   'Copied or reused someone else’s work without permission',
   '{article}', 4),
  ('เป็นเนื้อเพลงฉบับเต็ม', 'Full song lyrics',
   'ลงเนื้อเพลงทั้งเพลงโดยไม่ได้รับอนุญาต',
   'Posting a song’s full lyrics without permission',
   '{article}', 5),
  ('ลิงก์หลอกลวง/ขายของ', 'Scam / selling',
   'ลิงก์หลอกลวง ชักชวนลงทุน หรือขายสินค้า',
   'Scam links, investment pitches or selling products',
   '{article,user}', 6),
  ('เปิดเผยข้อมูลส่วนบุคคล', 'Personal data',
   'เผยข้อมูลส่วนตัวของผู้อื่น เช่น เบอร์โทร ที่อยู่ ชื่อจริง',
   'Sharing others’ private details, such as phone, address or real name',
   '{article,user}', 7),
  ('เพลงไม่ตรงกับที่เสนอ/ไม่เหมาะสม', 'Wrong or unsuitable music',
   'เพลงไม่ตรงกับที่เสนอ หรือไม่เหมาะสม',
   'The music doesn’t match what was suggested, or is unsuitable',
   '{music_suggestion,music_clip}', 8),
  ('อื่นๆ', 'Other',
   'เหตุผลอื่นที่ไม่อยู่ในรายการ ระบุเพิ่มเติมได้ด้านล่าง',
   'Something not listed here. Tell us more below',
   '{article,user,music_suggestion,music_clip}', 99)
) as v(name_th, name_en, d_th, d_en, applies, sort_order)
where not exists (select 1 from public.report_topics t where t.name_en = v.name_en);

-- DB ที่มีหัวข้อเดิมอยู่แล้ว: insert ข้าม จึงอัปเดตคำบรรยายให้ตรงด้วย
update public.report_topics t
   set description_th = v.d_th,
       description_en = v.d_en
  from (values
    ('Spam / ads',                'โฆษณา ชวนซื้อ หรือโพสต์ซ้ำๆ ที่ไม่เกี่ยวกับเรื่อง',        'Advertising, promotion or repetitive off-topic posts'),
    ('Harassment',                'ข่มขู่ ด่าทอ เหยียด หรือรังควานผู้อื่น',                    'Threats, abuse, hate or harassment toward others'),
    ('Inappropriate',             'ทางเพศ ความรุนแรง',                                          'Sexual content or graphic violence'),
    ('Plagiarism / copyright',    'คัดลอกงานของผู้อื่นหรือใช้โดยไม่ได้รับอนุญาต',               'Copied or reused someone else’s work without permission'),
    ('Full song lyrics',          'ลงเนื้อเพลงทั้งเพลงโดยไม่ได้รับอนุญาต',                      'Posting a song’s full lyrics without permission'),
    ('Scam / selling',            'ลิงก์หลอกลวง ชักชวนลงทุน หรือขายสินค้า',                     'Scam links, investment pitches or selling products'),
    ('Personal data',             'เผยข้อมูลส่วนตัวของผู้อื่น เช่น เบอร์โทร ที่อยู่ ชื่อจริง',   'Sharing others’ private details, such as phone, address or real name'),
    ('Wrong or unsuitable music', 'เพลงไม่ตรงกับที่เสนอ หรือไม่เหมาะสม',                        'The music doesn’t match what was suggested, or is unsuitable'),
    ('Other',                     'เหตุผลอื่นที่ไม่อยู่ในรายการ ระบุเพิ่มเติมได้ด้านล่าง',       'Something not listed here. Tell us more below')
  ) as v(name_en, d_th, d_en)
 where t.name_en = v.name_en;

-- ย้ายมาใช้คอลัมน์สองภาษาแล้ว ลบคอลัมน์เดิมทิ้ง
alter table public.report_topics drop column if exists description;

-- ───────────── 5) RPC report_article ─────────────
create or replace function public.report_article(
  p_article_id uuid, p_topic_id smallint, p_reason text default null
) returns text
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_author uuid;
  v_hits int;
  v_open int;
  v_reason text := left(nullif(btrim(coalesce(p_reason, '')), ''), 200);
begin
  if v_uid is null then return 'login'; end if;

  select author_id into v_author
    from articles
   where id = p_article_id and deleted_at is null
     and status = 'published' and visibility = 'public';
  if not found then return 'not_found'; end if;
  if v_author = v_uid then return 'own'; end if;

  if not exists (select 1 from report_topics
                  where id = p_topic_id and is_active and 'article' = any(applies_to))
  then return 'bad_topic'; end if;

  insert into rate_limits (key, window_start, hits)
  values ('report:' || v_uid, date_trunc('hour', now()), 1)
  on conflict (key, window_start) do update set hits = rate_limits.hits + 1
  returning hits into v_hits;
  if v_hits > 10 then return 'rate_limited'; end if;

  insert into reports (reporter_id, target_type, target_id, topic_id, reason)
  values (v_uid, 'article', p_article_id, p_topic_id, v_reason)
  on conflict (reporter_id, target_type, target_id) where status = 'open' do nothing;
  if not found then return 'duplicate'; end if;

  select count(distinct reporter_id) into v_open
    from reports
   where target_type = 'article' and target_id = p_article_id and status = 'open';

  if v_open >= 3 then
    update articles
       set needs_review = true,
           review_reasons = case when 'reported' = any(review_reasons)
                                 then review_reasons
                                 else array_append(review_reasons, 'reported') end
     where id = p_article_id;
  end if;

  return 'ok';
end;
$$;

revoke all on function public.report_article(uuid, smallint, text) from public, anon;
grant execute on function public.report_article(uuid, smallint, text) to authenticated;