-- 0003_seed_mock.sql — ข้อมูลทดสอบ (dev/staging เท่านั้น ห้ามรันบน production)
-- รันซ้ำได้ (on conflict do nothing / do update)

begin;

-- seed นี้สร้างบัญชี admin_seed (role = admin) จึงต้องไม่รันบนฐานข้อมูลที่มีผู้ใช้จริง
do $$
begin
  if coalesce(current_setting('app.allow_seed', true), '') <> 'on'
     and exists (select 1 from auth.users where email not like '%@seed.example.test') then
    raise exception 'seed refused: database contains real users. seed.sql is for local dev only (override: set app.allow_seed = ''on'').';
  end if;
end $$;

-- ---------- helper: สร้าง TipTap doc จากอาร์เรย์ข้อความ ----------
create or replace function public.tt_doc_seed(p text[]) returns jsonb language sql as $$
  select jsonb_build_object('type', 'doc', 'content', coalesce(jsonb_agg(
    jsonb_build_object(
      'type', case when x like '"%' then 'dialogue' else 'paragraph' end,
      'content', jsonb_build_array(jsonb_build_object('type', 'text', 'text', x))
    ) order by n), '[]'::jsonb))
  from unnest(p) with ordinality as u(x, n)
$$;

-- ---------- lookup: categories / moods ----------
insert into public.categories (slug, name_th, name_en, color_token, sort_order) values
  ('fiction',     'นิยาย',       'Fiction',     'accent', 1),
  ('short-story', 'เรื่องสั้น',   'Short story', 'teal',   2),
  ('poetry',      'กวี',         'Poetry',      'indigo', 3),
  ('essay',       'ความเรียง',   'Essay',       'wine',   4),
  ('experience',  'ประสบการณ์',  'Experience',  'olive',  5),
  ('letter',      'จดหมาย',      'Letter',      'plum',   6)
on conflict (slug) do update set
  name_th = excluded.name_th, name_en = excluded.name_en,
  color_token = excluded.color_token, sort_order = excluded.sort_order;

-- ลำดับเรียงตามวงล้อสี: accent → olive → teal → indigo → plum → wine
insert into public.moods (slug, name_th, name_en, valence, arousal, color_token, sort_order, is_active) values
  -- accent (ส้มอำพัน)
  ('warm',        'อบอุ่น',      'Warm',        0.7,  0.2, 'accent',  1, true),
  ('nostalgic',   'โหยหา',       'Nostalgic',  -0.1, -0.3, 'accent',  2, true),
  -- olive (เขียวโอลีฟ)
  ('cheerful',    'สดใส',        'Cheerful',    0.8,  0.7, 'olive',   3, true),
  ('hopeful',     'มีความหวัง',  'Hopeful',     0.6,  0.1, 'olive',   4, true),
  -- teal (เขียวน้ำทะเล)
  ('calm',        'สงบ',         'Calm',        0.5, -0.7, 'teal',    5, true),
  ('serene',      'ร่มเย็น',     'Serene',      0.3, -0.8, 'teal',    6, true),
  ('eerie',       'วังเวง',      'Eerie',      -0.5,  0.5, 'teal',    7, true),
  -- indigo (น้ำเงิน)
  ('lonely',      'เหงา',        'Lonely',     -0.5, -0.4, 'indigo',  8, true),
  ('sad',         'เศร้าหมอง',   'Sad',        -0.7, -0.5, 'indigo',  9, true),
  -- plum (ม่วง)
  ('romantic',    'โรแมนติก',    'Romantic',    0.7,  0.4, 'plum',   10, true),
  ('suspense',    'ลุ้นระทึก',    'Suspense',   -0.2,  0.8, 'plum',   11, true),
  ('thrilling',   'ตื่นเต้นเร้าใจ','Thrilling', -0.2,  0.8, 'plum',   12, true),
  -- wine (แดงไวน์)
  ('bittersweet', 'ขมปนหวาน',    'Bittersweet', 0.0, -0.1, 'wine',   13, true),
  ('angry',       'เดือดดาล',    'Angry',      -0.7,  0.8, 'wine',   14, true)
on conflict (slug) do update set
  name_th = excluded.name_th, name_en = excluded.name_en,
  valence = excluded.valence, arousal = excluded.arousal,
  color_token = excluded.color_token, sort_order = excluded.sort_order,
  is_active = excluded.is_active;

-- ---------- users (auth.users ก่อน แล้วค่อย public.users) ----------
insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at)
select id::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       uname || '@seed.example.test', now(), now()
from (values
  ('11111111-0000-4000-8000-000000000001', 'moonlit'),
  ('11111111-0000-4000-8000-000000000002', 'inkwell'),
  ('11111111-0000-4000-8000-000000000003', 'rainy_ko'),
  ('11111111-0000-4000-8000-000000000004', 'sunrise_n'),
  ('11111111-0000-4000-8000-000000000005', 'quietdesk'),
  ('11111111-0000-4000-8000-000000000006', 'mintleaf'),
  ('11111111-0000-4000-8000-000000000007', 'nightowl_p'),
  ('11111111-0000-4000-8000-0000000000ff', 'admin_seed')
) v(id, uname)
on conflict (id) do nothing;

insert into public.users (id, username, pen_name, tagline, bio, role, follower_count) values
  ('11111111-0000-4000-8000-000000000001', 'moonlit', 'ดวงจันทร์ริมน้ำ', 'เขียนเรื่องเล็กๆ ก่อนนอน', 'เขียนมาแล้ว 3 เล่ม', 'user', 1280),
  ('11111111-0000-4000-8000-000000000002', 'inkwell', 'Inkwell', 'Short stories, long nights', null, 'user', 342),
  ('11111111-0000-4000-8000-000000000003', 'rainy_ko', 'โกร่ม', 'กวีฝนตก', null, 'user', 87),
  ('11111111-0000-4000-8000-000000000004', 'sunrise_n', 'นุ่นตะวัน', 'บันทึกเช้าวันใหม่', 'ชอบเดินป่า ชอบกาแฟดริป', 'user', 560),
  ('11111111-0000-4000-8000-000000000005', 'quietdesk', 'Quiet Desk', 'Essays for slow readers', 'Writing from a small desk by the window.', 'user', 2104),
  ('11111111-0000-4000-8000-000000000006', 'mintleaf', 'ใบมิ้นต์', 'จดหมายที่ไม่เคยส่ง', null, 'user', 12),
  ('11111111-0000-4000-8000-000000000007', 'nightowl_p', 'นกฮูกเที่ยงคืน', 'Bilingual • สองภาษา', 'เขียนทั้งไทยและอังกฤษ / writes in both', 'user', 0),
  ('11111111-0000-4000-8000-0000000000ff', 'admin_seed', 'ทีมงาน', 'บัญชีแอดมินสำหรับทดสอบคิวเพลง', null, 'admin', 0)
on conflict (id) do update set
  username = excluded.username, pen_name = excluded.pen_name, tagline = excluded.tagline,
  bio = excluded.bio, role = excluded.role, follower_count = excluded.follower_count;

-- ---------- music ----------
insert into public.music_tracks (id, provider_track_id, title, artist, duration_sec, availability, status, embeddable, valence, arousal, approved_at) values
  ('22222222-0000-4000-8000-000000000001', 'M7lc1UVf-VE', 'เพลงตัวอย่าง A', 'ศิลปินตัวอย่าง', 214, 'available', 'approved', true, 0.1, -0.3, now()),
  ('22222222-0000-4000-8000-000000000002', 'sample_0002', 'Sample Song B', 'Sample Artist', 187, 'available', 'approved', true, -0.5, -0.4, now()),
  ('22222222-0000-4000-8000-000000000003', 'sample_0003', 'ฝนตกที่ปลายซอย', 'วงตัวอย่าง', 201, 'available', 'approved', true, -0.1, -0.5, now()),
  ('22222222-0000-4000-8000-000000000004', 'sample_0004', 'Midnight Platform', 'Sample Artist', 243, 'available', 'approved', true, -0.4, -0.2, now()),
  ('22222222-0000-4000-8000-000000000005', 'sample_0005', 'ลมหนาวแรก', 'ศิลปินตัวอย่าง', 176, 'available', 'approved', true, 0.6, 0.2, now()),
  ('22222222-0000-4000-8000-000000000006', 'sample_0006', 'Quiet Hours', 'Sample Artist', 228, 'available', 'approved', true, 0.3, -0.8, now()),
  ('22222222-0000-4000-8000-000000000007', 'sample_0007', 'เพลงที่ถูกลบ', 'ศิลปินตัวอย่าง', 190, 'unavailable', 'approved', true, -0.1, -0.4, now()),
  ('22222222-0000-4000-8000-000000000008', 'sample_0008', 'Thunder Room', 'Sample Artist', 160, 'available', 'approved', true, -0.2, 0.8, now())
on conflict (id) do nothing;

insert into public.music_track_moods (track_id, mood_id, weight)
select t.id, m.id, 1
from (values
  ('22222222-0000-4000-8000-000000000001'::uuid, 'nostalgic'), ('22222222-0000-4000-8000-000000000002'::uuid, 'lonely'),
  ('22222222-0000-4000-8000-000000000003'::uuid, 'nostalgic'), ('22222222-0000-4000-8000-000000000004'::uuid, 'lonely'),
  ('22222222-0000-4000-8000-000000000005'::uuid, 'hopeful'), ('22222222-0000-4000-8000-000000000006'::uuid, 'serene'),
  ('22222222-0000-4000-8000-000000000007'::uuid, 'nostalgic'), ('22222222-0000-4000-8000-000000000008'::uuid, 'thrilling')
) t(id, slug) join public.moods m on m.slug = t.slug
on conflict do nothing;

insert into public.music_clips (id, track_id, start_ms, end_ms, label, is_default) values
  ('33333333-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001', 42000, 72000, 'ท่อนฮุก', true),
  ('33333333-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000002', 5000, 35000, 'Intro', true),
  ('33333333-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000003', 10000, 40000, 'Verse', true),
  ('33333333-0000-4000-8000-000000000004', '22222222-0000-4000-8000-000000000008', 20000, 50000, 'Build-up', true),
  ('33333333-0000-4000-8000-000000000005', '22222222-0000-4000-8000-000000000004', 60000, 90000, 'Chorus', true),
  ('33333333-0000-4000-8000-000000000006', '22222222-0000-4000-8000-000000000007', 0, 30000, 'Intro', true),
  ('33333333-0000-4000-8000-000000000007', '22222222-0000-4000-8000-000000000005', 30000, 58000, 'ท่อนสร้อย', true),
  ('33333333-0000-4000-8000-000000000008', '22222222-0000-4000-8000-000000000006', 90000, 120000, 'Bridge', true)
on conflict (id) do nothing;

-- คิวรออนุมัติ (ทดสอบหน้า admin) - เพิ่ม casting ให้ครบถ้วน
insert into public.music_suggestions
  (id, suggested_by, url, provider_track_id, title, artist, duration_sec, embeddable, clip_start_ms, clip_end_ms, suggested_mood_ids, note)
select v.id::uuid, '11111111-0000-4000-8000-000000000004'::uuid, v.url, v.pid, v.title, v.artist, v.dur, true, v.s, v.e,
       (select array_agg(id) from public.moods where slug = any (v.moods)), v.note
from (values
  ('44444444-0000-4000-8000-000000000001', 'https://www.youtube.com/watch?v=M7lc1UVf-VE', 'M7lc1UVf-VE', 'เพลงรออนุมัติ 1', 'ศิลปินใหม่', 205, 15000, 45000, array['warm','hopeful'], 'เหมาะกับบทความเช้าวันใหม่'),
  ('44444444-0000-4000-8000-000000000002', 'https://youtu.be/sample_pend2', 'sample_pend2', 'Pending Song 2', 'Indie Band', 233, 0, 30000, array['lonely'], null)
) v(id, url, pid, title, artist, dur, s, e, moods, note)
on conflict (id) do nothing;

-- ---------- books ----------
insert into public.books (id, owner_id, title, blurb) values
  ('55555555-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'ฝนที่ไม่เคยหยุด', 'รวมเรื่องสั้นว่าด้วยฝนและความทรงจำ'),
  ('55555555-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000002', 'Night Shift Letters', 'Notes from the graveyard shift.'),
  ('55555555-0000-4000-8000-000000000003', '11111111-0000-4000-8000-000000000006', 'จดหมายที่ไม่เคยส่ง', null),
  ('55555555-0000-4000-8000-000000000004', '11111111-0000-4000-8000-000000000005', 'Quiet Hours', 'Essays on attention and rest.'),
  ('55555555-0000-4000-8000-000000000005', '11111111-0000-4000-8000-000000000004', 'ตีสี่บนดอย', 'บันทึกการเดินทางช่วงเช้ามืด')
on conflict (id) do nothing;

-- ---------- articles ----------
drop table if exists public.seed_src;
create table public.seed_src as
select n, slug, uname, title, lang,
       case cat when 'novel' then 'fiction' when 'poem' then 'poetry' else cat end as cat,
       excerpt, mins, paras, clip, book, hrs, likes, saves, shares, reads, status, needs_review
from (values
 (1,'rain-on-the-roof','moonlit','เสียงฝนบนหลังคาสังกะสี','th','novel','คืนที่ฝนตกหนัก เธอยังนั่งรอที่เดิม เหมือนทุกปี',4,
   array['ฝนเริ่มตกตอนสองทุ่ม เสียงมันกระทบหลังคาสังกะสีเหมือนมีคนเคาะประตูเบาๆ ซ้ำไปซ้ำมา','"ยังไม่นอนอีกเหรอ" แม่ถาม','ฉันส่ายหน้า แล้วมองถ้วยชาที่เย็นไปนานแล้วตรงหน้า','"รอใคร" แม่ถามต่อ','ฉันไม่ตอบ เพราะคำตอบมันอยู่ในเสียงฝนมาตลอด'],
   1,1,6,214,96,31,402,'published',false),
 (2,'last-train','inkwell','Last Train to Nowhere','en','experience','The 11:48 never stops where it should.',6,
   array['The 11:48 never stops where it should.','"Next stop?" I asked.','Nobody answered.'],2,2,30,88,40,12,150,'published',false),
 (3,'small-poem','rainy_ko','ฝนไม่ได้ตกเพื่อใคร','th','poem','บางครั้งมันก็แค่ตก',1,
   array['ฝนไม่ได้ตกเพื่อใคร','มันแค่ตก'],null,null,80,30,11,2,60,'published',false),
 (4,'locked-room','moonlit','ห้องที่ไม่มีใครกล้าเปิด','th','novel','กุญแจดอกนั้นอยู่ในกระเป๋าฉันมาตั้งแต่เด็ก',8,
   array['กุญแจดอกนั้นอยู่ในกระเป๋าฉันมาตั้งแต่เด็ก','"อย่าเปิด" เสียงนั้นกระซิบ'],null,1,10,150,75,40,220,'published',false),
 (5,'why-we-reread','quietdesk','Why We Reread Old Books','en','essay','A book does not change. We do, and that is the whole point.',7,
   array['A book does not change between readings. We do, and that is the whole point of going back.','The paperback on my shelf still smells of a rented room from ten years ago. Opening it feels less like reading and more like visiting.','Some sentences I once underlined now seem naive. Others, which I skipped, now read like they were written for this exact week.'],
   8,4,52,640,410,120,980,'published',false),
 (6,'rain-in-coffee','rainy_ko','สายฝนในแก้วกาแฟ','th','poem','ไอร้อนลอยขึ้น ฝนลอยลง',1,
   array['ไอร้อนลอยขึ้น','ฝนลอยลง','ตรงกลางคือฉัน','กับแก้วที่ยังไม่ทันเย็น'],3,null,3,55,23,4,120,'published',false),
 (7,'on-not-rushing','sunrise_n','ว่าด้วยการไม่รีบ','th','essay','เราเรียนรู้การรีบมาตลอดชีวิต แต่ไม่เคยมีใครสอนการช้าลง',12,
   array['เราเรียนรู้การรีบมาตลอดชีวิต รีบตื่น รีบกิน รีบโต แต่ไม่เคยมีใครสอนการช้าลง','เช้าวันหนึ่งฉันลองเดินไปทำงานแทนการนั่งรถ ใช้เวลาเพิ่มยี่สิบนาที แต่ได้เห็นต้นลั่นทมออกดอกเป็นครั้งแรกในรอบสามปี','การไม่รีบไม่ได้แปลว่าไม่ทำอะไร มันแค่แปลว่าเลือกว่าจะอยู่กับอะไรนานพอ'],
   null,null,120,312,205,66,540,'published',false),
 (8,'lighthouse-ledger','inkwell','The Lighthouse Ledger','en','novel','Every entry was in my handwriting. I had never been here.',9,
   array['Every entry in the ledger was in my handwriting. I had never been to this island.','"Check the last page," the ferryman said, not looking up.','The last entry was dated tomorrow.'],4,null,18,175,90,52,260,'published',false),
 (9,'first-year-chiang-mai','sunrise_n','ปีแรกที่ไปอยู่เชียงใหม่','th','experience','ห้องเช่าเล็กๆ กับแมวที่ไม่ใช่ของเรา',6,
   array['ห้องเช่าเดือนละสามพัน มีหน้าต่างบานเดียวหันไปทางดอยสุเทพ','แมวสีส้มตัวหนึ่งมานั่งหน้าห้องทุกเย็น ฉันเรียกมันว่า "ข้าวเหนียว" ทั้งที่มันมีเจ้าของอยู่แล้ว','"วันนี้มาช้านะ" ฉันบอกมัน'],7,5,200,98,61,9,190,'published',false),
 (10,'small-hours','quietdesk','Small Hours','en','poem','The fridge hums. So do I.',1,
   array['The fridge hums.','So do I.','Neither of us knows the words.'],5,4,1,120,70,15,300,'published',false),
 (11,'unsent-letter','mintleaf','จดหมายถึงคนที่ไม่ได้ส่ง','th','novel','ฉันเขียนถึงเธอทุกปีวันที่ 12 แล้วเก็บไว้ในลิ้นชัก',5,
   array['ฉันเขียนถึงเธอทุกปีวันที่ 12 กุมภาพันธ์ แล้วเก็บไว้ในลิ้นชักล่างสุด','ปีนี้ลิ้นชักปิดไม่สนิทแล้ว','"เก็บไว้ทำไมเยอะแยะ" น้องสาวถาม','ฉันยิ้ม เพราะไม่มีคำตอบที่สั้นพอ'],1,3,40,9,3,0,14,'published',false),
 (12,'doi-at-four-am','sunrise_n','ขึ้นดอยตอนตีสี่','th','experience','หนาวจนพูดไม่ออก แต่ไม่มีใครอยากกลับ',5,
   array['ตีสี่ อุณหภูมิเจ็ดองศา ฉันสวมเสื้อกันหนาวสามชั้นแล้วยังสั่น','ไกด์ชี้ไปทางตะวันออก "รออีกสิบนาที"','ไม่มีใครพูดอะไร ทุกคนแค่ถือแก้วชาร้อนแล้วรอ'],7,5,26,270,130,88,410,'published',false),
 (13,'on-silence','quietdesk','On Silence','en','essay','Silence is not the absence of sound but the presence of attention.',10,
   array['Silence is not the absence of sound. It is the presence of attention.','In a city that never stops talking, I started keeping ten quiet minutes each morning. Nothing happened. Then, slowly, everything did.'],8,4,300,410,300,75,700,'published',false),
 (14,'knock-from-third-floor','moonlit','เสียงเคาะจากชั้นสาม','th','novel','ตึกนี้มีแค่สองชั้น',7,
   array['ตึกนี้มีแค่สองชั้น ฉันรู้ดี เพราะฉันเป็นคนเซ็นรับมอบเอง','แต่คืนนี้มีเสียงเคาะมาจากชั้นสาม','"ใครอยู่ข้างบน" ฉันตะโกน','เสียงเคาะหยุด แล้วมีคนตอบกลับมาด้วยเสียงของฉันเอง'],4,1,2,340,120,95,380,'published',false),
 (15,'if-i-were-a-cloud','rainy_ko','ถ้าฉันเป็นเมฆ','th','poem','ฉันคงไม่กลัวที่จะหายไป',1,
   array['ถ้าฉันเป็นเมฆ','ฉันคงไม่กลัวที่จะหายไป','เพราะรู้ว่าสักวัน','จะกลับมาเป็นฝนให้ใครสักคน'],null,null,500,5,1,0,8,'published',false),
 (16,'night-shift-letters-2','inkwell','Night Shift Letters, Part 2','en','experience','The security guard leaves me notes under the keyboard.',6,
   array['The security guard leaves me notes under the keyboard. Tonight it said: "Soup in the microwave. Not mine, not yours, just soup."','I have worked here for two years. This is the longest conversation I have had all week.'],5,2,70,134,77,21,205,'published',false),
 (17,'why-we-read-in-rain','mintleaf','ทำไมเราชอบอ่านตอนฝนตก','th','essay','เสียงฝนเป็นกำแพงที่ทำให้โลกข้างนอกเงียบลง',4,
   array['เสียงฝนเป็นกำแพงที่ทำให้โลกข้างนอกเงียบลง และเปิดพื้นที่ให้โลกในหนังสือดังขึ้น','นักจิตวิทยาเรียกเสียงแบบนี้ว่า white noise แต่ฉันเรียกมันว่าข้ออ้างที่ดีที่สุดในการไม่ต้องไปไหน'],3,3,150,66,49,7,110,'published',false),
 (18,'deleted-song-test','nightowl_p','เรื่องสั้นที่เพลงประกอบถูกลบไปแล้ว','th','novel','ทดสอบกรณีเพลงใช้งานไม่ได้ (availability = unavailable)',3,
   array['บทความนี้ผูกกับคลิปที่เพลงถูกลบ UI ควรซ่อนปุ่มเล่นหรือแสดงข้อความแทน','"เพลงหายไปแล้ว" เขาว่า'],6,null,0.5,0,0,0,0,'published',false),
 (19,'bilingual-letter','nightowl_p','จดหมายสองภาษา / A Letter in Two Languages','th','experience','ทดสอบ detectLang กับเนื้อหาที่ผสมไทย-อังกฤษ',3,
   array['สวัสดีแม่ วันนี้ที่ทำงานฉันได้พูดภาษาอังกฤษทั้งวัน แต่พอกลับห้องก็คิดถึงเสียงแม่เรียกกินข้าว','Dear Mom, I am doing fine. The city is loud, but I have found a small noodle shop that tastes almost like home.'],2,null,95,21,8,3,35,'published',false),
 (20,'draft-unfinished','moonlit','ร่างที่ยังเขียนไม่เสร็จ','th','novel','ทดสอบสถานะ draft',1,
   array['ยังเขียนไม่จบ...'],null,null,1,0,0,0,0,'draft',false),
 (21,'flagged-lyrics','nightowl_p','บทความที่ถูกแฟลกว่าอาจมีเนื้อเพลง','th','essay','ทดสอบ needs_review',2,
   array['ทดสอบบทความที่ระบบแฟลกให้ผู้ดูแลตรวจ'],null,null,5,1,0,0,2,'published',true)
) v(n, slug, uname, title, lang, cat, excerpt, mins, paras, clip, book, hrs, likes, saves, shares, reads, status, needs_review);

do $$
declare missing text;
begin
  select string_agg(distinct s.cat, ', ') into missing
  from public.seed_src s left join public.categories c on c.slug = s.cat
  where c.id is null;
  if missing is not null then
    raise exception 'seed: ไม่พบ category slug: %', missing;
  end if;
end $$;

insert into public.articles
  (id, author_id, slug, title, lang, lang_source, content, plain_text, excerpt, word_count, reading_minutes,
   category_id, music_clip_id, visibility, status, ownership_confirmed_at, needs_review, review_reasons,
   like_count, save_count, share_count, published_at, pending_suggestion_id)
select
  ('66666666-0000-4000-8000-' || lpad(to_hex(s.n), 12, '0'))::uuid,
  u.id, s.slug, s.title, s.lang, 'author',
  public.tt_doc_seed(s.paras), array_to_string(s.paras, E'\n'), s.excerpt,
  greatest(1, array_length(string_to_array(array_to_string(s.paras, ' '), ' '), 1)),
  s.mins, c.id,
  case when s.clip is null then null else ('33333333-0000-4000-8000-' || lpad(s.clip::text, 12, '0'))::uuid end,
  'public', s.status::public.content_status, now(), s.needs_review,
  case when s.needs_review then array['possible_lyrics'] else '{}'::text[] end,
  s.likes, s.saves, s.shares,
  case when s.status = 'published' then now() - make_interval(secs => s.hrs * 3600) end,
  case when s.slug = 'draft-unfinished' then '44444444-0000-4000-8000-000000000001'::uuid end
from public.seed_src s
join public.users u on u.username = s.uname
join public.categories c on c.slug = s.cat
on conflict (id) do nothing;

-- ผูกหนังสือ
insert into public.article_books (article_id, book_id, position)
select ('66666666-0000-4000-8000-' || lpad(to_hex(n), 12, '0'))::uuid,
       ('55555555-0000-4000-8000-' || lpad(book::text, 12, '0'))::uuid, 0
from public.seed_src where book is not null
on conflict do nothing;

-- moods
insert into public.article_moods (article_id, mood_id, role, weight)
select ('66666666-0000-4000-8000-' || lpad(to_hex(m.n), 12, '0'))::uuid, mo.id,
       case when m.pos = 1 then 'primary' else 'secondary' end::public.mood_role,
       case when m.pos = 1 then 1 else 0.6 end
from (values
  (1,'nostalgic',1),(1,'warm',2),(2,'lonely',1),(3,'lonely',1),(3,'nostalgic',2),(4,'thrilling',1),
  (5,'nostalgic',1),(5,'warm',2),(6,'serene',1),(6,'lonely',2),(7,'serene',1),(7,'hopeful',2),
  (8,'thrilling',1),(9,'warm',1),(9,'nostalgic',2),(10,'lonely',1),(10,'serene',2),(11,'lonely',1),(11,'nostalgic',2),
  (12,'hopeful',1),(12,'warm',2),(13,'serene',1),(14,'thrilling',1),(14,'lonely',2),(15,'hopeful',1),(15,'serene',2),
  (16,'lonely',1),(16,'warm',2),(17,'warm',1),(17,'serene',2),(18,'nostalgic',1),(19,'warm',1),(19,'hopeful',2),
  (20,'warm',1),(21,'warm',1)
) m(n, slug, pos) join public.moods mo on mo.slug = m.slug
on conflict do nothing;

-- สถิติรายวัน + คะแนน trending
insert into public.article_daily_stats (article_id, day, views, unique_viewers, reads_completed, shares, music_plays)
select ('66666666-0000-4000-8000-' || lpad(to_hex(n), 12, '0'))::uuid, current_date,
       reads * 3, reads * 2, reads, shares, case when clip is null then 0 else reads / 2 end
from public.seed_src where status = 'published'
on conflict do nothing;

insert into public.article_trend (article_id, score)
select ('66666666-0000-4000-8000-' || lpad(to_hex(n), 12, '0'))::uuid,
       (likes + saves * 2 + shares * 3 + reads * 0.5) / power(hrs + 2, 1.2)
from public.seed_src where status = 'published'
on conflict (article_id) do update set score = excluded.score, computed_at = now();

-- ---------- follows / reports ----------
insert into public.follows (follower_id, following_id)
select f.id, t.id from (values
  ('sunrise_n','moonlit'),('sunrise_n','quietdesk'),('inkwell','quietdesk'),
  ('mintleaf','moonlit'),('mintleaf','rainy_ko'),('moonlit','quietdesk'),('rainy_ko','moonlit')
) v(a, b) join public.users f on f.username = v.a join public.users t on t.username = v.b
on conflict do nothing;

-- แก้ไขโดยใช้ JOIN กับ report_topics เพื่อป้องกันค่า null
insert into public.reports (reporter_id, target_type, target_id, topic_id, reason)
select v.reporter_id::uuid, v.target_type::public.report_target, v.target_id::uuid, rt.id, v.reason
from (values
  ('11111111-0000-4000-8000-000000000005', 'article', '66666666-0000-4000-8000-00000000000f', 'Plagiarism / copyright', 'คล้ายเนื้อเพลงที่เคยอ่าน'),
  ('11111111-0000-4000-8000-000000000003', 'music_suggestion', '44444444-0000-4000-8000-000000000002', 'Wrong or unsuitable music', null)
) v(reporter_id, target_type, target_id, topic_name_en, reason)
join public.report_topics rt on rt.name_en = v.topic_name_en
where not exists (
  select 1 from public.reports r
  where r.reporter_id = v.reporter_id::uuid and r.target_id = v.target_id::uuid
);

update public.app_config
set value = 'http://127.0.0.1:54321/storage/v1/object/public/'
where key = 'storage_public_base';

drop table if exists public.seed_src;
drop function if exists public.tt_doc_seed(text[]);

commit;