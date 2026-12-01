-- เพลงประจำวัน: บันทึกลงตารางเมื่อเลือกแล้ว วันที่ผ่านมาจึงไม่เปลี่ยนแม้ pool เพลงเปลี่ยน
create table public.daily_vinyl (
  day        date primary key,
  track_id   uuid references public.music_tracks(id) on delete set null,
  created_at timestamptz not null default now()
);

create index daily_vinyl_track_day_idx on public.daily_vinyl (track_id, day);

alter table public.daily_vinyl enable row level security;
-- ไม่มี policy และไม่ให้สิทธิ์ตรง: เข้าถึงผ่านฟังก์ชันด้านล่างเท่านั้น
revoke all on public.daily_vinyl from anon, authenticated;

create or replace function public.pick_daily_vinyl()
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_day     date := (now() at time zone 'Asia/Bangkok')::date;
  v_q_start date := date_trunc('quarter', v_day)::date;
  v_id      uuid;
begin
  -- 1) fast path: มีของวันนี้แล้วและยังเล่นได้ → คืนเลย ไม่ต้องล็อก (เคสเกือบทั้งหมด)
  select dv.track_id into v_id
  from public.daily_vinyl dv
  join public.music_tracks t on t.id = dv.track_id
  where dv.day = v_day
    and t.status = 'approved' and t.embeddable and t.availability = 'available';
  if v_id is not null then return v_id; end if;

  -- 2) กัน request พร้อมกันเลือกซ้ำ แล้วเช็คอีกรอบหลังได้ล็อก
  perform pg_advisory_xact_lock(hashtext('pick_daily_vinyl'));

  select dv.track_id into v_id
  from public.daily_vinyl dv
  join public.music_tracks t on t.id = dv.track_id
  where dv.day = v_day
    and t.status = 'approved' and t.embeddable and t.availability = 'available';
  if v_id is not null then return v_id; end if;

  -- 3) สุ่มจากเพลงที่ยังไม่เคยเล่นในไตรมาสนี้
  select t.id into v_id
  from public.music_tracks t
  where t.status = 'approved' and t.embeddable and t.availability = 'available'
    and not exists (
      select 1 from public.daily_vinyl d
      where d.track_id = t.id and d.day >= v_q_start and d.day < v_day
    )
  order by random()
  limit 1;

  -- 4) pool หมด (เพลงน้อยกว่าจำนวนวัน) → เอาเพลงที่ไม่ได้เล่นมานานที่สุด
  if v_id is null then
    select t.id into v_id
    from public.music_tracks t
    left join lateral (
      select max(d.day) as last_day
      from public.daily_vinyl d
      where d.track_id = t.id and d.day < v_day
    ) l on true
    where t.status = 'approved' and t.embeddable and t.availability = 'available'
    order by l.last_day nulls first, random()
    limit 1;
  end if;

  if v_id is null then return null; end if;  -- ไม่มีเพลงเลย ไม่ต้องบันทึก

  insert into public.daily_vinyl (day, track_id) values (v_day, v_id)
  on conflict (day) do update set track_id = excluded.track_id;

  return v_id;
end $$;

revoke all on function public.pick_daily_vinyl() from public;
grant execute on function public.pick_daily_vinyl() to anon, authenticated;