-- GHSA-cp6q-959q-f8rh (@tiptap/core mergeAttributes + key "__proto__")
-- Mitigation ที่ชั้น DB จนกว่าจะอัปเกรด tiptap เป็น >= 3.30.5: ห้าม key "__proto__" ที่ระดับใดก็ได้ใน articles.content
-- (JSON ที่ผู้เขียนส่งมาเก็บเป็น jsonb โดยตรง และถูกนำไป render ให้ผู้อ่านคนอื่น)
-- NOT VALID = ไม่สแกนแถวเดิมตอนสร้าง; แถวใหม่/ที่แก้ถูกตรวจทันที
alter table public.articles
  add constraint articles_content_no_proto
  check (not jsonb_path_exists(content, '$.**."__proto__"')) not valid;

-- รันแยกหลังตรวจว่าไม่มีแถวเดิมละเมิด (ถ้า error แปลว่ามีข้อมูลต้องสงสัยอยู่จริง ให้ดูแถวนั้น):
-- alter table public.articles validate constraint articles_content_no_proto;
