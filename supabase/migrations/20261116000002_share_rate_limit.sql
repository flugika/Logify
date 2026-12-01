-- ตัวจำกัดความถี่แบบหน้าต่างคงที่ (fixed window) ใช้ร่วมกันทุก instance — กัน spam API แชร์/ดาวน์โหลด/สร้างลิงก์/บันทึกสถิติ
create table if not exists public.share_rate_hits (
  key text not null,
  bucket timestamptz not null,
  n int not null default 0,
  primary key (key, bucket)
);
alter table public.share_rate_hits enable row level security;
revoke all on public.share_rate_hits from anon, authenticated; -- เข้าถึงได้ผ่านฟังก์ชันด้านล่างเท่านั้น

-- คืน 0 = ผ่าน (และนับ 1 ครั้ง) / >0 = ต้องรออีกกี่วินาที (ครั้งที่ถูกปฏิเสธไม่นับเพิ่ม)
create or replace function public.share_rate_hit(p_key text, p_limit int, p_window int) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_start timestamptz;
  v_n int;
begin
  -- รูปแบบ key: <scope>:<u|a>:<id/hash> — กันคนยัด key แปลก ๆ เข้ามาบวมตาราง
  if p_key is null or p_key !~ '^[a-z]{2,10}:[ua]:[0-9a-f-]{8,40}$' or p_limit not between 1 and 10000 or p_window not between 1 and 3600 then
    return 0;
  end if;
  v_start := to_timestamp(floor(extract(epoch from now()) / p_window) * p_window);
  insert into share_rate_hits as h (key, bucket, n) values (p_key, v_start, 1)
    on conflict (key, bucket) do update set n = h.n + 1 where h.n < p_limit
    returning h.n into v_n;
  if v_n is null then -- เต็มโควตาแล้ว (where ไม่ผ่าน = ไม่ได้บวกเพิ่ม)
    return greatest(1, ceil(extract(epoch from (v_start + make_interval(secs => p_window) - now())))::int);
  end if;
  -- เก็บกวาดหน้าต่างเก่า ๆ เป็นครั้งคราว (~1% ของการเรียก)
  if random() < 0.01 then delete from share_rate_hits where bucket < now() - interval '2 hours'; end if;
  return 0;
end $$;
revoke all on function public.share_rate_hit(text, int, int) from public;
grant execute on function public.share_rate_hit(text, int, int) to anon, authenticated;
